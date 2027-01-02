import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "../editor/use-editor";
import type { LocalizedStudioProps, Side } from "../types";
import type { ModelView } from "./view-menu";
import type { Viewer } from "./renderer";
import "./preview.css";

const visited = new WeakSet<Document>();
type Props = LocalizedStudioProps & {
  editor: Editor;
  review?: boolean;
  hand?: boolean;
  guides: { outline: boolean; smart: boolean; rotation: boolean };
  onCanvasTap?: () => void;
  side: Side;
  controls: ModelView;
};
export function PreviewMode(props: Props) {
  const [painted, retain] = useState(false);
  const { active } = props.controls;
  useEffect(() => {
    if (active || !painted) return;
    const reduced =
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motionPaused === "true";
    const timer = setTimeout(() => retain(false), reduced ? 0 : 260);
    return () => clearTimeout(timer);
  }, [active, painted]);
  return active || painted ? (
    <Model key={props.editor.state.project.id} {...props} retain={retain} />
  ) : null;
}
function Model({
  editor,
  review,
  side,
  locale,
  hand,
  guides,
  onCanvasTap,
  controls,
  retain,
}: Props & { retain: (value: boolean) => void }) {
  const { active, pose, playing, physics, camera } = controls;
  const { controller } = editor;
  const ar = locale === "ar";
  const ref = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [initial] = useState(side);
  const [attempt, retry] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const preventStart = useRef(false);
  const pause = () => {
    preventStart.current = true;
    viewer.current?.pause();
    if (controls.playing) controls.play(false);
  };
  const interaction = useRef({ hand, onCanvasTap, guides, pause, controls });
  useLayoutEffect(() => {
    interaction.current = { hand, onCanvasTap, guides, pause, controls };
  });
  useEffect(() => {
    viewer.current?.invalidate();
  }, [guides.outline, status]);
  // Existing 2D selection doesn't count. Listen before awaiting imports or geometry.
  useLayoutEffect(() => {
    let previous = controller.getSnapshot();
    return controller.subscribe(() => {
      const state = controller.getSnapshot();
      if (
        !review &&
        ((previous.selection !== state.selection && state.selection[state.activeSide].length) ||
          controller.getGesture())
      )
        interaction.current.pause();
      previous = state;
    });
  }, [controller, review]);
  useEffect(() => {
    if (
      !active ||
      status !== "ready" ||
      visited.has(document) ||
      ref.current?.closest("[data-practice]")
    )
      return;
    const el = ref.current!;
    const start = () => {
      if (
        !interaction.current.controls.active ||
        document.hidden ||
        !el.isConnected ||
        !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        visited.has(document)
      )
        return;
      const b = el.getBoundingClientRect();
      if (
        !b.width ||
        !b.height ||
        b.bottom <= 0 ||
        b.right <= 0 ||
        b.left >= innerWidth ||
        b.top >= innerHeight
      )
        return;
      visited.add(document);
      observer.disconnect();
      document.removeEventListener("visibilitychange", start);
      document.removeEventListener("transitionend", start, true);
      document.removeEventListener("animationend", start, true);
      const c = interaction.current.controls;
      if (
        preventStart.current ||
        c.manual ||
        c.pose !== "relaxed" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.motionPaused === "true"
      )
        return;
      c.setPose("walk");
      c.play(true);
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) start();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", start);
    document.addEventListener("transitionend", start, true);
    document.addEventListener("animationend", start, true);
    start();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", start);
      document.removeEventListener("transitionend", start, true);
      document.removeEventListener("animationend", start, true);
    };
  }, [active, status]);
  useEffect(() => {
    const el = ref.current!;
    const job = new AbortController();
    const fail = () => {
      if (!job.signal.aborted) {
        interaction.current.controls.play(false);
        retain(false);
        viewer.current = null;
        setStatus("failed");
        job.abort();
      }
    };
    const select = (face: Side, id: string | null, additive = false) => {
      if (id) interaction.current.pause();
      const { view } = controller.getSnapshot();
      if (view !== "both" && view !== face) controller.setView(face);
      controller.select(face, id ? [id] : [], additive);
    };
    const timeout = window.setTimeout(fail, 25000);
    job.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
    el.addEventListener("webglcontextlost", fail, { signal: job.signal });
    const quality = el.closest<HTMLElement>(".ds-page")?.dataset.performance ?? "balanced";
    void import("./renderer")
      .then(async ({ mount }) => {
        job.signal.throwIfAborted();
        const instance = await mount(
          el,
          controller,
          initial,
          quality,
          review ? undefined : select,
          fail,
          job.signal,
          camera,
          () => interaction.current,
        );
        if (!job.signal.aborted) {
          clearTimeout(timeout);
          viewer.current = instance;
          retain(true);
          setStatus("ready");
        }
      })
      .catch(fail);
    return () => {
      job.abort();
      const c = interaction.current.controls;
      if (c.playing) c.play(false);
      viewer.current = null;
    };
  }, [attempt, controller, initial, review, camera, retain]);
  useLayoutEffect(() => {
    if (status === "ready") viewer.current?.pose(pose, playing, physics);
  }, [status, pose, playing, physics]);
  return (
    <div
      className="ds-model"
      data-state={status}
      inert={!active}
      data-active={active}
      aria-busy={status === "loading"}
      data-pose={pose}
      data-playing={playing}
      data-physics={physics}
      data-hand={hand}
    >
      <canvas
        ref={ref}
        key={attempt}
        tabIndex={status === "ready" ? 0 : -1}
        aria-label={
          ar
            ? "اسحب بالزر الأيمن للتدوير وبالأيسر للتحريك. اضغط مطولًا على المسافة للسحب فوق الطباعة. على اللمس، دوّر بإصبع وحرّك وكبّر بإصبعين."
            : "Right drag to orbit, left drag to move. Hold Space to pan over artwork. On touch, orbit with one finger or pan and zoom with two."
        }
      />
      {!review && (
        <div className="ds-cloth-handles" hidden>
          <div className="ds-screen-frame" aria-hidden="true" />
          <svg aria-hidden="true" className="ds-model-guides">
            <path />
          </svg>
          <output className="ds-model-angle" hidden />
          {(["move", "resize", "rotate"] as const).map((key) => (
            <button
              type="button"
              key={key}
              tabIndex={-1}
              data-grip={key}
              aria-label={
                key === "move"
                  ? ar
                    ? "تحريك"
                    : "Move"
                  : key === "resize"
                    ? ar
                      ? "تغيير الحجم"
                      : "Resize"
                    : ar
                      ? "تدوير"
                      : "Rotate"
              }
            >
              <span>{key === "move" ? "✥" : key === "resize" ? "⤡" : "↻"}</span>
            </button>
          ))}
        </div>
      )}
      {status !== "ready" && (
        <div role="status" className="ds-model-status">
          {status === "loading" ? (
            ar ? (
              "جارٍ تجهيز الهودي…"
            ) : (
              "Preparing hoodie…"
            )
          ) : (
            <>
              <span>{ar ? "تعذّر عرض الهودي ثلاثي الأبعاد" : "3D preview unavailable"}</span>
              <button
                type="button"
                onClick={() => {
                  setStatus("loading");
                  retry((n) => n + 1);
                }}
              >
                {ar ? "إعادة المحاولة" : "Try again"}
              </button>
              <button type="button" onClick={() => controls.change(false)}>
                {ar ? "العودة إلى 2D" : "Return to 2D"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
