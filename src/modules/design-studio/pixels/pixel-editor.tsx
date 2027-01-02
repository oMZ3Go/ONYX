import { controls, record, maxOperations, type History } from "./draft";
import {
  contrastTone,
  gridChoice,
  rememberGrid,
  type GridTone,
  type GridPreference,
} from "./backdrop";
import { ColorRange, type SampleMode } from "./color-range";
import { destination } from "../rabbit/guide";
import { useCallback, useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { StudioCopy } from "../types";
import type { EditorController } from "../editor/controller";
import type { ImageDraft } from "../editor/image-model";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { StudioIcon } from "../components/studio-icon";
import { clickedBackdrop, useStudioDialog } from "../components/use-studio-dialog";
import { adjustments, changed, initial, neutral, presets, type Settings } from "./process";
import { PixelSession } from "./session";
import { PixelStage, type Tool, type Backdrop } from "./stage";
import type { Profile, Point, Stroke } from "./mask";
import type { Raster } from "./png";
import "./pixel-editor.css";

type Labels = StudioCopy["pixels"];
import { screens, type Screen } from "./halftone";
const tabs = {
  adjust: ["adjustments", "adjust"],
  cutout: ["lasso", "shortBg"],
  remove: ["palette", "shortColor"],
  edges: ["shadow", "shortEdges"],
  effects: ["dotScreen", "effects"],
} as const;
type Tab = keyof typeof tabs;
const clearMask = {
  grid: undefined,
  flat: undefined,
  paper: undefined,
  subject: false,
  modelId: undefined,
};
type Props = {
  auto?: boolean;
  pending?: { blob?: Blob };
  onDraft?: (blob: Blob) => void;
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
    if (raw?.trim() && valid(+raw) && +raw !== value) set(+raw);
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

export function PixelEditor({
  t,
  id,
  controller,
  dimensions,
  draft,
  close,
  auto,
  pending,
  onDraft,
}: Props) {
  const [open, setOpen] = useState(true);
  const ref = useStudioDialog(open, close);
  const session = useRef<PixelSession | null>(null);
  const [history, setHistory] = useState<History>({ past: [], now: initial, future: [] });
  const draftSettings = history.now;
  const grouping = useRef<{ input: EventTarget; at: number; recorded: boolean } | undefined>(
    undefined,
  );
  const cancelDrag = useRef<History | null>(null);
  const dragging = useRef(false),
    grouped = useRef(false);
  const [guard, setGuard] = useState(true),
    [region, setRegion] = useState(false);
  const [sampleMode, chooseSample] = useState<SampleMode>();
  const [extend, setExtend] = useState(false);
  const [selection, setSelection] = useState(false);
  const [replace, setReplace] = useState(false);
  const [target, setTarget] = useState("#3461d6");
  const [task, setTask] = useState(0);
  const attempt = useRef(0);
  const [tab, setTab] = useState<Tab>(auto ? "cutout" : "adjust");
  const settings = useMemo(() => controls(draftSettings, tab), [draftSettings, tab]);
  const [choice, choose] = useState(gridChoice);
  const [tone, setTone] = useState<GridTone>("neutral");
  const [bg, setBg] = useState<Backdrop>("grid");
  const [tool, setTool] = useState<Tool>("pan");
  const [diameter, setDiameter] = useState(Math.max(4, Math.round(dimensions.width * 0.055)));
  const [soft, setSoft] = useState(28);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [before, compare] = useState(false),
    [native, setNative] = useState(false);
  const [frame, setFrame] = useState<Raster & { missingContour?: boolean }>();
  const [profile, setProfile] = useState<Profile>();
  const detected = profile?.grid,
    ink = profile?.ink;
  const affected = selection && !!settings.key && tab === "remove";
  const [model, setModel] = useState<"u2netp" | "modnet">("u2netp");
  const [busy, setBusy] = useState<"running" | "busy" | null>(null);
  const [error, setError] = useState<keyof Labels>();
  const [manual, setManual] = useState("");
  const lock = useRef(false);
  const sampled = useRef(0);
  const [sampling, setSampling] = useState(false);
  const fail = useCallback(() => setError("failed"), [setError]);
  function allowed(base: Settings) {
    if ((base.steps?.length ?? 0) < maxOperations) return true;
    setError("limit");
    setSampling(false);
    return false;
  }
  const patch = (part: Partial<Settings>, base = settings) => {
    if (!allowed(base)) return;
    sampled.current++;
    setSampling(false);
    const group = grouped.current;
    if (grouping.current) grouping.current.recorded = true;
    if (!part.strokes) setRedo([]);
    grouped.current = dragging.current;
    setHistory((h) => record(h, part, group, base));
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
      s = new PixelSession(controller, id, pending);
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
          setProfile(result);
          if (auto) {
            setBusy("running");
            setTask((v) => v + 1);
          }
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
  }, [controller, id, fail, auto, pending]);
  useEffect(() => {
    if (detected === undefined || !open) return;
    const timer = requestAnimationFrame(() =>
      session.current?.preview({
        settings: draftSettings,
        selection: affected,
        before,
        native,
        ready: setFrame,
        error: fail,
      }),
    );
    return () => cancelAnimationFrame(timer);
  }, [draftSettings, affected, before, native, detected, open, fail]);
  useEffect(() => {
    if (!frame || choice !== "auto" || affected || before) return;
    const handle = window.setTimeout(() => setTone((prev) => contrastTone(frame, prev)), 120);
    return () => clearTimeout(handle);
  }, [frame, choice, affected, before]);
  async function apply() {
    if (lock.current || busy || sampling || !session.current) return;
    const s = session.current;
    setBusy("busy");
    lock.current = true;
    setError(undefined);
    try {
      const blob = await s.apply(draftSettings);
      if (blob && session.current === s) onDraft?.(blob);
      if (session.current === s) dismiss();
    } catch (e) {
      if (session.current === s) {
        const reason =
          e instanceof Error ? ("code" in e ? e.code : "reason" in e ? e.reason : e.message) : "";
        setError(
          reason === "quota"
            ? "quota"
            : reason === "unchanged"
              ? "noChange"
              : typeof reason === "string" && reason.includes("budget")
                ? "budget"
                : "error",
        );
        setBusy(null);
        lock.current = false;
      }
    }
  }
  const started = useRef(0);
  useEffect(() => {
    const s = session.current;
    if (!s || !profile || !task || started.current === task) return;
    const token = ++attempt.current;
    // Allow a paint and cancellation before potentially expensive inference.
    const timer = requestAnimationFrame(() => {
      if (token !== attempt.current || session.current !== s) return;
      started.current = task;
      const smart = task > 0;
      const run = async () => {
        setBusy("running");
        setError(undefined);
        try {
          const { paper, ink, grid, alpha } = settings.steps?.length
            ? await s.inspect(settings.steps)
            : profile;
          if (session.current !== s || token !== attempt.current) return;
          if (smart && alpha && !grid) {
            setError("existing");
            return;
          }
          const mode =
            smart && grid
              ? { grid }
              : smart && ink
                ? { flat: ink }
                : smart && paper
                  ? { paper }
                  : {
                      subject: true,
                      modelId: await s.extract(smart ? "u2netp" : model, settings.steps),
                    };
          if (session.current !== s || token !== attempt.current) return;
          setHistory((h) => record(h, { ...clearMask, ...mode }, false, settings));
          if ("subject" in mode && smart) setBg("mask");
        } catch (e) {
          if (
            session.current === s &&
            token === attempt.current &&
            e instanceof Error &&
            e.message !== "cancel"
          ) {
            setError(e.message === "confidence" ? "confidence" : "model");
            if (smart) setBg("mask");
          }
        } finally {
          if (session.current === s && attempt.current === token) setBusy(null);
        }
      };
      void run();
    });
    return () => cancelAnimationFrame(timer);
  }, [task, model, profile, settings]);
  function start(smart: boolean) {
    if (busy || !allowed(settings)) return;
    setBusy("running");
    setTask((v) => (smart ? 1 : -1) * (Math.abs(v) + 1));
  }
  function move(back: boolean) {
    if (busy) return;
    grouped.current = false;
    grouping.current = undefined;
    const { past, now, future } = history;
    const next = (back ? past : future).at(-1);
    if (!next) return;
    sampled.current++;
    setSampling(false);
    setError(undefined);
    setRedo([]);
    setHistory({
      past: back ? past.slice(0, -1) : [...past, now],
      now: next,
      future: back ? [...future, now] : future.slice(0, -1),
    });
    chooseSample(undefined);
    setManual(next.key?.color ?? "");
    setExtend(false);
    setReplace(!!next.key?.replace);
    if (next.key?.replace) setTarget(next.key.replace);
  }
  function sample(color: string, point: Point, connected = true) {
    if (sampleMode && settings.key) {
      const k = settings.key;
      const list = [...new Set([...(k[sampleMode] ?? []), color])].slice(-12);
      patch({
        key: {
          ...k,
          [sampleMode]: list,
          seeds:
            sampleMode === "include" && connected && k.connected
              ? [...(k.seeds ?? []), point].slice(-64)
              : k.seeds,
        },
      });
      setManual(k.color);
      chooseSample(undefined);
      return;
    }
    const base = controls(draftSettings, "remove", !!settings.key && !grouped.current);
    patch(
      {
        key: {
          tolerance: 15,
          softness: 18,
          spill: 55,
          ...base.key,
          connected: connected ? (settings.key?.connected ?? true) : false,
          range: undefined,
          x: point.x,
          y: point.y,
          seeds: undefined,
          color,
          replace: replace ? target : undefined,
        },
      },
      base,
    );
    setManual(color);
  }
  async function pick(p: Point) {
    const s = session.current;
    if (!s) return;
    const token = ++sampled.current;
    setSampling(true);
    try {
      const result = await s.sample(
        p,
        sampleMode || extend ? settings : controls(draftSettings, "remove", !!settings.key),
      );
      if (session.current === s && token === sampled.current) {
        if (extend && settings.key?.connected) {
          patch({ key: { ...settings.key, seeds: [...(settings.key.seeds ?? []), p].slice(-64) } });
        } else sample(result.color, p);
      }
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
    const paper = settings.paper ?? profile?.paper;
    patch({
      strokes: [
        ...settings.strokes,
        v.restore && guard && paper ? { ...v, guard: paper, region } : v,
      ],
    });
  }
  const key = !!settings.key?.replace === replace ? settings.key : undefined;
  const toggleTool = (next: Tool) => {
    sampled.current++;
    setSampling(false);
    setTool(next);
    if (next === "pick") {
      setSelection(false);
      if (bg === "mask") setBg("grid");
    }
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
  const screen = settings.screen;
  const effect = (part: Partial<Screen>) =>
    patch({ screen: { ...(screen ?? screens.fine), ...part } });
  return (
    <dialog
      onPointerDownCapture={(e) => {
        dragging.current = e.target instanceof HTMLInputElement && e.target.type === "range";
        cancelDrag.current = dragging.current ? history : null;
        grouped.current = false;
        grouping.current = undefined;
      }}
      onInputCapture={(e) => {
        if (dragging.current) return;
        const now = e.timeStamp,
          previous = grouping.current;
        grouped.current =
          !!previous?.recorded && previous.input === e.target && now - previous.at < 700;
        grouping.current = { input: e.target, at: now, recorded: grouped.current };
      }}
      onBlurCapture={() => {
        grouping.current = undefined;
        grouped.current = false;
      }}
      onPointerUpCapture={() => {
        dragging.current = grouped.current = false;
        cancelDrag.current = null;
      }}
      onPointerCancelCapture={() => {
        if (cancelDrag.current) setHistory(cancelDrag.current);
        cancelDrag.current = null;
        dragging.current = grouped.current = false;
      }}
      ref={ref}
      className="ds-overlay ds-pixel-editor"
      data-open={open}
      data-session-undo={history.past.length}
      data-session-redo={history.future.length}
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
          move(!e.shiftKey);
        }
      }}
    >
      <StudioOverlayHeading
        id="ds-pixel-title"
        title={auto && tab === "cutout" ? t.auto : t.title}
        icon="previewImage"
        closeLabel={t.cancel}
        onClose={dismiss}
      />
      <div className="ds-pixel-body">
        <div className="ds-pixel-panel" inert={!!busy}>
          <div className="ds-pixel-modes" role="group" aria-label={t.viewTools}>
            <label
              className="ds-grid-choice"
              data-tooltip={t.previewBackground}
              data-check={choice === "auto" ? tone : choice}
              data-surface={bg}
            >
              <i aria-hidden />
              <select
                aria-label={t.previewBackground}
                value={bg !== "grid" ? bg : choice === "auto" ? "auto" : choice + "Grid"}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (bg === "hoodie") setNative(false);
                  if (value === "dark" || value === "light") {
                    setBg(value);
                    return;
                  }
                  const next = value.replace("Grid", "") as GridPreference;
                  choose(next);
                  rememberGrid(next);
                  setBg("grid");
                }}
              >
                {(bg === "hoodie" || bg === "mask") && (
                  <option value={bg} hidden>
                    {t[bg]}
                  </option>
                )}
                <option value="auto">{t.autoGrid}</option>
                <option value="darkGrid">{t.darkGrid}</option>
                <option value="lightGrid">{t.lightGrid}</option>
                <option value="light">{t.light}</option>
                <option value="dark">{t.dark}</option>
              </select>
            </label>
            {(["hoodie", "mask"] as const).map((m) =>
              pending && m === "hoodie" ? null : (
                <button
                  type="button"
                  key={m}
                  data-bg={m}
                  data-tooltip={t[m]}
                  aria-label={t[m]}
                  aria-pressed={bg === m}
                  onClick={() => {
                    if (bg === "hoodie" || m === "hoodie") setNative(false);
                    setBg(bg === m ? "grid" : m);
                  }}
                >
                  {m === "hoodie" ? (
                    <StudioIcon name="garmentOutline" />
                  ) : (
                    <StudioIcon name="maskView" />
                  )}
                </button>
              ),
            )}
            <div className="ds-pixel-history">
              {(["undo", "redo"] as const).map((k) => (
                <button
                  type="button"
                  key={k}
                  data-tooltip={k === "undo" ? t.sessionUndo : t.sessionRedo}
                  aria-label={k === "undo" ? t.sessionUndo : t.sessionRedo}
                  disabled={!(k === "undo" ? history.past : history.future).length}
                  onClick={() => move(k === "undo")}
                >
                  <StudioIcon name={k} />
                </button>
              ))}
            </div>
            <span dir="ltr">
              {dimensions.width} × {dimensions.height}
            </span>
          </div>
          <PixelStage
            key={bg === "hoodie" ? "garment" : "source"}
            t={t}
            frame={frame}
            grid={choice === "auto" ? tone : choice}
            mode={affected ? "mask" : bg}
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
        <div className="ds-pixel-settings" inert={!!busy || !frame} aria-busy={!!busy}>
          <div className="ds-pixel-tabs" role="group" aria-label={t.editTools}>
            {(Object.keys(tabs) as Tab[]).map((k) => (
              <button
                type="button"
                key={k}
                data-pixel-tab={k}
                ref={
                  k === "effects"
                    ? destination("effectsTab")
                    : k === "remove"
                      ? destination("colorTab")
                      : undefined
                }
                aria-pressed={tab === k}
                onClick={() => {
                  setTab(k);
                  chooseSample(undefined);
                  setExtend(false);
                  const next = controls(draftSettings, k);
                  setManual(next.key?.color ?? "");
                  setReplace(!!next.key?.replace);
                  if (next.key?.replace) setTarget(next.key.replace);
                  setSelection(false);
                  toggleTool(k === "remove" ? "pick" : "pan");
                  setError(undefined);
                }}
              >
                <StudioIcon name={tabs[k][0]} />
                {t[tabs[k][1]]}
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
                <div className="ds-pixel-row">
                  {[false, true].map((flag) => (
                    <button
                      type="button"
                      ref={flag ? destination("replace") : undefined}
                      data-color-mode={flag ? "replace" : "remove"}
                      key={String(flag)}
                      aria-pressed={replace === flag}
                      onClick={() => {
                        setReplace(flag);
                        if (key && flag !== replace) {
                          setManual("");
                          chooseSample(undefined);
                          setExtend(false);
                          setSelection(false);
                        }
                      }}
                    >
                      {flag ? t.replace : t.subtract}
                    </button>
                  ))}
                </div>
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
                {replace && (
                  <div className="ds-pixel-row">
                    <label htmlFor="ds-pixel-target">{t.target}</label>
                    <input
                      id="ds-pixel-target"
                      type="color"
                      value={target}
                      onChange={(e) => {
                        setTarget(e.target.value);
                        if (key) patch({ key: { ...key, replace: e.target.value } });
                      }}
                    />
                    <input
                      key={target}
                      className="ds-pixel-hex"
                      dir="ltr"
                      aria-label={t.target + " HEX"}
                      maxLength={7}
                      defaultValue={target}
                      onBlur={(e) => {
                        const v = e.target.value.replace(/^#/, "");
                        if (/^[a-f0-9]{6}$/i.test(v)) {
                          setTarget("#" + v);
                          if (key && key.replace !== "#" + v)
                            patch({ key: { ...key, replace: "#" + v } });
                        } else e.target.value = target;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                    />
                  </div>
                )}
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
                    <ColorRange
                      t={t}
                      sample={key}
                      mode={sampleMode}
                      choose={(mode) => {
                        chooseSample(mode);
                        setExtend(false);
                        toggleTool("pick");
                      }}
                      patch={(part) => patch({ key: { ...key, ...part } })}
                    />
                    {key.connected && (
                      <button
                        type="button"
                        aria-pressed={extend}
                        onClick={() => {
                          chooseSample(undefined);
                          setExtend(!extend);
                          toggleTool("pick");
                        }}
                      >
                        {t.extend}
                      </button>
                    )}
                    <div className="ds-pixel-row">
                      <button
                        type="button"
                        aria-pressed={affected}
                        onClick={() => {
                          setSelection(!selection);
                          setTool("pan");
                          if (bg === "hoodie") setBg("grid");
                        }}
                      >
                        {t.affected}
                      </button>
                      {replace && (
                        <button
                          type="button"
                          aria-pressed={!!key.solid}
                          onClick={() => patch({ key: { ...key, solid: !key.solid } })}
                        >
                          {key.solid ? t.solid : t.texture}
                        </button>
                      )}
                    </div>
                    <Slider
                      name="strength"
                      t={t}
                      label={t.strength}
                      value={key.strength ?? 100}
                      reset={100}
                      set={(strength) => patch({ key: { ...key, strength } })}
                    />
                    {(["tolerance", "softness", "spill"] as const).map((k) =>
                      k === "spill" && replace ? null : (
                        <Slider
                          t={t}
                          key={k}
                          name={k}
                          label={t[k]}
                          value={key[k]}
                          reset={{ tolerance: 15, softness: 18, spill: 55 }[k]}
                          set={(value) => patch({ key: { ...key, [k]: value } })}
                        />
                      ),
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        patch({ key: undefined });
                        setExtend(false);
                        setManual("");
                      }}
                    >
                      {t.removeKey}
                    </button>
                  </>
                )}
              </>
            )}
            {tab === "effects" && (
              <>
                <h3>{t.halftone}</h3>
                <div className="ds-pixel-row ds-screen-modes">
                  {(["full", "artwork", "fades"] as const).map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      ref={mode === "artwork" ? destination("halftone") : undefined}
                      data-screen-mode={mode}
                      aria-pressed={screen?.mode === mode}
                      onClick={() =>
                        effect({ mode, original: true, gaps: true, coverage: 100, inverse: false })
                      }
                    >
                      {t[mode]}
                    </button>
                  ))}
                </div>
                {screen?.mode === "artwork" && frame && frame.missingContour && (
                  <>
                    <p role="status">{t.needsMask}</p>
                    <button type="button" onClick={() => setTab("cutout")}>
                      {t.auto}
                    </button>
                  </>
                )}

                <div className="ds-pixel-row">
                  {(Object.keys(screens) as (keyof typeof screens)[]).map((k) => (
                    <button
                      type="button"
                      data-screen={k}
                      key={k}
                      aria-pressed={
                        screen?.spacing === screens[k].spacing && screen?.shape === screens[k].shape
                      }
                      onClick={() =>
                        patch({ screen: { ...screens[k], mode: screen?.mode ?? "full" } })
                      }
                    >
                      {t[k]}
                    </button>
                  ))}
                </div>
                <p>{t.detail}</p>
                {screen && (
                  <>
                    <div className="ds-pixel-row">
                      {(["round", "diamond", "line"] as const).map((shape) => (
                        <button
                          type="button"
                          key={shape}
                          aria-pressed={screen.shape === shape}
                          onClick={() => effect({ shape })}
                        >
                          {t[shape]}
                        </button>
                      ))}
                    </div>
                    {screen.mode === "artwork" && (
                      <>
                        <button
                          type="button"
                          aria-pressed={screen.holes}
                          onClick={() => effect({ holes: !screen.holes })}
                        >
                          {t.holes}
                        </button>
                        <Slider
                          name="band"
                          t={t}
                          label={t.band}
                          range={[
                            1,
                            Math.max(
                              100,
                              Math.ceil(Math.min(dimensions.width, dimensions.height) * 0.5),
                            ),
                            1,
                          ]}
                          reset={40}
                          value={screen.band}
                          set={(band) => effect({ band })}
                        />
                      </>
                    )}
                    {screen.mode !== "full" && (
                      <>
                        <Slider
                          name="falloff"
                          t={t}
                          label={t.falloff}
                          range={[20, 300, 1]}
                          reset={100}
                          value={screen.falloff}
                          set={(falloff) => effect({ falloff })}
                        />
                        <Slider
                          name="strength"
                          t={t}
                          label={t.strength}
                          reset={100}
                          value={screen.strength}
                          set={(strength) => effect({ strength })}
                        />
                      </>
                    )}
                    {(["spacing", "angle", "density", "coverage"] as const)
                      .filter((k) => k !== "density" || screen.mode === "full")
                      .map((k) => (
                        <Slider
                          key={k}
                          t={t}
                          name={k}
                          label={k === "coverage" && screen.mode !== "full" ? t.sizeDots : t[k]}
                          range={
                            k === "spacing"
                              ? [3, 100, 1]
                              : k === "angle"
                                ? [-90, 90, 1]
                                : [0, 200, 1]
                          }
                          reset={screens.fine[k]}
                          value={screen[k]}
                          set={(v) => effect({ [k]: v })}
                        />
                      ))}
                    <div className="ds-pixel-row">
                      {(["inverse", "gaps"] as const).map((k) => (
                        <button
                          type="button"
                          key={k}
                          aria-pressed={screen[k]}
                          onClick={() => effect({ [k]: !screen[k] })}
                        >
                          {t[k]}
                        </button>
                      ))}
                    </div>
                    <div className="ds-pixel-row">
                      <button
                        type="button"
                        aria-pressed={!screen.original}
                        onClick={() => effect({ original: !screen.original })}
                      >
                        {t.ink}
                      </button>
                      <input
                        type="color"
                        aria-label={t.ink}
                        value={screen.ink}
                        onChange={(e) => effect({ original: false, ink: e.target.value })}
                      />
                    </div>
                    <button type="button" onClick={() => patch({ screen: undefined })}>
                      {t.clearScreen}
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
                <button className="ds-remove-background" type="button" onClick={() => start(true)}>
                  <StudioIcon name="lasso" />
                  {t.auto}
                </button>
                <div className="ds-pixel-row ds-inference">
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
                  <button className="ds-pixel-auto" type="button" onClick={() => start(false)}>
                    {t.tryModel}
                  </button>
                </div>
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
                {tool === "restore" && profile?.paper && (
                  <div className="ds-pixel-row">
                    <button type="button" aria-pressed={guard} onClick={() => setGuard(!guard)}>
                      {t.guard}
                    </button>
                    {guard && (
                      <button
                        type="button"
                        aria-pressed={region}
                        onClick={() => setRegion(!region)}
                      >
                        {t.region}
                      </button>
                    )}
                  </div>
                )}
                {settings.paper && (
                  <Slider
                    name="shade"
                    t={t}
                    label={t.shade}
                    value={settings.paper.shadow}
                    set={(shadow) => patch({ paper: { ...settings.paper!, shadow } })}
                  />
                )}
                {settings.subject && <p>{t.review}</p>}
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
                {ink && (
                  <button
                    type="button"
                    aria-pressed={!!settings.flat}
                    onClick={() => patch({ ...clearMask, flat: settings.flat ? undefined : ink })}
                  >
                    {t.flat}
                  </button>
                )}
                {settings.subject && (
                  <button type="button" aria-pressed onClick={() => patch({ subject: false })}>
                    {t.active} ×
                  </button>
                )}
                {settings.grid && (
                  <Slider
                    name="gridTolerance"
                    t={t}
                    label={t.tolerance}
                    range={[0, 70, 1]}
                    reset={
                      settings.grid.colors ? Math.min(26, Math.round(settings.grid.high * 0.36)) : 8
                    }
                    value={
                      settings.grid.tolerance ??
                      (settings.grid.colors
                        ? Math.min(26, Math.round(settings.grid.high * 0.36))
                        : 8)
                    }
                    set={(tolerance) => patch({ grid: { ...settings.grid!, tolerance } })}
                  />
                )}
                <p>{t.local}</p>
                <details>
                  <summary>{t.checks}</summary>
                  <p>{t.checkerHelp}</p>
                  {detected ? (
                    <button
                      type="button"
                      aria-pressed={!!settings.grid}
                      onClick={() =>
                        patch({ ...clearMask, grid: settings.grid ? undefined : detected })
                      }
                    >
                      {t.useGrid} · {Math.round(detected.confidence * 100)}%
                    </button>
                  ) : (
                    <p>{t.uncertain}</p>
                  )}
                </details>
              </>
            )}
          </div>
        </div>
      </div>
      <footer>
        {(busy || error || !frame) && (
          <span role={error ? "alert" : "status"}>{t[busy ?? error ?? "loading"]}</span>
        )}
        {!busy && (error === "confidence" || error === "model") && tab === "cutout" && (
          <button type="button" className="ds-cutout-retry" onClick={() => start(task > 0)}>
            {t.retryCutout}
          </button>
        )}
        {busy === "running" ? (
          <button
            type="button"
            onClick={() => {
              attempt.current++;
              session.current?.cancelModel();
              setBusy(null);
            }}
          >
            {t.stop}
          </button>
        ) : (
          <button
            type="button"
            disabled={!!busy || !changed(draftSettings)}
            onClick={() => {
              sampled.current++;
              setSampling(false);
              setHistory((h) => record(h, initial, false, initial));
              setReplace(false);
              setExtend(false);
              setSelection(false);
              setRedo([]);
              setError(undefined);
              setManual("");
              setTool("pan");
            }}
          >
            {t.reset}
          </button>
        )}
        <button type="button" className="ds-pixel-cancel" onClick={dismiss}>
          {t.cancel}
        </button>
        <button
          type="button"
          disabled={!!busy || sampling || !frame || !changed(draftSettings)}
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
