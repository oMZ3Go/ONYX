import type { WorkspaceTheme } from "../types";
import { unsafeAmount, noPrice } from "./price-policy";
import { reviewGuides } from "./site-help";
import { textSettings, outlineOnly } from "../editor/text-model";
import { cleanBrief, editorBrief } from "./brief";
import { observeKeyboard } from "./keyboard";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { rabbitFeedback } from "./sound";
import type { EditorController } from "../editor/controller";
import { StudioIcon } from "../components/studio-icon";
import { garmentPartCopy } from "../components/garment-part-copy";
import type { Edit, Frame } from "./bridge";
import { destinations, safeText, type Language, type Destination } from "./dialog";
import { guideTo } from "./guide";
import { executePlan, fromSelection, resolve, type Plan } from "./layers";
import { explanatory } from "./contract";
import { yes, no, how, negate } from "./intent";
import { planTurn, type Conversation, type Turn } from "./planner";
import { loadPreferences, savePreferences, preferenceKey } from "./preferences";
import { isAbusive, deadline, normal } from "./policy";
type Confirmation = { frame: Frame; plan: Plan; expires: number };
import { MessageLog, BreakBar } from "./message-log";
import {
  persist,
  restore,
  breakState,
  persistBreak,
  rememberTool,
  type Line,
  type Permission,
} from "./memory";
import { counts, syncBreak, requestHelp, reportBreak } from "./routing";
import { studioBridge } from "./host";
import { Avatar, type Motion } from "./avatar";
import "./chat.css";
import { GuidedTour, type GuideProps } from "./tour";

type Props = {
  startTour: () => void;
  guideProps?: GuideProps;
  switchLanguage: () => void;
  setTheme: (theme: WorkspaceTheme) => void;
  locale: Language;
  activeTool?: Destination | "element";
  controller: EditorController;
  open: boolean;
  setOpen: (v: boolean) => void;
  busy: boolean;
  bar: boolean;
  hidden: boolean;
  quality: string;
  navigate: (id: Destination) => void;
  save: () => void;
};
const imageTools = new Set<Destination>([
  "mask",
  "crop",
  "placement",
  "pixels",
  "background",
  "replace",
  "halftone",
]);

function usedImage(controller: EditorController) {
  const { activeSide, selection, project } = controller.getSnapshot(),
    ids = selection[activeSide];
  const item = ids.length === 1 ? project.sides[activeSide].objectsById[ids[0]!] : undefined;
  return !!(item?.visible && !item.locked && (item.kind === "artwork" || item.kind === "image"));
}
function createHost(controller: EditorController) {
  let working = false;
  let active: AbortSignal | undefined;
  const bridge = studioBridge(
    controller,
    () => !!active?.aborted || working || !!document.querySelector("dialog:modal"),
  );
  return {
    bridge,
    setSignal(signal: AbortSignal) {
      active = signal;
    },
    setWorking(v: boolean) {
      working = v;
    },
  };
}
export function RabbitChat({
  activeTool,
  startTour,
  guideProps,
  locale,
  switchLanguage,
  setTheme,
  controller,
  open,
  setOpen,
  busy,
  bar,
  hidden,
  quality,
  navigate,
  save,
}: Props) {
  const ar = locale === "ar",
    t = useCallback((arabic: string, english: string) => (ar ? arabic : english), [ar]);
  const [initial] = useState(restore);
  const [draft, setDraft] = useState(""),
    [lines, setLines] = useState(initial.lines);
  const context = useRef(initial.context);
  const number = useRef(Math.ceil((lines.at(-1)?.id ?? 0) / 2));
  const [permission, setPermission] = useState<Permission>(initial.permission);
  const [consent, setConsent] = useState("");
  const [confirming, confirm] = useState<"conversation" | "memory" | "all">();
  const cancelClear = useRef<HTMLButtonElement>(null);
  const [deletion, setDeletion] = useState<Confirmation>();
  const [available, setAvailable] = useState<boolean>();
  const pending = useRef<{ text: string; id: number; frame: Frame; turn: Turn } | null>(null);
  const confirmation = useRef<Confirmation | null>(null);
  const [stored] = useState(loadPreferences);
  const preferences = useRef(stored);
  const dialogue = useRef<Conversation>({});
  const [, refreshProject] = useState(0);
  useLayoutEffect(() => {
    if (!open || hidden) return;
    let project = controller.getSnapshot().project;
    return controller.subscribe(() => {
      const latest = controller.getSnapshot().project;
      if (project !== latest) {
        project = latest;
        refreshProject((n) => n + 1);
      }
    });
  }, [controller, open, hidden]);
  const [front, returnFront] = useState(0);
  useEffect(() => {
    persist(lines, context.current, permission);
  }, [lines, permission]);
  const [paused, pause] = useState(() => {
      try {
        return localStorage.getItem("onyx-rabbit-paused") === "1";
      } catch {
        return false;
      }
    }),
    [hood, raise] = useState(initial.context.hood ?? false);
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem("onyx-rabbit-paused", paused ? "1" : "0");
    } catch {
      /* session only */
    }
  }, [paused]);
  const [motion, setMotion] = useState<Motion>({ name: "open", id: 0 });
  const [thinking, setThinking] = useState(false);

  const [cool, setCool] = useState(() => {
    const v = breakState();
    return v.until > Date.now() ? v : undefined;
  });
  const operation = useRef<AbortController | null>(null);
  const clearBreak = useCallback(() => setCool(undefined), []);
  useEffect(() => {
    if (!cool) return;
    const timer = setTimeout(clearBreak, Math.max(0, cool.until - Date.now()));
    return () => clearTimeout(timer);
  }, [cool, clearBreak]);
  useEffect(() => {
    const job = new AbortController();
    void fetch("/api/rabbit", { cache: "no-store", signal: job.signal })
      .then((r) => r.json())
      .then((answer) => {
        if (!job.signal.aborted) {
          setAvailable(answer.available === true);
          const restriction = syncBreak(answer);
          if (restriction) setCool(restriction);
        }
      })
      .catch(() => {});
    const external = (e: StorageEvent) => {
      if (e.key === preferenceKey || e.key === null) {
        preferences.current = loadPreferences();
        dialogue.current = {};
        pending.current = null;
        setConsent("");
        setOffer(undefined);
        operation.current?.abort();
      }
      if (e.key !== "onyx-rabbit-expiry-v2") return;
      const v = breakState();
      if (v.until > Date.now()) {
        operation.current?.abort();
        setCool(v);
        setDeletion(undefined);
      }
    };
    window.addEventListener("storage", external);
    return () => {
      job.abort();
      window.removeEventListener("storage", external);
    };
  }, []);
  const [status, setStatus] = useState("");
  const [offer, setOffer] = useState<Edit>(),
    [guide, setGuide] = useState<Destination>();
  const [awaitImage, waitForImage] = useState<Destination>();
  const [present, setPresent] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    panel = useRef<HTMLDivElement>(null);

  const host = useMemo(() => createHost(controller), [controller]);
  useLayoutEffect(() => host.setWorking(busy), [busy, host]);
  const { bridge } = host;
  const presenting = !!guide && !open && bar && guide === "upload" && !hidden && !cool;
  const show = open && !hidden;
  const live = show || presenting;
  const teaching = !!guideProps;
  const audible = useRef(false);
  useLayoutEffect(() => {
    if (audible.current === live) return;
    audible.current = live;
    if (!cool && !guideProps) rabbitFeedback(live);
  }, [live, cool, guideProps]);
  const append = useCallback((line: Line) => {
    setLines((old) => (old.some((l) => l.id === line.id) ? old : [...old.slice(-47), line]));
  }, []);
  const play = (name: Motion["name"]) => setMotion((v) => ({ name, id: v.id + 1 }));
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(".ds-rabbit,.ds-rabbit-return")
        ?.focus({ preventScroll: true }),
    );
  };
  useEffect(() => {
    if (show || !operation.current) return;
    operation.current.abort();
    operation.current = null;
    setThinking(false);
  }, [show]);
  function abort() {
    operation.current?.abort();
    operation.current = null;
    setThinking(false);
    play("listening");
  }
  function reset(scope: "memory" | "conversation" | "all") {
    abort();
    bridge.cancel();
    setOffer(undefined);
    setGuide(undefined);
    waitForImage(undefined);
    setDeletion(undefined);
    setStatus("");

    setConsent("");
    pending.current = null;
    confirmation.current = null;
    dialogue.current = {};
    confirm(undefined);
    if (scope !== "memory") {
      setLines([]);
      setDraft("");
    }
    if (scope !== "conversation") {
      context.current = { recent: [], hood: context.current.hood };
      preferences.current = {};
      if (!savePreferences({}))
        setStatus(
          t(
            "مسحت ذاكرة الجلسة بس، تعذّر مسح تفضيلات المتصفح.",
            "Session cleared. I couldn’t clear browser preferences.",
          ),
        );
    }
    persist(scope === "memory" ? lines : [], context.current, permission);
    input.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!deletion) return;
    const dismiss = () => {
      if (confirmation.current !== deletion) return;
      dialogue.current.expiredDelete = true;
      confirmation.current = null;
      setDeletion(undefined);
    };
    const timer = setTimeout(dismiss, Math.max(0, deletion.expires - Date.now()));
    const unsubscribe = controller.subscribe(() => {
      if (bridge.capture().token !== deletion.frame.token) dismiss();
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [bridge, controller, deletion]);
  useEffect(
    () => () => {
      operation.current?.abort();
      operation.current = null;
    },
    [bridge],
  );
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () =>
      setQuiet(media.matches || document.documentElement.dataset.motionPaused === "true");
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-motion-paused"],
    });
    media.addEventListener("change", sync);
    sync();
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (el.dataset.teaching || (!show && !present)) return;
    const viewport = window.visualViewport;
    const keyboard = observeKeyboard(el, locate);
    function locate() {
      const footer = document.querySelector<HTMLElement>(".ds-workflow")?.getBoundingClientRect();
      const tools = document
        .querySelector<HTMLElement>(".ds-mobile-commands")
        ?.getBoundingClientRect();
      const bank = document.getElementById("ds-command-bank")?.getBoundingClientRect();
      const bounds = el!.getBoundingClientRect();
      const inset =
        bank?.width && bank.left < bounds.right && bank.right > bounds.left
          ? Math.min(bank.right - bounds.left, bounds.right - bank.left) + 8
          : 0;
      el!.style.setProperty("--tool-gap", (inset > 0 && inset < 110 ? inset : 0) + "px");
      const edge = footer?.height
        ? tools?.height
          ? Math.min(footer.top, tools.top - 3)
          : footer.top
        : innerHeight - 8;
      const area = keyboard.area(bounds);
      const bottom = innerHeight - Math.min(edge, area.end - 5);
      el!.dataset.keyboard = String(area.keyboard);
      const header = document.querySelector(".ds-header")?.getBoundingClientRect();
      const top = area.keyboard ? Math.max(area.top, header?.bottom ?? 0) : area.top;
      el!.style.setProperty("--chat-bottom", bottom + "px");
      el!.style.setProperty("--chat-height", Math.max(128, innerHeight - bottom - top - 10) + "px");
    }
    const observer = new ResizeObserver(locate);
    const footer = document.querySelector(".ds-workflow");
    if (footer) observer.observe(footer);
    const tools = document.getElementById("ds-command-bank");
    if (tools) observer.observe(tools);
    const mobile = document.querySelector(".ds-mobile-commands");
    if (mobile) observer.observe(mobile);
    // Closing a mobile sheet moves the toolbar without resizing the footer.
    const settled = window.setTimeout(locate, 460);
    const docks = document.querySelector(".ds-docks");
    const dockChange = new MutationObserver(locate);
    if (docks)
      dockChange.observe(docks, {
        attributes: true,
        attributeFilter: ["data-edge", "data-preset"],
      });
    locate();
    window.addEventListener("resize", locate);
    viewport?.addEventListener("resize", locate);
    viewport?.addEventListener("scroll", locate);
    return () => {
      keyboard.disconnect();
      clearTimeout(settled);
      dockChange.disconnect();
      observer.disconnect();
      window.removeEventListener("resize", locate);
      viewport?.removeEventListener("resize", locate);
      viewport?.removeEventListener("scroll", locate);
    };
  }, [show, bar, present, teaching]);
  useEffect(() => {
    if (presenting) return;
    if (!show) {
      const hide = setTimeout(
        () => {
          setPresent(false);
          play("open");
        },
        quiet ? 0 : 220,
      );
      return () => clearTimeout(hide);
    }
    const id = requestAnimationFrame(() => {
      setPresent(true);
      setGuide(undefined);
      waitForImage(undefined);
      if (confirming) cancelClear.current?.focus({ preventScroll: true });
      else if (!matchMedia("(pointer:coarse)").matches)
        input.current?.focus({ preventScroll: true });
    });
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog:modal")) {
        if (confirming || deletion) {
          e.preventDefault();
          e.stopImmediatePropagation();
          confirm(undefined);
          setDeletion(undefined);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        document
          .querySelector<HTMLElement>(".ds-rabbit,.ds-rabbit-return")
          ?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", dismiss, true);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("keydown", dismiss, true);
    };
  }, [show, quiet, setOpen, presenting, confirming, deletion]);
  const suspended =
    hidden &&
    !!guide &&
    !reviewGuides.has(guide) &&
    guide !== "arrange" &&
    guide !== "garmentOutline";
  useEffect(() => {
    if (!guide || suspended || show) return;
    let wasVisible = false;
    const cue = destinations[guide][(context.current.lastLanguage ?? locale) === "ar" ? 0 : 1];
    return guideTo(
      guide,
      cue,
      () => {
        wasVisible = true;
        play("present");
      },
      (ok, dismissed) => {
        setGuide(undefined);
        if (dismissed || !ok) waitForImage(undefined);
        if (!ok && !wasVisible) {
          setStatus(
            t(
              "الأداة مو متاحة هلق. لازم نتأكد من التحديد وننهي أي تعديل مفتوح.",
              "That control isn’t available. Check the selection and finish open edits.",
            ),
          );
          setOpen(true);
        }
      },
    );
  }, [guide, suspended, locale, setOpen, t, show]);
  useEffect(() => {
    let id = controller.getSnapshot().project.id;
    function clearReferences() {
      pending.current = null;
      confirmation.current = null;
      dialogue.current = {};
      context.current = { recent: [], hood: context.current.hood };
      operation.current?.abort();
      operation.current = null;
      setThinking(false);
      confirm(undefined);
      bridge.cancel();
      setOffer(undefined);
      setDeletion(undefined);
      setGuide(undefined);
      setConsent("");

      waitForImage(undefined);
    }
    const unsubscribe = controller.subscribe(() => {
      const latest = controller.getSnapshot().project.id;
      if (id !== latest) {
        id = latest;
        clearReferences();
      }
    });
    return () => {
      unsubscribe();
      clearReferences();
    };
  }, [bridge, controller]);
  const selected = usedImage(controller);
  useEffect(() => {
    if (!awaitImage || !selected || busy || hidden || guide || open) return;
    const timer = setTimeout(() => {
      navigate(awaitImage);
      setGuide(awaitImage);
      waitForImage(undefined);
    }, 180);
    return () => clearTimeout(timer);
  }, [awaitImage, selected, busy, hidden, guide, navigate, open]);
  const activeOffer = bridge.peek()?.kind === "edit" ? offer : undefined;
  // Each submission owns one job. Permission resumes that same turn. Only
  // finish() appends its answer, and a newer request invalidates late work.
  async function send(
    message: string,
    resume = false,
    decline = false,
    confirmed?: Confirmation,
    designHelp = false,
  ): Promise<void> {
    const text = message.trim();
    setStatus("");
    if (!text || text.length > 500 || cool) return;
    if (confirming) {
      if (yes.test(normal(text))) {
        setDraft("");
        reset(confirming);
        return;
      }
      confirm(undefined);
      if (no.test(normal(text))) {
        setDraft("");
        return;
      }
    }
    const q = normal(text);
    if (
      !resume &&
      consent &&
      (no.test(q) ||
        /^(?:نعم|اي|اكيد|موافق|yes|allow|i agree|سماح|local only|محلي فقط|لا شكرا|no thanks)$/.test(
          q,
        ))
    ) {
      const refuse = no.test(q) || /محلي|local|لا شكرا|no thanks/.test(q);
      setDraft("");
      return send(consent, true, refuse);
    }
    const blocked = breakState();
    if (blocked.until > Date.now()) {
      setCool(blocked);
      return;
    }
    const waiting = pending.current;
    if (resume && (!waiting || waiting.text !== text)) return;
    if (operation.current) {
      if (!thinking || resume || confirmed) return;
      abort();
    }
    const accepted = confirmed ?? (deletion && yes.test(q) ? deletion : undefined);
    if (accepted && accepted !== confirmation.current) return;
    confirmation.current = null;
    if (!resume && !designHelp) setDraft("");
    if (resume) setPermission(decline ? "local" : "allow");
    setGuide(undefined);
    waitForImage(undefined);
    setConsent("");
    setDeletion(undefined);
    pending.current = null;

    returnFront((n) => n + 1);
    if (isAbusive(text)) {
      const restriction = deadline(breakState(), Date.now());
      persistBreak(restriction);
      setCool(restriction);
      play("waiting");
      void reportBreak()
        .then((v) => {
          if (v) setCool(v);
        })
        .catch(() => {});
      return;
    }
    const job = new AbortController();
    operation.current = job;
    host.setSignal(job.signal);
    const id = resume ? waiting!.id : ++number.current;
    const liveJob = () => operation.current === job && !job.signal.aborted;
    const frame = accepted?.frame ?? (resume ? waiting!.frame : bridge.capture());
    const previous = dialogue.current;
    let done = false;
    const turn = resume
      ? waiting!.turn
      : planTurn(
          text,
          controller,
          frame,
          context.current,
          preferences.current,
          previous,
          locale,
          activeOffer,
          number.current,
        );
    const { lang } = turn;
    const msg = (a: string, b: string) => (lang === "ar" ? a : b);
    const changed = msg(
      "تغيّر التحديد، أي عنصر بدك نعدّل؟",
      "The selection changed. Which layer should I edit?",
    );
    const unavailable = msg(
      "ما قدرت أطبّق التعديل، تأكّد من نوع الطبقة وحدودها.",
      "I couldn’t apply that edit. Check the layer type and placement.",
    );
    const finish = (body: string, privateLine = false) => {
      if (done || !liveJob()) return;
      done = true;
      if (
        turn.praise &&
        body !== turn.praise &&
        !(turn.decision.kind === "site" && turn.decision.setting === "language")
      )
        body = turn.praise + " " + body;
      append({
        id: id * 2 + 1,
        body: unsafeAmount(body)
          ? noPrice(lang === "ar")
          : turn.dialogue.price && body !== noPrice(lang === "ar")
            ? noPrice(lang === "ar") + " " + body
            : body,
        user: false,
        private:
          privateLine ||
          !!turn.external ||
          !!(
            turn.private &&
            !(turn.preferences?.address && /بالمونث|بالمذكر|feminine|masculine/.test(normal(body)))
          ) ||
          (!!preferences.current.name && body.includes(preferences.current.name)),
      });
      play(turn.praise ? "praise" : "answering");
    };
    if (!resume && !confirmed) {
      const privateMessage =
        !safeText(text) &&
        !turn.preferences?.name &&
        !/^(?:what s my name|what is my name|شو اسمي|انس اسمي|forget my name)$/.test(q);
      append({
        id: id * 2,
        user: true,
        body:
          turn.dialogue.price || unsafeAmount(text)
            ? msg("استفسار خاص", "Private question")
            : privateMessage
              ? msg("رسالة خاصة محجوبة", "Private message hidden")
              : text,
        private: privateMessage || turn.private || !!turn.external || turn.decision.kind !== "say",
      });
    }
    let decision: Turn["decision"] = accepted
      ? { kind: "plan", plan: accepted.plan }
      : turn.decision;
    let reply: string | undefined;
    const remote =
      !designHelp &&
      turn.external &&
      !accepted &&
      !decline &&
      permission !== "local" &&
      available !== false &&
      navigator.onLine !== false;
    try {
      if (remote && !resume && permission === "ask") {
        pending.current = { text, id, turn, frame };
        setConsent(text);
        return;
      }
      if (remote) {
        setThinking(true);
        play("thinking");
        const follow =
          (!!previous.exchange && yes.test(q)) ||
          /^(?:and |what about|instead|why|how about|more|can you (?:clarify|expand)|another|طيب|و|ليش|غير|كمان|شو لو|بديل)|that (?:idea|design)/.test(
            q,
          );
        const snapshot = editorBrief(controller, lang, follow ? activeOffer : undefined);
        const p = preferences.current;
        const brief = cleanBrief({
          ...snapshot,
          creative: turn.creative,
          ...(!turn.creative && {
            activeTool,
            lastEdit: previous.last?.edit.transform ? "transform" : undefined,
          }),
          ...(follow && {
            previousQuestion: previous.exchange?.question,
            previousAnswer: previous.exchange?.answer,
          }),
          ...(turn.creative && { favorite: p.color, style: p.style }),
          address: p.address,
        });
        try {
          const result = await requestHelp(
            text,
            follow && !turn.creative ? context.current.recent.slice(-1) : [],
            brief,
            job.signal,
          );
          if (!liveJob()) return;
          if ("restriction" in result) {
            setCool(result.restriction);
            return;
          }
          if ("decision" in result) {
            const d = result.decision;
            // Conversational output cannot authorize a mutation. Resolve edit
            // proposals against the originating frame and the same typed plans.
            if (
              d.kind === "say" ||
              d.kind === "suggest" ||
              (!turn.creative && d.kind === "guide")
            ) {
              decision = d;
              reply = result.reply;
              turn.dialogue.exchange = {
                question: text.slice(0, 160),
                answer: reply.slice(0, 240),
              };
            } else if (
              !turn.creative &&
              !explanatory(text) &&
              !negate.test(q) &&
              !how.test(q) &&
              !/[?؟]/.test(text)
            ) {
              if (
                d.kind === "selection" &&
                (d.action.op !== "delete" ||
                  /(?:^| )(?:احذف|امسح|شيل|delete|remove)(?: |$)/.test(q)) &&
                /^(?:please |لو سمحت |ممكن |فيك |can you )?(?:make|move|adjust|change|rotate|resize|shift|scale|enlarge|reduce|increase|copy|delete|remove|كبر|صغر|حرك|خلي|عدل|غير|انقل|دور|احذف|انسخ)/.test(
                  q,
                )
              ) {
                if (frame.token !== bridge.capture().token) return finish(changed);
                const resolved = resolve(
                  controller,
                  { q, edit: fromSelection(d.action) },
                  lang,
                  previous.last,
                );
                if ("issue" in resolved) return finish(resolved.issue, true);
                decision = { kind: "plan", plan: resolved.plan };
              } else if (
                d.kind === "command" &&
                !("view" in d.command) &&
                !("history" in d.command)
              ) {
                decision = { kind: "suggest", edit: d.command };
              }
            }
          }
        } catch {
          if (!liveJob()) return;
          // The local interpretation is a safe clarification or preview.
        }
      } else counts.local++;
      if (!liveJob()) return;
      context.current = turn.context;
      dialogue.current = turn.dialogue;
      if (designHelp) {
        const { selection, activeSide, project } = controller.getSnapshot();
        const doc = project.sides[activeSide];
        const selected = doc.objectsById[selection[activeSide][0] ?? ""];
        if (selected?.kind === "text")
          return finish(
            msg(
              "خلّينا نبدأ بالنص المحدّد. بتحب خط عريض ولا كتابة أنعم؟",
              "Let’s start with the selected text. Would you like bold lettering or a lighter touch?",
            ),
          );
        if (selected || doc.layerOrder.length)
          return finish(
            msg(
              "على هالوجه في عناصر جاهزة. بدّك نركّز على ترتيبها أو نختار لون يبرزها؟",
              "You’ve got a design on this side. Shall we work on placement or pick a color that makes it stand out?",
            ),
          );
        return finish(
          activeSide === "front"
            ? msg(
                "فينا نبدأ بشعار صغير على الصدر أو عبارة بالنص. أي فكرة بتحبّ؟",
                "For the front, how about a small chest graphic or a centered phrase? Which sounds like you?",
              )
            : msg(
                "على الظهر في مساحة لرسمة كبيرة تحت الطاقية. بتحب رسمة ولا عبارة قصيرة؟",
                "There’s room for a bold print below the hood. Would you prefer a graphic or a short phrase?",
              ),
        );
      }
      if (turn.preferences) {
        preferences.current = turn.preferences;
        context.current = { recent: [], hood: context.current.hood, lastLanguage: lang };
        dialogue.current = {};
        bridge.cancel();
        setOffer(undefined);
        if (!savePreferences(turn.preferences))
          return finish(
            msg(
              "حدّثت التفضيل لهالجلسة بس، ما قدرت أغيّر ذاكرة المتصفح.",
              "Updated for this session only. I couldn’t change browser storage.",
            ),
            true,
          );
      }
      if (decision.kind === "say") return finish(decision.reply);
      if (decision.kind === "clear") {
        confirm(decision.scope);
        return;
      }
      if (decision.kind === "consent") {
        setPermission(decision.allow ? "ask" : "local");
        return finish(
          decision.allow
            ? msg("رح اسألك قبل ما شارك أي طلب.", "I’ll ask before sharing a request.")
            : msg(
                "ما رح أرسل أسئلتك لخارج الجهاز.",
                "I won’t send your questions off this device.",
              ),
        );
      }
      if (decision.kind === "hood") {
        context.current.hood = decision.up;
        raise(decision.up);
        const limited =
          quiet ||
          paused ||
          panel.current?.querySelector(".ds-fold")?.getAttribute("data-viewer") === "poster";
        return finish(
          limited
            ? msg("حفظت وضع الطاقية والحركة متوقّفة.", "Hood position set while motion is paused.")
            : decision.up
              ? msg("حاضر، برفع الطاقية.", "Hood up.")
              : msg("تمام، بنزّل الطاقية.", "Hood down."),
        );
      }
      if (decision.kind === "cancel") {
        bridge.cancel();
        setOffer(undefined);
        return finish(msg("شلت الاقتراح.", "Suggestion dismissed."));
      }
      if (frame.busy || bridge.capture().busy)
        return finish(msg("خلّينا نخلّص التعديل المفتوح أول شي.", "Finish the open edit first."));
      if (decision.kind === "site") {
        const { setting, value } = decision;
        if (setting === "hood") {
          if (!controller.getSnapshot().project.garment.registration) return finish(unavailable);
          if (controller.getSnapshot().view === "front") controller.setView("back");
          return finish(
            value === "hidden"
              ? msg(
                  "اضغط زرّ الطاقية لإخفائها وتعديل الظهر.",
                  "Use the hood toggle to hide the hood and edit underneath.",
                )
              : msg("اضغط زرّ الطاقية لإظهارها.", "Use the hood toggle to show it."),
          );
        }
        if (setting === "language" && value !== locale) switchLanguage();
        if (setting === "theme") setTheme(value);
        // Wait for the shared controls to publish the rendered state. Never
        // replay a command from a locale effect or an old conversation.
        const applied = () =>
          document.querySelector<HTMLElement>(".ds-page")?.dataset[
            setting === "language" ? "locale" : "theme"
          ] === value;
        const limit = performance.now() + 2000;
        while (!applied() && liveJob() && performance.now() < limit)
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        if (!applied()) return finish(unavailable);
        if (setting === "language") {
          context.current.lastLanguage = value;
          return finish(
            value === "ar"
              ? (turn.praise ? "تسلم! " : "") + "صارت واجهة الموقع بالعربية."
              : (turn.praise ? "Thank you! " : "") + "The site is now in English.",
          );
        }
        return finish(msg("تم ضبط مظهر الموقع.", "Site appearance updated."));
      }
      if (decision.kind === "command" && "history" in decision.command) {
        const state = controller.getSnapshot();
        if (decision.command.history === "undo" && !state.undoCount)
          return finish(msg("ما في تعديل أقدم للتراجع عنه.", "There’s nothing to undo."));
        if (decision.command.history === "redo" && !state.redoCount)
          return finish(msg("ما في تعديل لإعادته.", "There’s nothing to redo."));
      }
      if (decision.kind === "direct") {
        if (frame.token !== bridge.capture().token) return finish(changed);
        const { selection, activeSide, project } = controller.getSnapshot();
        const { id, change, axis, scale } = decision;
        const obj = project.sides[activeSide].objectsById[id];
        if (
          selection[activeSide].length !== 1 ||
          selection[activeSide][0] !== id ||
          !obj?.visible ||
          obj.locked
        )
          return finish(changed);
        const ok =
          change === "transfer"
            ? controller.insertLayer(activeSide, id, !!decision.hood, 0, project.revision)
            : obj.kind === "text" &&
              controller.updateText(
                id,
                change === "outline"
                  ? outlineOnly(textSettings(obj), true)
                  : axis
                    ? { [axis]: scale }
                    : { scaleX: scale, scaleY: scale },
              );
        if (!ok) return finish(unavailable);
        bridge.cancel();
        setOffer(undefined);
        return finish(
          change === "stretch"
            ? msg("مدّدت النص إلى " + scale + "٪.", "Stretched the text to " + scale + "%.")
            : change === "outline"
              ? msg("فعّلت النص بدون تعبئة.", "Enabled outline-only text.")
              : msg("نقلت الطبقة.", "Moved the layer."),
        );
      }
      if (decision.kind === "guide") {
        let key = decision.target;
        if (key === "arrange" && !document.querySelector("#ds-arrange-workspace"))
          key = "compactPanels";
        let cue: string = destinations[key][lang === "ar" ? 0 : 1];
        if (imageTools.has(key) && !usedImage(controller)) {
          waitForImage(key);
          const { activeSide, project } = controller.getSnapshot();
          const available = Object.values(project.sides[activeSide].objectsById).some(
            (o) => o.visible && !o.locked && (o.kind === "artwork" || o.kind === "image"),
          );
          cue =
            key === "pixels"
              ? msg(
                  "إي، فيك تطبّق فلاتر. اختَر صورة أو ارفعها، ثم افتح تعديل ← ضبط وتأثيرات.",
                  "Yes. Select or upload an image, then choose Edit → Adjust & Effects for filters.",
                )
              : msg(
                  "حدّد صورة مفتوحة القفل لنشوف الأداة.",
                  "Select an unlocked image to see the tool.",
                );
          key = available ? "layers" : "upload";
        }
        context.current = rememberTool(context.current, decision.target);
        finish(cue);
        input.current?.blur();
        setOpen(false);
        navigate(key);
        setGuide(key);
        return;
      }
      if (frame.token !== bridge.capture().token) return finish(changed);
      if (decision.kind === "plan") {
        const { plan } = decision;
        if (plan.edit.op === "delete" && !accepted) {
          const value = { frame, plan, expires: Date.now() + 60000 };
          confirmation.current = value;
          setDeletion(value);
          return;
        }
        const ok = await executePlan(controller, plan, frame, bridge.capture, job.signal, accepted);
        if (!liveJob()) return;
        if (!ok)
          return finish(
            frame.token !== bridge.capture().token
              ? changed
              : accepted
                ? msg(
                    "انتهت صلاحية التأكيد، ما انحذف شي.",
                    "Confirmation expired. Nothing was deleted.",
                  )
                : unavailable,
          );
        const current = controller.getSnapshot();
        const { edit } = plan;
        dialogue.current.last = {
          edit,
          side: current.activeSide,
          ids: [...current.selection[current.activeSide]],
          revision: current.project.revision,
        };
        bridge.cancel();
        setOffer(undefined);
        finish(
          edit.op === "delete"
            ? msg("حذفت التحديد، فيك تتراجع بخطوة.", "Deleted the selection. Undo restores it.")
            : edit.op === "select"
              ? msg("حدّدت الطبقة المطلوبة.", "Layer selected.")
              : edit.create
                ? msg("ضفت العنصر وحدّدته إلك.", "Added and selected the new layer.")
                : msg("عدّلت التحديد، فيك تتراجع بخطوة.", "Updated the selection in one step."),
        );
        if (!turn.praise && !edit.create) play("success");
        return;
      }
      if (
        decision.kind === "command" &&
        "history" in decision.command &&
        decision.command.history === "save"
      ) {
        save();
        finish(
          msg("كمّل من نافذة الحفظ بالاستوديو.", "Check the Studio save prompt and save status."),
        );
        setOpen(false);
        return;
      }
      const result =
        decision.kind === "accept"
          ? await bridge.accept()
          : decision.kind === "suggest"
            ? await bridge.submit(decision.edit, frame, "suggested")
            : decision.kind === "command"
              ? await bridge.submit(decision.command, frame, "local")
              : null;
      if (!liveJob()) return;
      if (decision.kind === "accept") setOffer(undefined);
      if (result?.code === "preview" && decision.kind === "suggest") {
        setOffer(decision.edit);
        dialogue.current.offered = true;
        return finish(
          reply ??
            (decision.edit.art
              ? msg(
                  "خلّينا نحطّ الرسمة فوق العبارة ونترك فراغ صغير بيناتهن.",
                  "Try the artwork above the lettering with a little breathing room.",
                )
              : msg(
                  "جرّب عبارة قصيرة على الصدر وخلي باقي الهودي سادة.",
                  "Try a short line on the chest and leave the rest plain.",
                )),
        );
      }
      if (result?.ok) {
        dialogue.current.last = undefined;
        bridge.cancel();
        setOffer(undefined);
        const action =
          decision.kind === "command" && "history" in decision.command
            ? decision.command.history
            : undefined;
        finish(
          action === "undo"
            ? msg("رجّعت آخر تعديل.", "Undid the last change.")
            : action === "redo"
              ? msg("رجّعت التعديل من جديد.", "Redid the change.")
              : msg("تمّ التعديل.", "Done."),
        );
        if (!turn.praise && !(decision.kind === "command" && "color" in decision.command))
          play("success");
      } else
        finish(
          result?.code === "stale"
            ? changed
            : msg(
                "ما تغيّر شي، هالخطوة مو متاحة هلق.",
                "No change. That step isn’t available right now.",
              ),
        );
    } catch {
      finish(unavailable);
    } finally {
      if (operation.current === job) {
        operation.current = null;
        setThinking(false);
        setMotion((m) => (m.name === "thinking" ? { id: m.id + 1, name: "listening" } : m));
      }
    }
  }
  const welcome = !lines.length && !thinking && !cool && !consent && !deletion && !offer;
  const tourLabel = t("جولة سريعة", "Quick tour");
  const helpLabel = t("ساعدني أصمّم", "Help me design");
  const tour = () => {
    setOpen(false);
    startTour();
  };
  const compass = (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="9.4" />
      <path d="m16.5 7.5-2.8 6.2-6.2 2.8 2.8-6.2z" strokeLinejoin="round" />
      <circle cx="12" cy="12" r=".7" />
    </svg>
  );
  const title = t("مساعد أونيكس", "ONYX assistant");
  const cancel = t("إلغاء", "Cancel");
  return (
    <>
      {
        <div
          ref={panel}
          className="ds-rabbit-wrap"
          data-show={live || !!guideProps}
          data-teaching={guideProps ? "true" : undefined}
          hidden={!live && !present && !guideProps}
          data-guiding={presenting}
          data-paused={quiet || paused}
          inert={!show && !guideProps}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {(!cool || guideProps) && (
            <Avatar
              controller={guideProps?.editor.controller ?? controller}
              quality={quality}
              motion={motion}
              paused={quiet || paused}
              hood={hood}
              visible={live || !!guideProps}
              teaching={!!guideProps}
              front={front}
            />
          )}
          {guideProps ? (
            <GuidedTour
              {...guideProps}
              ar={ar}
              quiet={quiet}
              paused={paused}
              pause={pause}
              gesture={(complete) => play(complete ? "praise" : "present")}
            />
          ) : (
            (live || present) && (
              <section
                id="ds-conversation"
                className="ds-conversation"
                data-welcome={welcome}
                aria-label={title}
              >
                <header>
                  {!welcome && <strong>ONYX</strong>}
                  {(!welcome || draft || confirming) && (
                    <button
                      type="button"
                      aria-label={t("مسح المحادثة", "Clear conversation")}
                      data-tooltip={t("مسح المحادثة", "Clear conversation")}
                      onClick={() => confirm("conversation")}
                    >
                      <StudioIcon name="delete" />
                    </button>
                  )}
                  {!welcome && (
                    <button
                      type="button"
                      aria-label={tourLabel}
                      data-tooltip={tourLabel}
                      onClick={tour}
                      disabled={!!confirming}
                    >
                      {compass}
                    </button>
                  )}
                  {!welcome && (
                    <>
                      <button
                        type="button"
                        aria-label={t("إيقاف الحركة", "Pause motion")}
                        aria-pressed={paused || quiet}
                        disabled={quiet}
                        onClick={() => pause(!paused)}
                      >
                        <StudioIcon name={paused || quiet ? "playMotion" : "pauseMotion"} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="ds-dismiss"
                    data-tooltip={t("إغلاق", "Close")}
                    aria-label={t("إغلاق", "Close")}
                    onClick={() => {
                      abort();
                      close();
                    }}
                  >
                    <StudioIcon name="closePreview" />
                  </button>
                </header>
                <div className="ds-chat-thread" inert={!!confirming}>
                  {welcome ? (
                    <div className="ds-chat-welcome">
                      <h2>{t("أهلاً! أنا أونيكس", "Hi! I'm ONYX")}</h2>
                      <p>{t("اسألني عن أي شي", "Ask me anything")}</p>
                      <div>
                        <button type="button" onClick={tour}>
                          {compass}
                          {tourLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void send(helpLabel, false, false, undefined, true);
                            input.current?.focus({ preventScroll: true });
                          }}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            aria-hidden="true"
                          >
                            <path d="m10 4 2.5 6.5L19 13l-6.5 2.5L10 22l-2.5-6.5L1 13l6.5-2.5zM19 2l1.2 2.8L23 6l-2.8 1.2L19 10l-1.2-2.8L15 6l2.8-1.2z" />
                          </svg>
                          {helpLabel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <MessageLog lines={lines} ar={ar} thinking={thinking}>
                      {consent && (
                        <div className="ds-chat-offer ds-chat-consent">
                          <small>
                            {t(
                              "بتسمح بمعالجة الأسئلة المعقّدة خارج الجهاز بهالجلسة؟ منشارك السؤال وسياق مختصر عن التصميم والتفضيلات ذات الصلة. الصور والملفات بتضلّ هون. فيك توقف المشاركة بأي وقت بقول «بدون إرسال».",
                              "Allow complex questions to be processed off this device this session? We share the question, brief design context and relevant preferences. Files and images stay here. Say “stop sharing” anytime.",
                            )}
                          </small>
                          <button
                            type="button"
                            onClick={() => {
                              void send(consent, true);
                            }}
                          >
                            {t("سماح", "Allow")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void send(consent, true, true);
                            }}
                          >
                            {t("لا، شكرًا", "No thanks")}
                          </button>
                        </div>
                      )}
                      {deletion && (
                        <div
                          className="ds-chat-offer ds-chat-delete"
                          role="group"
                          aria-label={t("تأكيد الحذف", "Confirm deletion")}
                        >
                          <strong>
                            {t("نحذف ", "Delete ")}
                            <bdi>
                              {unsafeAmount(deletion.plan.label)
                                ? t("العنصر المحدّد", "Selected element")
                                : deletion.plan.label}
                            </bdi>
                            {deletion.plan.ids.length > 1
                              ? " (" + deletion.plan.ids.length + ")"
                              : ""}
                            ?
                          </strong>
                          <button
                            type="button"
                            disabled={thinking || !!cool}
                            onClick={() =>
                              void send(
                                t("تأكيد الحذف", "Confirm deletion"),
                                false,
                                false,
                                deletion,
                              )
                            }
                          >
                            {t("تأكيد الحذف", "Confirm deletion")}
                          </button>
                          <button type="button" onClick={() => setDeletion(undefined)}>
                            {cancel}
                          </button>
                        </div>
                      )}
                      {activeOffer && !deletion && (
                        <div className="ds-chat-offer">
                          <strong dir="auto">
                            {activeOffer.text && !unsafeAmount(activeOffer.text)
                              ? activeOffer.text
                              : null}
                          </strong>
                          <small>
                            {[
                              activeOffer.art === "dragon"
                                ? t("تنين", "Dragon")
                                : activeOffer.art
                                  ? t("تاج", "Crown")
                                  : null,
                              activeOffer.color &&
                                garmentPartCopy[locale].colors[activeOffer.color],
                              (activeOffer.textSide ?? activeOffer.artSide) === "back"
                                ? t("الظهر", "Back")
                                : t("الأمام", "Front"),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          <button
                            type="button"
                            disabled={thinking || !!cool}
                            onClick={() => void send(t("طبّقها", "Apply it"), false, true)}
                          >
                            {t("تطبيق", "Apply")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              bridge.cancel();
                              setOffer(undefined);
                            }}
                          >
                            {cancel}
                          </button>
                        </div>
                      )}
                    </MessageLog>
                  )}
                </div>
                <div
                  className="ds-chat-clear"
                  data-open={!!confirming}
                  inert={!confirming}
                  role="group"
                  aria-label={t("تأكيد المسح", "Confirm clear")}
                >
                  <div>
                    <h3>
                      <StudioIcon name="delete" />
                      {confirming === "memory"
                        ? t("نسيان الذاكرة؟", "Forget memory?")
                        : confirming === "all"
                          ? t("مسح المحادثة والذاكرة؟", "Clear chat and memory?")
                          : t("مسح المحادثة؟", "Clear conversation?")}
                    </h3>
                    <p>
                      {confirming === "memory"
                        ? t(
                            "ستُحذف التفضيلات والسياق المحفوظ.",
                            "Saved context and preferences will be removed.",
                          )
                        : confirming === "all"
                          ? t("سيبقى تصميمك محفوظًا.", "Your design will stay.")
                          : t(
                              "سيبقى تصميمك وتفضيلاتك محفوظين.",
                              "Your design and preferences will stay.",
                            )}
                    </p>
                    <div>
                      <button ref={cancelClear} type="button" onClick={() => confirm(undefined)}>
                        {cancel}
                      </button>
                      <button type="button" onClick={() => confirming && reset(confirming)}>
                        {t("تأكيد المسح", "Confirm clear")}
                      </button>
                    </div>
                  </div>
                </div>
                {cool ? (
                  <BreakBar value={cool} onFinish={clearBreak} />
                ) : status ? (
                  <small role="status">{status}</small>
                ) : null}
                <form
                  inert={!!confirming}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send(draft);
                  }}
                >
                  <input
                    ref={input}
                    dir="auto"
                    aria-label={title}
                    autoComplete="off"
                    placeholder={
                      welcome
                        ? t("اكتب سؤالك هنا", "Type your question")
                        : t("اسأل أونيكس…", "Ask ONYX…")
                    }
                    maxLength={500}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (!thinking && !cool && !draft) play("listening");
                    }}
                  />
                  {thinking && (
                    <button type="button" onClick={abort}>
                      {cancel}
                    </button>
                  )}
                  {(!thinking || draft.trim()) && (
                    <button
                      disabled={!draft.trim() || !!cool}
                      type="submit"
                      aria-label={t("إرسال", "Send")}
                    >
                      <StudioIcon name="sendMessage" />
                    </button>
                  )}
                </form>
              </section>
            )
          )}
        </div>
      }
    </>
  );
}
