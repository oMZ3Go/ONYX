import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Editor } from "../editor/use-editor";
import type { EditorState } from "../editor/controller";
import type { WorkspaceState } from "../types";
import type { Camera } from "../camera";
import type { ModelView } from "../three/view-menu";
import { lessonAccess } from "./guide-access";
import { dragPanel, positionCard, findTarget, type Placement } from "./anchor";
import { spotlight } from "./spotlight";
import { accomplished, demonstrate, Practice } from "./practice";
import { course, chapters, lessons } from "./lessons";
import { soundOn, changeSound, stepSound, unlockRabbitAudio } from "./sound";
import "./tour.css";

export interface GuideProps {
  invite: boolean;
  at: number;
  previous: boolean;
  generation: number;
  editor: Editor;
  practice?: Practice;
  before: EditorState;
  compact: boolean;
  go: (at: number | null, replay?: boolean, restored?: Practice) => void;
  model: ModelView;
  resizePanel: () => void;
  openLibrary: () => void;
  artwork?: string;
  workspace: WorkspaceState;
  layout: object;
  moveCamera: () => void;
  fileAction: (a: "save" | "open" | "import" | "export" | "recovery") => void;
  camera: Camera;
  fileEvent: number;
  reviewing: boolean;
}
type Props = GuideProps & {
  ar: boolean;
  paused: boolean;
  quiet: boolean;
  pause: (paused: boolean) => void;
  gesture: (complete?: boolean) => void;
};
const general = new Set(["intro", "guides", "raster"]);
const progressKey = "onyx-studio-tour-v2";
function resumePoint() {
  try {
    const id = localStorage.getItem(progressKey);
    return id && course[Number(id)] ? Number(id) : 0;
  } catch {
    return 0;
  }
}
function signals() {
  const stage = document.querySelector<HTMLElement>(".ds-viewport");
  const three = document.querySelector<HTMLElement>(".ds-canvas .ds-model canvas");
  const camera = JSON.parse(three?.dataset.camera ?? "[0,0,0,0.045,1]") as number[];
  const rect = document.querySelector(".ds-canvas")?.getBoundingClientRect();
  return {
    library: document.querySelector("#ds-desktop-library")?.getAttribute("aria-expanded"),
    smart: document.querySelector<HTMLElement>(".ds-canvas")?.dataset.smart,
    dock: document.querySelector(".ds-panel-host")?.getBoundingClientRect().width,
    zoom: Number(stage?.dataset.zoom),
    panX: Number(stage?.dataset.panX),
    panY: Number(stage?.dataset.panY),
    width: rect?.width,
    camera,
  };
}
function label(button: string, ar: boolean) {
  const names: Record<string, string[]> = {
    next: ["التالي", "Next"],
    skip: ["تخطّي", "Skip"],
    back: ["السابق", "Back"],
    close: ["إنهاء الجولة", "Exit tour"],
    sound: ["صوت الخطوات", "Step sounds"],
    min: ["تصغير الشرح", "Minimize hint"],
    pause: ["إيقاف حركة أونيكس", "Pause ONYX motion"],
    resume: ["استئناف حركة أونيكس", "Resume ONYX motion"],
    index: ["فهرس الدروس", "Lessons"],
    retry: ["إعادة الدرس", "Repeat lesson"],
  };
  return names[button]![ar ? 0 : 1];
}
const symbols = {
  index: "M8 6h12M8 12h12M8 18h12M3 6h.5M3 12h.5M3 18h.5",
  sound: "M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6M19 6q6 6 0 12",
  mute: "M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5",
  resume: "M7 4.5v15L19 12Z",
  pause: "M8 5v14M16 5v14",
  min: "M5 12h14",
  expand: "M5 12h14M12 5v14",
  close: "M6 6l12 12M6 18 18 6",
  back: "M20 12H4m7-7-7 7 7 7",
  replay: "M4 10a8 8 0 1 1 2 8M4 4v6h6",
};
function Glyph({ name }: { name: keyof typeof symbols }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      stroke="currentColor"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.85"
      aria-hidden="true"
    >
      <path d={symbols[name]} />
    </svg>
  );
}
export function GuidedTour(props: Props) {
  const {
    at,
    editor,
    before,
    practice,
    ar,
    compact,
    go,
    generation,
    invite,
    previous,
    reviewing,
    paused,
    quiet,
    pause,
    model,
  } = props;
  const { index, exercise, lesson, order } = course[at]!,
    { task } = exercise;
  const [menu, showMenu] = useState(false),
    [chapter, chooseChapter] = useState(lesson.chapter);
  const positionMemory = useRef<Placement["current"]>(null);
  const [small, minimize] = useState(false);
  const [sound, setSound] = useState(soundOn),
    [resume] = useState(resumePoint);
  const [completed, complete] = useState(-1),
    [issue, setIssue] = useState(-1),
    [missing, miss] = useState(-1);
  const passed = completed === generation,
    failed = issue === generation || practice?.result === "error";
  const card = useRef<HTMLElement>(null);
  const startGeneration = useRef(-1);
  const original = useRef<ReturnType<typeof signals> | null>(null),
    last = useRef(-1);
  const lang = ar ? 0 : 1,
    L = (name: string) => label(name, ar);
  const lastStep = at === course.length - 1,
    final = order === lesson.steps.length - 1;
  const info = general.has(task);
  const repeat = final && (passed || info);
  const milestone = final && passed;
  const chapterEnd = course[at + 1]?.lesson.chapter !== lesson.chapter;
  const chapterStart = course.findIndex((row) => row.lesson.chapter === lesson.chapter);
  const chapterLength = course.filter((row) => row.lesson.chapter === lesson.chapter).length;
  const lit = useRef(-1),
    celebrated = useRef(-1);
  const pending = useRef(0);
  const [attempt, observe] = useState(0);
  function navigate(n: number | null, reset = false) {
    pending.current++;
    unlockRabbitAudio();
    showMenu(false);
    minimize(false);
    go(n, reset);
  }
  async function resumeLesson(position = resume) {
    if (!practice) return;
    const token = ++pending.current;
    const item = course[position]!;
    const start = position - item.order;
    // Reconstruct from public samples only. Review needs a fresh explicit
    // size choice, and camera lessons need a fresh calibrated starting frame.
    if (!item.order || ["review", "workspace", "layout"].includes(item.lesson.id))
      return navigate(start, true);
    const { productId, variantId } = editor.state.project.garment;
    const copy = new Practice(practice.catalog, productId, variantId);
    try {
      await copy.replay(position, props.artwork);
      if (token !== pending.current || practice.job.signal.aborted) {
        copy.dispose();
        return;
      }
      showMenu(false);
      minimize(false);
      go(position, true, copy);
    } catch {
      copy.dispose();
      if (token === pending.current && !practice.job.signal.aborted) navigate(start, true);
    }
  }
  const validate = useEffectEvent(() => {
    if (
      !practice ||
      invite ||
      menu ||
      passed ||
      info ||
      !original.current ||
      editor.controller.getGesture() ||
      practice.job.signal.aborted
    )
      return;
    const start = original.current,
      now = signals(),
      state = editor.controller.getSnapshot();
    const three = model.active,
      showing = !!document.querySelector(".ds-canvas .ds-model[data-state=ready]");
    const done = () => {
      switch (task) {
        case "panel":
          return compact ? !!props.workspace.panel : now.library !== start.library;
        case "layout":
          return compact
            ? !props.workspace.panel
            : now.width !== start.width || now.dock !== start.dock;
        case "pan":
          return Math.hypot(now.panX - start.panX, now.panY - start.panY) > 4;
        case "zoom":
          return now.zoom > start.zoom + 1;
        case "fit":
          return three
            ? Math.abs(Math.sin(now.camera[2]! / 2)) < 0.01 &&
                Math.abs(now.camera[0]!) < 1 &&
                model.scale === 100
            : now.zoom === 100 && Math.abs(now.panX) + Math.abs(now.panY) < 1;
        case "edit":
          return !!document.querySelector(".ds-transform-controls");
        case "3d":
          return three && showing;
        case "2d":
          return !three;
        case "orbit":
          return (
            Math.abs(now.camera[2]! - start.camera[2]!) > 0.02 ||
            Math.abs(now.camera[3]! - start.camera[3]!) > 0.02
          );
        case "travel":
          return (
            Math.hypot(now.camera[0]! - start.camera[0]!, now.camera[1]! - start.camera[1]!) > 3
          );
        case "snap":
          return start.smart !== now.smart;
        case "pose":
          return model.pose === "hanger" || model.pose === "spread" || model.pose === "held";
        case "wave":
        case "walk":
          return model.pose === task;
        case "pause":
          return !model.playing;
        case "resume":
          return model.playing;
        case "stop":
          return !["walk", "wave"].includes(model.pose);
        case "physics":
          return model.physics;
        case "review":
          return reviewing;
        default:
          return accomplished(task, before, state, practice);
      }
    };
    if (done()) {
      complete(generation);
      // A checkbox normally keeps a popover open. In a lesson it would
      // otherwise cover the next target in the browser's top layer.
      document
        .querySelectorAll<HTMLElement>(".ds-page .ds-mobile-menu:popover-open")
        .forEach((el) => el.hidePopover());
    }
  });
  const motion = useEffectEvent(() => {
    if (milestone) return;
    if (!paused && !quiet) props.gesture();
    if (sound && last.current >= 0) stepSound();
    last.current = generation;
  });
  useEffect(() => {
    if (invite || menu) return;
    try {
      if (at > 0) localStorage.setItem(progressKey, String(at));
    } catch {
      /* Optional resume */
    }
    const id = setTimeout(() => {
      if (last.current !== generation) motion();
    }, 215);
    return () => clearTimeout(id);
  }, [generation, at, invite, menu]);
  const celebrate = useEffectEvent(() => {
    if (celebrated.current === generation) return;
    celebrated.current = generation;
    if (!paused && !quiet) props.gesture(true);
    if (sound) stepSound(true);
  });
  const advance = useEffectEvent(() => {
    const host = card.current?.parentElement;
    if (
      !host ||
      document.hidden ||
      host.dataset.dragging ||
      performance.now() - Number(host.dataset.released ?? -2000) < 850 ||
      document.querySelector("dialog:modal,:popover-open:not([role=tooltip])") ||
      editor.controller.getGesture()
    )
      return false;
    navigate(at + 1);
    return true;
  });
  useEffect(() => {
    if (invite || menu || small || failed) return;
    if (milestone) celebrate();
    if (lastStep || (!passed && !(info && final))) return;
    // Give the two reading-only summaries time to be read. An explicit
    // Next is still available and cancels this timer on navigation.
    const wait = info ? 7000 : final ? (chapterEnd ? 2060 : 1550) : 1050;
    let timer = setTimeout(tryAdvance, wait);
    function tryAdvance() {
      if (!advance()) timer = setTimeout(tryAdvance, 250);
    }
    return () => clearTimeout(timer);
  }, [
    generation,
    info,
    final,
    passed,
    milestone,
    chapterEnd,
    lastStep,
    menu,
    small,
    failed,
    invite,
  ]);
  const escape = useEffectEvent(() => {
    pending.current++;
    if (menu) showMenu(false);
    else go(null);
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector("dialog:modal,:popover-open:not([role=tooltip])")
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        escape();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const read = useEffectEvent(() => validate());
  useLayoutEffect(() => {
    const el = card.current!,
      host = el.parentElement!;
    const page = host.closest(".ds-page")!;
    if (!invite && startGeneration.current !== generation) {
      original.current = signals();
      startGeneration.current = generation;
    }
    const controller = new AbortController();
    if (positionMemory.current?.step !== String(at)) positionMemory.current = null;
    dragPanel(el, positionMemory, controller.signal);
    if (!invite) lessonAccess(page, task, exercise.target, controller.signal);
    let anchor: HTMLElement | undefined;
    const clear = () => {
      if (anchor) delete anchor.dataset.tourTarget;
      anchor = undefined;
    };
    delete el.dataset.target;
    let frame = 0,
      previousNode: HTMLElement | undefined,
      stable = "",
      placed = false;
    const until = performance.now() + 510;
    let reveal = true;
    const resize = new ResizeObserver(() => {
      reveal = true;
      schedule();
    });
    const shift = () => {
      reveal = true;
      schedule();
    };
    const anchors =
      task === "intro" && page.querySelector(".ds-canvas[data-model=true]")
        ? ".ds-model canvas"
        : exercise.target;
    function position() {
      frame = 0;
      const target =
        invite || menu ? undefined : findTarget(anchors, (reveal || !placed) && !!exercise.panel);
      reveal = false;
      if (target !== previousNode) {
        if (previousNode) resize.unobserve(previousNode);
        if (target) resize.observe(target);
        previousNode = target;
      }
      const b = target?.getBoundingClientRect(),
        coords = b ? [b.x, b.y, b.width, b.height].map(Math.round).join(",") : "";
      const waiting =
        !invite && !menu && (!target || coords !== stable) && performance.now() < until;
      stable = coords;
      if (!placed && waiting) {
        frame = requestAnimationFrame(position);
        return;
      }
      positionCard(el, target, positionMemory, menu, invite);
      if (target && !invite && !small && !menu && lit.current !== generation) {
        lit.current = generation;
        spotlight(host, target, controller.signal);
      }
      if (target !== anchor) {
        clear();
        if (
          target &&
          !target.matches(".ds-stage,.ds-garment-image,.ds-model canvas,.ds-viewport")
        ) {
          anchor = target;
          anchor.dataset.tourTarget = task;
        }
      }
      el.dataset.target =
        target?.id ||
        target?.dataset.exercise ||
        target?.classList[0] ||
        target?.tagName ||
        "alternative";
      if (!invite && !menu)
        miss(
          target || document.querySelector("dialog:modal,.ds-mobile-menu:popover-open")
            ? -1
            : generation,
        );
      if (!placed) {
        placed = true;
        if (
          !invite &&
          !document.querySelector("dialog:modal") &&
          !(document.activeElement instanceof HTMLInputElement)
        )
          el.focus({ preventScroll: true });
      }
      read();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(position);
    }
    resize.observe(el);
    resize.observe(page);
    const layout = page.querySelector(".ds-layout");
    if (layout) resize.observe(layout);
    const changes = new MutationObserver(schedule);
    for (const node of page.children)
      if (node !== host && !node.contains(host))
        changes.observe(node, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: [
            "hidden",
            "inert",
            "aria-expanded",
            "data-state",
            "data-camera",
            "data-model",
            "data-pan-x",
            "data-pan-y",
            "data-zoom",
            "data-smart",
            "data-motion",
            "data-physics",
          ],
        });
    for (const name of [
      "resize",
      "scroll",
      "transitionstart",
      "transitionend",
      "animationend",
      "pointerup",
      "pointercancel",
      "orientationchange",
      "focusin",
      "change",
    ])
      window.addEventListener(name, schedule, { capture: true, signal: controller.signal });
    const reposition = () => {
      reveal = true;
      schedule();
    };
    window.visualViewport?.addEventListener("resize", reposition, { signal: controller.signal });
    window.visualViewport?.addEventListener("scroll", reposition, { signal: controller.signal });
    schedule();
    const settle = setTimeout(shift, 660);
    return () => {
      clearTimeout(settle);
      clear();
      controller.abort();
      changes.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [at, exercise, ar, generation, invite, menu, small, compact, task, positionMemory]);
  useEffect(() => {
    validate();
  }, [
    attempt,
    editor.state,
    props.workspace,
    props.layout,
    props.camera,
    props.fileEvent,
    reviewing,
    model.active,
    model.pose,
    model.playing,
    model.physics,
    model.scale,
  ]);
  useLayoutEffect(() => {
    const el = card.current!.parentElement!;
    return () => {
      el.style.removeProperty("top");
      el.style.removeProperty("left");
      delete el.dataset.placed;
      delete el.dataset.side;
      delete el.dataset.facing;
      delete el.dataset.released;
    };
  }, []);
  async function show() {
    if (!practice) return;
    const token = ++pending.current;
    setIssue(-1);
    const target = findTarget(exercise.target, true);
    try {
      switch (task) {
        case "another": {
          if (!target) throw Error("Unavailable");
          target.click();
          requestAnimationFrame(() => {
            if (token === pending.current && !practice.job.signal.aborted)
              document.querySelector<HTMLButtonElement>(".ds-add-choices button:enabled")?.click();
          });
          break;
        }
        case "fit":
          if (model.active) model.camera.action?.("fit");
          else target?.click();
          break;
        case "layout":
          if (!compact) {
            props.resizePanel();
            break;
          }
          target?.click();
          break;
        case "panel":
          if (compact) {
            props.openLibrary();
            break;
          }
          target?.click();
          break;
        case "edit":
        case "deselect":
        case "review":
        case "size":
        case "quantity":
        case "orderPreview": {
          if (task === "deselect") practice.controller.select("front", []);
          else if (target) target.click();
          else throw Error("Unavailable");
          break;
        }
        case "snap": {
          target?.click();
          if (compact)
            requestAnimationFrame(() =>
              findTarget("#ds-tools-menu-menu [data-item=smart]")?.click(),
            );
          break;
        }
        case "3d":
        case "2d":
          model.change(task === "3d");
          break;
        case "orbit":
          model.camera.action?.("back");
          break;
        case "travel":
        case "pan":
        case "zoom": {
          const el = findTarget(task === "travel" ? ".ds-model canvas" : ".ds-viewport");
          if (!el) throw Error("Unavailable");
          const b = el.getBoundingClientRect();
          if (task === "zoom")
            el.dispatchEvent(
              new WheelEvent("wheel", {
                bubbles: true,
                cancelable: true,
                clientX: b.x + b.width / 2,
                clientY: b.y + b.height / 2,
                deltaY: -168,
              }),
            );
          else if (task === "travel") model.camera.action?.("pan");
          else props.moveCamera();
          break;
        }
        case "pose":
          model.setPose("hanger");
          model.play(false);
          break;
        case "walk":
        case "wave":
          model.setPose(task);
          model.play(!quiet);
          break;
        case "pause":
        case "resume":
          model.play(task === "resume");
          break;
        case "stop":
          model.play(false);
          model.setPose("relaxed");
          break;
        case "physics":
          model.setPhysics(true);
          break;
        case "save":
        case "open":
        case "import":
        case "export":
        case "recovery":
          props.fileAction(task);
          break;
        default:
          await demonstrate(task, practice, props.artwork);
      }
      if (token === pending.current && !practice.job.signal.aborted) observe((n) => n + 1);
    } catch {
      if (token === pending.current && !practice.job.signal.aborted) setIssue(generation);
    }
  }
  const stepText = (compact && exercise.touch ? exercise.touch : exercise.words)[lang];
  function skip() {
    if (
      !passed &&
      !final &&
      [
        "image",
        "shape",
        "sticker",
        "artwork",
        "text",
        "duplicate",
        "angle",
        "opacity",
        "undo",
        "3d",
        "walk",
        "save",
      ].includes(task)
    ) {
      void resumeLesson(at + 1);
      return;
    }
    navigate(lastStep ? null : at + 1);
  }
  const action = () => {
    unlockRabbitAudio();
    if (invite) return navigate(0);
    if (passed || info) return navigate(lastStep ? null : at + 1);
    if (practice && missing === generation && exercise.panel) {
      const ids = before.selection[before.activeSide];
      if (ids.length) practice.controller.select(before.activeSide, ids.slice());
      navigate(at);
      return;
    }
    void show();
  };
  const openMenu = () => {
    pending.current++;
    chooseChapter(lesson.chapter);
    showMenu((v) => !v);
    minimize(false);
  };
  const feedback: Partial<Record<typeof task, readonly [string, string]>> = {
    opacity: ["أصبحت العتامة ٦٠٪.", "Opacity is now 60%."],
    angle: ["استدارت الرسمة 15°.", "The print turned 15°."],
    undo:
      lesson.id === "library"
        ? ["عادت الزاوية الأصلية.", "Original angle restored."]
        : ["عادت العتامة السابقة.", "Previous opacity restored."],
    redo:
      lesson.id === "library"
        ? ["عادت الرسمة لميلها.", "The tilt is back."]
        : ["عاد التعديل على الصورة.", "Your opacity edit is back."],
    select: ["ظهر إطار التحديد حول الرسمة.", "The frame shows which print is selected."],
    lock: ["الطبقة المقفلة محمية من التحريك.", "The locked layer stays in place."],
    save: ["تم الحفظ في ذاكرة التدريب.", "Saved to the practice shelf."],
    export: ["ملف التدريب جاهز للاستيراد.", "Your practice file is ready to import."],
    another: ["ظهر المقاسان في ملخّصك.", "Both sizes are in your summary."],
    physics: ["حرّك الهودي ولاحظ تأخّر القماش.", "Pan to see the fabric follow."],
  };
  const done = feedback[task]?.[lang] ?? (ar ? "أحسنت!" : "Nice work!");
  const retryStep = missing === generation && !info && !passed && !invite;
  const prompt = retryStep
    ? ar
      ? "الأداة غير ظاهرة. جرّب «ورّيني» أو افتح الدرس من جديد."
      : "Tool out of view. Try Show me or reopen the lesson."
    : stepText;
  return (
    <>
      <aside
        className="ds-tour"
        ref={card}
        tabIndex={-1}
        data-invite={invite}
        data-step={at}
        data-task={task}
        data-small={small}
        data-menu={menu}
        data-done={passed}
        data-complete={milestone}
        data-chapter={lesson.chapter}
        data-previous={previous !== ar}
        aria-label={ar ? "جولة أونيكس" : "ONYX tour"}
      >
        <svg className="ds-tour-shell" aria-hidden="true">
          <path data-silhouette="" />
        </svg>
        <header>
          {small && <span className="ds-tour-grip" aria-hidden="true" />}
          {!invite && (
            <span
              className="ds-tour-progress"
              role="progressbar"
              aria-label={chapters[lesson.chapter]![lang]}
              aria-valuemin={1}
              aria-valuemax={chapterLength}
              aria-valuenow={at - chapterStart + 1}
              style={
                {
                  "--progress": (100 * (at - chapterStart + 1)) / chapterLength + "%",
                } as CSSProperties
              }
            />
          )}

          {!invite && (
            <button
              type="button"
              className="ds-course-index"
              onClick={openMenu}
              aria-label={L("index")}
              aria-expanded={menu}
            >
              <Glyph name="index" />
              <span>
                <span className="ds-index-name">{ar ? "تدريب" : "Practice"} </span>
                <bdi>{lesson.chapter + 1}/3</bdi>
              </span>
            </button>
          )}
          <button
            type="button"
            aria-label={L("sound")}
            aria-pressed={sound}
            onClick={() => {
              changeSound(!sound);
              setSound(!sound);
            }}
          >
            <Glyph name={sound ? "sound" : "mute"} />
          </button>
          <button
            type="button"
            aria-label={L(paused ? "resume" : "pause")}
            aria-pressed={paused || quiet}
            disabled={quiet}
            onClick={() => pause(!paused)}
          >
            <Glyph name={paused || quiet ? "resume" : "pause"} />
          </button>
          {!invite && !menu && (
            <button
              type="button"
              aria-label={small ? (ar ? "توسيع الشرح" : "Expand hint") : L("min")}
              aria-expanded={!small}
              onClick={() => {
                if (!small && !positionMemory.current) {
                  const { x, y } = card.current!.getBoundingClientRect();
                  positionMemory.current = { x, y, step: String(at) };
                }
                minimize(!small);
              }}
            >
              <Glyph name={small ? "expand" : "min"} />
            </button>
          )}
          <button type="button" onClick={() => navigate(null)} aria-label={L("close")}>
            <Glyph name="close" />
          </button>
        </header>
        {menu ? (
          <div className="ds-tour-menu">
            <div role="group" aria-label={ar ? "الفصول" : "Chapters"}>
              {chapters.map((pair, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={i === chapter}
                  onClick={() => chooseChapter(i)}
                >
                  {pair[lang]}
                </button>
              ))}
            </div>
            <div className="ds-tour-list">
              {resume > 0 && (
                <button type="button" onClick={() => void resumeLesson()} data-action="resume">
                  {ar ? "استئناف" : "Resume"} · {course[resume]!.lesson.title[lang]}
                </button>
              )}
              {lessons.map(
                (row, i) =>
                  row.chapter === chapter && (
                    <button
                      type="button"
                      data-lesson={row.id}
                      key={row.id}
                      aria-current={index === i ? "step" : undefined}
                      onClick={() =>
                        navigate(
                          course.findIndex((e) => e.index === i),
                          true,
                        )
                      }
                    >
                      {row.title[lang]} <span>{row.steps.length}</span>
                    </button>
                  ),
              )}
            </div>
          </div>
        ) : (
          !small && (
            <>
              <div className="ds-tour-copy" aria-live="polite" key={generation}>
                {!invite && (
                  <strong>
                    {lesson.title[lang]}{" "}
                    <small dir="ltr">
                      {order + 1} / {lesson.steps.length}
                    </small>
                  </strong>
                )}
                <p>
                  {milestone && (
                    <span className="ds-tour-check" aria-hidden="true">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m3 8 3 3 7-7" />
                      </svg>
                    </span>
                  )}
                  {practice?.result === "preparing"
                    ? ar
                      ? "جارٍ التجهيز…"
                      : "Preparing…"
                    : invite
                      ? ar
                        ? "أهلاً! أنا أونيكس. بتحب آخدك بجولة سريعة ونجرب التصميم سوا؟"
                        : "Hi, I'm ONYX. Want to try designing a hoodie with me?"
                      : failed
                        ? ar
                          ? "جرّب من جديد أو تخطَّ الخطوة."
                          : "Try again or skip this step."
                        : passed
                          ? task === "orderPreview"
                            ? (ar ? "معاينة فقط · " : "Preview only · ") +
                              [
                                editor.state.project.garment.sizeId +
                                  " × " +
                                  (editor.state.project.review?.quantity ?? 1),
                                ...(editor.state.project.review?.otherSizes ?? []).map(
                                  (line) => line.sizeId + " × " + line.quantity,
                                ),
                              ].join("  ·  ")
                            : milestone
                              ? chapterEnd
                                ? (ar ? "أكملت فصل " : "Completed · ") +
                                  chapters[lesson.chapter]![lang]
                                : ar
                                  ? "أحسنت، اكتمل الدرس!"
                                  : "Nicely done. Lesson complete!"
                              : done
                          : prompt}
                </p>
              </div>
              <footer>
                {invite ? (
                  <button type="button" onClick={() => navigate(null)}>
                    {ar ? "لاحقاً" : "Maybe later"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-action="back"
                      aria-label={L("back")}
                      disabled={!at}
                      onClick={() => navigate(at - 1)}
                    >
                      <Glyph name="back" />
                    </button>
                    {repeat ? (
                      <button
                        type="button"
                        onClick={() => navigate(at - order, true)}
                        aria-label={L("retry")}
                      >
                        <Glyph name="replay" />
                      </button>
                    ) : (
                      <button type="button" data-action="skip" onClick={skip}>
                        {L("skip")}
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  data-action="next"
                  disabled={practice?.result === "preparing"}
                  aria-busy={practice?.result === "preparing"}
                  onClick={action}
                >
                  {invite
                    ? ar
                      ? "ابدأ الجولة"
                      : "Start tour"
                    : passed || info
                      ? lastStep
                        ? ar
                          ? "تم"
                          : "Done"
                        : L("next")
                      : task === "image"
                        ? ar
                          ? "صورة جاهزة"
                          : "Try sample"
                        : failed
                          ? ar
                            ? "أعِد"
                            : "Retry"
                          : ar
                            ? "ورّيني"
                            : "Show me"}
                </button>
              </footer>
              {missing === generation && !invite && !passed && !info && (
                <span role="status" className="ds-accessible-help">
                  {ar
                    ? "استخدم ورّيني أو تخطّي إذا لم تظهر الأداة."
                    : "Choose Show me or Skip if the tool is unavailable."}
                </span>
              )}
            </>
          )
        )}
      </aside>
    </>
  );
}
