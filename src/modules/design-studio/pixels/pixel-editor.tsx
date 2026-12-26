import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { StudioCopy } from "../types";
import type { EditorController } from "../editor/controller";
import type { ImageDraft } from "../editor/image-model";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { StudioIcon } from "../components/studio-icon";
import { clickedBackdrop, useStudioDialog } from "../components/use-studio-dialog";
import { adjustments, changed, initial, neutral, presets, type Settings } from "./process";
import { PixelSession } from "./session";
import { PixelStage, type Tool, type Backdrop } from "./stage";
import type { Ink, Grid, Point, Stroke } from "./mask";
import type { Raster } from "./png";
import "./pixel-editor.css";

type Labels = StudioCopy["pixels"];
type Tab = "adjust" | "remove" | "edges" | "cutout";
type Props = {
  t: Labels;
  controller: EditorController;
  id: string;
  dimensions: { width: number; height: number };
  draft: ImageDraft;
  close: () => void;
};

function Slider({
  name,
  label,
  range = [0, 100, 1],
  value,
  reset = 0,
  set,
  t,
}: {
  name: string;
  label: string;
  range?: readonly [number, number, number];
  value: number;
  reset?: number;
  set: (v: number) => void;
  t: Labels;
}) {
  const [raw, edit] = useState<string>();
  const [min, max, step] = range;
  const valid = (n: number) => Number.isFinite(n) && n >= min && n <= max;
  const done = () => {
    if (raw?.trim() && valid(+raw)) set(+raw);
    edit(undefined);
  };
  return (
    <div className="ds-pixel-field">
      <label htmlFor={"ds-adjust-" + name}>{label}</label>
      <input
        dir="ltr"
        type="number"
        min={min}
        max={max}
        step={step}
        value={raw ?? value}
        aria-label={label}
        onChange={(e) => {
          const s = e.target.value;
          edit(s);
          if (s && valid(+s)) set(+s);
        }}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") done();
        }}
      />
      <button
        type="button"
        aria-label={t.reset + " · " + label}
        disabled={value === reset}
        onClick={() => set(reset)}
      >
        <StudioIcon name="reset" />
      </button>
      <input
        dir="ltr"
        id={"ds-adjust-" + name}
        value={value}
        type="range"
        min={min}
        max={max}
        step={step}
        onChange={(e) => set(+e.target.value)}
      />
    </div>
  );
}

export function PixelEditor({ t, id, controller, dimensions, draft, close }: Props) {
  const [open, setOpen] = useState(true);
  const ref = useStudioDialog(open, close);
  const session = useRef<PixelSession | null>(null);
  const [settings, setSettings] = useState<Settings>(initial);
  const [tab, setTab] = useState<Tab>("adjust");
  const [bg, setBg] = useState<Backdrop>("grid");
  const [tool, setTool] = useState<Tool>("pan");
  const [diameter, setDiameter] = useState(Math.max(4, Math.round(dimensions.width * 0.055)));
  const [soft, setSoft] = useState(28);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [before, compare] = useState(false),
    [native, setNative] = useState(false);
  const [frame, setFrame] = useState<Raster>();
  const [ink, setInk] = useState<Ink | null>(null);
  const [detected, setDetected] = useState<Grid | null>();
  const [model, setModel] = useState<"u2netp" | "modnet">("u2netp");
  const [busy, setBusy] = useState<"running" | "busy" | null>(null);
  const [error, setError] = useState<keyof Labels>();
  const [manual, setManual] = useState("");
  const lock = useRef(false);
  const sampled = useRef(0);
  const [sampling, setSampling] = useState(false);
  const fail = useCallback(() => setError("failed"), []);
  const patch = (part: Partial<Settings>) => {
    sampled.current++;
    setSampling(false);
    setSettings((s) => ({ ...s, ...part }));
    setError(undefined);
  };
  const dismiss = () => {
    session.current?.dispose();
    session.current = null;
    setOpen(false);
  };
  useLayoutEffect(() => {
    let s: PixelSession;
    try {
      s = new PixelSession(controller, id);
    } catch {
      queueMicrotask(fail);
      return;
    }
    session.current = s;
    const leave = () => s.dispose();
    window.addEventListener("pagehide", leave);
    void s.open().then(
      (result) => {
        if (session.current === s) {
          setInk(result.ink);
          setDetected(result.grid);
        }
      },
      () => {
        if (session.current === s) fail();
      },
    );
    return () => {
      window.removeEventListener("pagehide", leave);
      s.dispose();
      session.current = null;
    };
  }, [controller, id, fail]);
  useEffect(() => {
    if (detected === undefined || !open) return;
    const timer = requestAnimationFrame(() =>
      session.current?.preview({ settings, before, native, ready: setFrame, error: fail }),
    );
    return () => cancelAnimationFrame(timer);
  }, [settings, before, native, detected, open, fail]);
  async function apply() {
    if (lock.current || busy || sampling || !session.current) return;
    const s = session.current;
    setBusy("busy");
    lock.current = true;
    setError(undefined);
    try {
      await s.apply(settings);
      if (session.current === s) dismiss();
    } catch (e) {
      if (session.current === s) {
        const reason =
          e instanceof Error ? ("code" in e ? e.code : "reason" in e ? e.reason : e.message) : "";
        setError(
          reason === "quota"
            ? "quota"
            : typeof reason === "string" && reason.includes("budget")
              ? "budget"
              : "error",
        );
        setBusy(null);
        lock.current = false;
      }
    }
  }
  async function extract() {
    const s = session.current;
    if (!s || busy) return;
    setBusy("running");
    setError(undefined);
    try {
      await s.extract(model);
      if (session.current === s) patch({ subject: true, flat: undefined });
    } catch (e) {
      if (session.current === s && e instanceof Error && e.message !== "cancel")
        setError(e.message === "confidence" ? "confidence" : "model");
    } finally {
      if (session.current === s) setBusy(null);
    }
  }
  function sample(color: string, point: Point, connected = true) {
    patch({
      key: { tolerance: 15, softness: 18, spill: 55, connected, ...settings.key, ...point, color },
    });
    setManual(color);
  }
  async function pick(p: Point) {
    const s = session.current;
    if (!s) return;
    const token = ++sampled.current;
    setSampling(true);
    try {
      const result = await s.sample(p);
      if (session.current === s && token === sampled.current) sample(result.color, p);
    } catch {
      if (session.current === s && token === sampled.current) {
        setSampling(false);
        setError("transparent");
      }
    }
  }
  function stroke(v: Stroke) {
    if (busy) return;
    setRedo([]);
    patch({ strokes: [...settings.strokes, v] });
  }
  const key = settings.key;
  const toggleTool = (next: Tool) => {
    sampled.current++;
    setSampling(false);
    setTool(next);
    if (next === "pick" && bg === "mask") setBg("grid");
  };
  const slider = (k: keyof typeof adjustments) => (
    <Slider
      key={k}
      name={k}
      t={t}
      label={t[k]}
      range={adjustments[k]}
      value={settings.adjust[k]}
      set={(value) => patch({ adjust: { ...settings.adjust, [k]: value } })}
    />
  );
  const undoStroke = () => {
    const last = settings.strokes.at(-1);
    if (last) {
      setRedo([...redo, last]);
      patch({ strokes: settings.strokes.slice(0, -1) });
    }
  };
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-pixel-editor"
      data-open={open}
      inert={!open}
      aria-labelledby="ds-pixel-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }}
      onClick={(e) => {
        if (clickedBackdrop(e)) dismiss();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          (e.ctrlKey || e.metaKey) &&
          e.key.toLowerCase() === "z" &&
          !busy &&
          !(e.target instanceof HTMLInputElement)
        ) {
          e.preventDefault();
          undoStroke();
        }
      }}
    >
      <StudioOverlayHeading
        id="ds-pixel-title"
        title={t.title}
        icon="previewImage"
        closeLabel={t.cancel}
        onClose={dismiss}
      />
      <div className="ds-pixel-body">
        <div className="ds-pixel-panel" inert={!!busy}>
          <div className="ds-pixel-modes">
            {(["grid", "light", "dark", "hoodie", "mask"] as const).map((m) => (
              <button
                type="button"
                key={m}
                data-bg={m}
                aria-label={t[m]}
                title={t[m]}
                aria-pressed={bg === m}
                onClick={() => {
                  if ((bg === "hoodie") !== (m === "hoodie")) setNative(false);
                  setBg(m);
                }}
              >
                {m === "hoodie" ? (
                  <StudioIcon name="garmentOutline" />
                ) : m === "mask" ? (
                  t.mask
                ) : (
                  <i />
                )}
              </button>
            ))}
            <span dir="ltr">
              {dimensions.width} × {dimensions.height}
            </span>
          </div>
          <PixelStage
            key={bg === "hoodie" ? "garment" : "source"}
            t={t}
            frame={frame}
            mode={bg}
            controller={controller}
            id={id}
            dimensions={dimensions}
            draft={draft}
            tool={tool}
            diameter={diameter}
            softness={soft}
            before={before}
            compare={compare}
            native={setNative}
            pick={pick}
            stroke={stroke}
            fail={fail}
          />
        </div>
        <div className="ds-pixel-settings" inert={!!busy || !frame}>
          <div className="ds-pixel-tabs">
            {(["adjust", "remove", "edges", "cutout"] as const).map((k) => (
              <button
                type="button"
                key={k}
                data-pixel-tab={k}
                aria-pressed={tab === k}
                onClick={() => {
                  setTab(k);
                  toggleTool(k === "remove" ? "pick" : "pan");
                  setError(undefined);
                }}
              >
                {t[k]}
              </button>
            ))}
          </div>
          <div className="ds-pixel-scroll" key={tab}>
            {tab === "adjust" && (
              <>
                <div className="ds-pixel-row ds-presets">
                  {(Object.keys(presets) as (keyof typeof presets)[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => patch({ adjust: { ...neutral, ...presets[k] } })}
                    >
                      {t[k]}
                    </button>
                  ))}
                </div>
                {slider("exposure")}
                {slider("contrast")}
                {slider("saturation")}
                {slider("hue")}
                {slider("warmth")}
                <details>
                  <summary>{t.more}</summary>
                  {slider("grayscale")}
                  {slider("invert")}
                  {slider("blur")}
                  {slider("sharpness")}
                </details>
              </>
            )}
            {tab === "remove" && (
              <>
                <p>{t.sample}</p>
                <div className="ds-pixel-row">
                  <button
                    type="button"
                    aria-pressed={tool === "pick"}
                    onClick={() => toggleTool(tool === "pick" ? "pan" : "pick")}
                  >
                    <StudioIcon name="eyedropper" />
                    {t.pick}
                  </button>
                  <input
                    aria-label={t.color}
                    type="color"
                    value={key?.color ?? "#ffffff"}
                    onChange={(e) => sample(e.target.value, key ?? { x: 0, y: 0 }, false)}
                  />
                  <input
                    className="ds-pixel-hex"
                    type="text"
                    dir="ltr"
                    aria-label={t.color + " HEX"}
                    maxLength={7}
                    placeholder="#ffffff"
                    value={manual}
                    onChange={(e) => {
                      const s = e.target.value;
                      setManual(s);
                      if (/^#?[0-9a-f]{6}$/i.test(s))
                        sample(s.startsWith("#") ? s : "#" + s, key ?? { x: 0, y: 0 }, false);
                    }}
                    onBlur={() => setManual(key?.color ?? "")}
                  />
                </div>
                {key && (
                  <>
                    <div className="ds-pixel-row">
                      {[true, false].map((flag) => (
                        <button
                          type="button"
                          key={String(flag)}
                          aria-pressed={key.connected === flag}
                          onClick={() => patch({ key: { ...key, connected: flag } })}
                        >
                          {flag ? t.connected : t.all}
                        </button>
                      ))}
                    </div>
                    {(["tolerance", "softness", "spill"] as const).map((k) => (
                      <Slider
                        t={t}
                        key={k}
                        name={k}
                        label={t[k]}
                        value={key[k]}
                        reset={{ tolerance: 15, softness: 18, spill: 55 }[k]}
                        set={(value) => patch({ key: { ...key, [k]: value } })}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        patch({ key: undefined });
                        setManual("");
                      }}
                    >
                      {t.removeKey}
                    </button>
                  </>
                )}
              </>
            )}
            {tab === "edges" && (
              <>
                <div className="ds-pixel-row">
                  {[false, true].map((contour) => (
                    <button
                      key={String(contour)}
                      type="button"
                      aria-pressed={settings.contour === contour}
                      onClick={() => patch({ contour })}
                    >
                      {contour ? t.contour : t.rectangle}
                    </button>
                  ))}
                </div>
                <Slider
                  t={t}
                  name="width"
                  label={t.width}
                  range={[
                    0,
                    Math.max(1, Math.floor(Math.min(dimensions.width, dimensions.height) * 0.5)),
                    1,
                  ]}
                  value={settings.fade}
                  set={(fade) => patch({ fade })}
                />
                <Slider
                  t={t}
                  name="softness"
                  label={t.softness}
                  value={settings.softness}
                  reset={initial.softness}
                  set={(softness) => patch({ softness })}
                />
                <p>{t.fadeHint}</p>
              </>
            )}
            {tab === "cutout" && (
              <>
                <div className="ds-pixel-row">
                  {(["u2netp", "modnet"] as const).map((m) => (
                    <button
                      type="button"
                      key={m}
                      aria-pressed={model === m}
                      onClick={() => setModel(m)}
                    >
                      {m === "modnet" ? t.portrait : t.general}
                    </button>
                  ))}
                </div>
                <button className="ds-pixel-auto" type="button" onClick={extract}>
                  {t.auto}
                </button>
                {ink && (
                  <button
                    type="button"
                    aria-pressed={!!settings.flat}
                    onClick={() => patch({ subject: false, flat: settings.flat ? undefined : ink })}
                  >
                    {t.flat}
                  </button>
                )}
                {settings.subject && (
                  <button type="button" aria-pressed onClick={() => patch({ subject: false })}>
                    {t.active} ×
                  </button>
                )}
                <p>{t.local}</p>
                <details>
                  <summary>{t.checks}</summary>
                  <p>{t.checkerHelp}</p>
                  {detected ? (
                    <button
                      type="button"
                      aria-pressed={!!settings.grid}
                      onClick={() => patch({ grid: settings.grid ? undefined : detected })}
                    >
                      {t.useGrid} · {Math.round(detected.confidence * 100)}%
                    </button>
                  ) : (
                    <p>{t.uncertain}</p>
                  )}
                </details>
                <h3>{t.brush}</h3>
                <div className="ds-pixel-row">
                  {(["pan", "erase", "restore"] as const).map((k) => (
                    <button
                      type="button"
                      key={k}
                      aria-pressed={tool === k}
                      onClick={() => toggleTool(k)}
                    >
                      {t[k]}
                    </button>
                  ))}
                </div>
                <Slider
                  t={t}
                  name="diameter"
                  label={t.size}
                  range={[1, Math.max(50, Math.round(dimensions.width / 2)), 1]}
                  value={diameter}
                  reset={Math.max(4, Math.round(dimensions.width * 0.055))}
                  set={setDiameter}
                />
                <Slider
                  t={t}
                  name="softness"
                  label={t.softness}
                  value={soft}
                  reset={28}
                  set={setSoft}
                />
                <div className="ds-pixel-row">
                  <button type="button" disabled={!settings.strokes.length} onClick={undoStroke}>
                    {t.undo}
                  </button>
                  <button
                    type="button"
                    disabled={!redo.length}
                    onClick={() => {
                      const s = redo.at(-1);
                      if (s) {
                        setRedo(redo.slice(0, -1));
                        patch({ strokes: [...settings.strokes, s] });
                      }
                    }}
                  >
                    {t.redo}
                  </button>
                </div>
                <p>{t.brushHelp}</p>
              </>
            )}
          </div>
        </div>
      </div>
      <footer>
        {(busy || error || !frame) && (
          <span role={error ? "alert" : "status"}>{t[busy ?? error ?? "loading"]}</span>
        )}
        {busy === "running" ? (
          <button type="button" onClick={() => session.current?.cancelModel()}>
            {t.stop}
          </button>
        ) : (
          <button
            type="button"
            disabled={!!busy || !changed(settings)}
            onClick={() => {
              sampled.current++;
              setSampling(false);
              setSettings(initial);
              setRedo([]);
              setError(undefined);
              setManual("");
              setTool("pan");
            }}
          >
            {t.reset}
          </button>
        )}
        <button type="button" onClick={dismiss}>
          {t.cancel}
        </button>
        <button
          type="button"
          disabled={!!busy || sampling || !frame || !changed(settings)}
          className="ds-overlay-primary ds-pixel-apply"
          onClick={apply}
        >
          <StudioIcon name="check" />
          {t.apply}
        </button>
      </footer>
    </dialog>
  );
}
