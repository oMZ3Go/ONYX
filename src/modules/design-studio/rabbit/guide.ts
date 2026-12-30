import { propertyGuides, reviewGuides } from "./site-help";
import { positionHint } from "./position";
import type { Destination } from "./dialog";
type Target =
  | Destination
  | "effectsTab"
  | "colorTab"
  | "addText"
  | "chooseSize"
  | "summary"
  | "another"
  | "chart"
  | "backSide";
const selectors: Partial<Record<Target, string>> = {
  garmentOutline:
    "#ds-tools-menu-menu [data-item=outline],#ds-arrange-dialog [data-setting=outline]",
  redoEdit: ".ds-history button:last-of-type",
  cameraHand: ".ds-hand,.ds-mode-toggle",
  light: "#ds-appearance-menu [data-item=light]",
  dark: "#ds-appearance-menu [data-item=dark]",
  appearance: "#ds-appearance-menu [aria-checked=false]",
  language: "#ds-language-menu [aria-checked=false]",
  arrange: ".ds-arrange-plan .ds-arrange-grip",
  compactPanels: "#ds-toggle-inspector",
  chooseSize: ".ds-size-list input:not(:disabled)",
  summary: ".ds-review-next",
  another: ".ds-add-size",
  chart: ".ds-size-guide",
  pencil: ".ds-layer-edit",
  outlineText: ".ds-transform-controls .ds-no-fill input",
  stretchText:
    ".ds-transform-controls .ds-text-stretch .ds-text-segments:first-child button:last-child",
  mask: ".ds-edit-tabs [data-tool=mask]",
  transfer: ".ds-layer-move",
  stack: ".ds-editor-layer[data-selected=true] .ds-layer-grip",
  hoodGuide: "#ds-hood-view",
  backSide: "#ds-view-menu-menu [data-item=back]",
  viewSide: "#ds-view-menu",
  fit: ".ds-fit",
  saveDesign: "button.ds-save",
};
const controls = new Map<Target, Set<HTMLElement>>();
const callbacks = new Map<Target, (element: HTMLElement | null) => (() => void) | undefined>();
// Register the actual controls. Desktop and compact instances can coexist.
export function destination(id: Target) {
  if (!callbacks.has(id))
    callbacks.set(id, (element) => {
      if (!element) return;
      const items = controls.get(id) ?? new Set();
      items.add(element);
      controls.set(id, items);
      return () => {
        items.delete(element);
      };
    });
  return callbacks.get(id)!;
}
function visible(id: Target) {
  const selector = selectors[id];
  const options = selector
    ? Array.from(document.querySelectorAll<HTMLElement>(selector))
    : [...(controls.get(id) ?? [])];
  return options.find(
    (el) =>
      el.isConnected &&
      el.getClientRects().length &&
      !el.closest("[inert],[hidden]") &&
      !el.matches(":disabled") &&
      getComputedStyle(el).visibility === "visible",
  );
}
function scrollPanel(el: HTMLElement) {
  for (let outer = el.parentElement; outer; outer = outer.parentElement) {
    if (
      !/auto|scroll/.test(getComputedStyle(outer).overflowY) ||
      outer.scrollHeight <= outer.clientHeight
    )
      continue;
    const box = el.getBoundingClientRect(),
      clip = outer.getBoundingClientRect();
    if (box.top < clip.top + 12 || box.bottom > clip.bottom - 12)
      outer.scrollTop += (box.top + box.bottom - clip.top - clip.bottom) / 2;
  }
}

export function guideTo(
  id: Destination,
  cue: string,
  onVisible: () => void,
  finish: (ok: boolean, dismissed?: boolean) => void,
) {
  let key: Target = propertyGuides.has(id) ? "pencil" : reviewGuides.has(id) ? "review" : id;
  // Reveal controls only. All choices, including entering properties, require a real click.
  const menu =
    id === "light" || id === "dark" || id === "appearance"
      ? "ds-appearance"
      : id === "language"
        ? "ds-language"
        : id === "arrange"
          ? "ds-arrange-workspace"
          : undefined;
  if (id === "garmentOutline" && !visible(id)) {
    const tools = document.getElementById("ds-tools-menu");
    if (tools?.getClientRects().length) tools.click();
    else document.getElementById("ds-arrange-workspace")?.click();
  }
  if (menu && !visible(id)) document.getElementById(menu)?.click();
  if (id === "hoodGuide" && !visible(id)) {
    key = "backSide";
    document.getElementById("ds-view-menu")?.click();
  }
  const ar = /[؀-ۿ]/.test(cue);
  const hint = document.createElement("div");
  const shade = document.createElement("div");
  shade.popover = "manual";
  shade.className = "ds-rabbit-spot";
  shade.setAttribute("aria-hidden", "true");
  function position() {
    if (!ring) return;
    const r = ring.getBoundingClientRect();
    Object.assign(shade.style, {
      left: r.left - 6 + "px",
      top: r.top - 6 + "px",
      width: r.width + 12 + "px",
      height: r.height + 12 + "px",
    });
    positionHint(hint, ring);
  }
  hint.className = "ds-rabbit-cue";
  hint.popover = "manual";
  hint.setAttribute("role", "status");
  const label = document.createElement("span");
  label.dir = "auto";
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", ar ? "إنهاء الإرشاد" : "Dismiss guidance");
  close.innerText = "×";
  hint.append(label, close);
  let button: HTMLElement | undefined, ring: HTMLElement | undefined;
  let frame = 0,
    stable = 0,
    previous = "",
    deadline = 0;
  let announced = false,
    disposed = false;
  const listeners = new AbortController();
  const { signal } = listeners;
  const resize = new ResizeObserver(schedule);
  const mutation = new MutationObserver(() => {
    if (!button?.isConnected || !announced || !button.getClientRects().length) schedule();
  });
  function detach() {
    resize.disconnect();
    ring?.removeAttribute("data-rabbit-glow");
    button?.removeEventListener("click", activate);
    button?.removeEventListener("input", advanceText);
    shade.remove();
    hint.remove();
    button = ring = undefined;
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    listeners.abort();
    mutation.disconnect();
    detach();
  }
  function done(ok = true, dismissed = true) {
    if (disposed) return;
    if (announced && hint.isConnected && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const copy = hint.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.setAttribute("aria-hidden", "true");
      copy.removeAttribute("role");
      hint.parentElement?.append(copy);
      copy.showPopover?.();
      copy
        .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: "forwards" })
        .finished.then(
          () => copy.remove(),
          () => copy.remove(),
        );
    }
    cleanup();
    finish(ok, dismissed);
  }
  function escape(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      done();
    }
  }
  function advanceText() {
    if ((button as HTMLTextAreaElement).value.trim()) next("addText");
  }
  function activate() {
    if (key === "pencil" && id !== "pencil")
      next(id === "replace" || id === "halftone" ? "pixels" : id === "mask" ? "crop" : id);
    else if (key === "crop" && id === "mask") next("mask");
    else if (key === "backSide") next("hoodGuide");
    else if (key === "review" && reviewGuides.has(id))
      next(id === "sizeGuide" ? "chart" : "chooseSize");
    else if (key === "chooseSize") next(id === "multiSize" ? "another" : "summary");
    else if (key === "pixels" && (id === "replace" || id === "halftone"))
      next(id === "replace" ? "colorTab" : "effectsTab");
    else if (key === "colorTab") next("replace");
    else if (key === "effectsTab") next("halftone");
    else done(true, false);
  }
  function expire(delay: number) {
    clearTimeout(deadline);
    deadline = window.setTimeout(() => done(announced), delay);
  }
  function next(value: Target) {
    detach();
    key = value;
    stable = 0;
    previous = "";
    announced = false;
    expire(5000);
    schedule();
  }
  function schedule() {
    if (!disposed && !frame) frame = requestAnimationFrame(follow);
  }
  function follow() {
    frame = 0;
    if (disposed) return;
    if (key === "garmentOutline")
      document.querySelector<HTMLElement>("#ds-arrange-settings[aria-pressed=false]")?.click();
    const target = visible(key);
    if (!target) {
      if (announced) done();
      else schedule();
      return;
    }
    if (target !== button) {
      detach();
      button = target;
      ring =
        key === "upload"
          ? (button.querySelector<HTMLElement>(".ds-choose-label") ?? button)
          : button;
      scrollPanel(ring);
      stable = 0;
      announced = false;
      resize.observe(ring);
    }
    if (!ring) return;
    if (announced) {
      position();
      return;
    }
    const rect = ring.getBoundingClientRect();
    const x = rect.left + rect.width / 2,
      y = rect.top + rect.height / 2;
    const signature = [x, y, rect.width, rect.height].map(Math.round).join();
    if (previous !== signature) {
      previous = signature;
      stable = 0;
    }
    if (++stable < 3) {
      schedule();
      return;
    }
    if (
      !button.contains(document.elementFromPoint(x, y)) ||
      (key === "upload" && !button.contains(document.elementFromPoint(x, rect.top + 1)))
    ) {
      scrollPanel(ring);
      if (stable < 10) schedule();
      return;
    }
    if (key === "text") button.addEventListener("input", advanceText);
    else button.addEventListener("click", activate);
    ring.setAttribute("data-rabbit-glow", "");
    label.textContent =
      key === "chooseSize"
        ? ar
          ? "اختَر مقاسك، ثم اضبط الكمية"
          : "Choose your size, then adjust quantity"
        : key === "summary"
          ? ar
            ? "اعرض الملخّص هنا. الطلب والدفع غير متاحين."
            : "View the summary here. Ordering and payment are unavailable."
          : key === "chart"
            ? ar
              ? "افتح دليل المقاسات"
              : "Open the size guide"
            : key === "another"
              ? ar
                ? "أضف مقاسًا جديدًا هنا"
                : "Add another size here"
              : key === "pencil" && id !== "pencil"
                ? ar
                  ? "اضغط قلم التعديل أولًا"
                  : "Press the Edit pencil first"
                : key === "backSide"
                  ? ar
                    ? "اختَر الخلف أولًا"
                    : "Choose Back first"
                  : key === "pixels" && id !== key
                    ? ar
                      ? "منفتح ضبط وتأثيرات أول شي"
                      : "Open Adjust & Effects first"
                    : key === "replace"
                      ? ar
                        ? "اختَر استبدال، ثم اضغط على اللون في الصورة"
                        : "Choose Replace, then sample the image"
                      : key === "halftone"
                        ? ar
                          ? "جرّب الطباعة النقطية على حواف الرسم"
                          : "Try Halftone along the artwork edges"
                        : key === "addText"
                          ? ar
                            ? "هون منضيف النص للتصميم"
                            : "Add the text to your design here"
                          : cue;
    (button.closest("dialog") ?? button.closest(".ds-page"))?.append(shade, hint);
    shade.showPopover?.();
    hint.showPopover?.();
    resize.observe(hint);
    position();
    if (key !== "addText") button.focus({ preventScroll: true });
    announced = true;
    expire(20000);
    onVisible();
  }
  close.addEventListener("click", () => done(), { signal });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (
        announced &&
        e.target instanceof Node &&
        !hint.contains(e.target) &&
        !(e.target instanceof Element && e.target.closest(".ds-rabbit-return")) &&
        !button?.contains(e.target) &&
        !(
          key === "chooseSize" &&
          e.target instanceof Element &&
          e.target.closest(".ds-size-list input")
        ) &&
        !(
          key === "summary" &&
          e.target instanceof Element &&
          e.target.closest(".ds-quantity-row,.ds-size-list")
        ) &&
        !(key === "addText" && visible("text")?.contains(e.target))
      )
        done();
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "click",
    (event) => {
      if (
        announced &&
        key === "chooseSize" &&
        event.target instanceof Element &&
        event.target.closest(".ds-size-list input")
      )
        activate();
    },
    { signal },
  );
  document.addEventListener("keydown", escape, { capture: true, signal });
  document.addEventListener("scroll", schedule, { capture: true, passive: true, signal });
  for (const event of ["transitionend", "animationend", "toggle"])
    document.addEventListener(event, schedule, { capture: true, signal });
  window.addEventListener("resize", schedule, { signal });
  window.visualViewport?.addEventListener("scroll", schedule, { signal });
  window.visualViewport?.addEventListener("resize", schedule, { signal });
  window.addEventListener("pagehide", cleanup, { signal });
  window.addEventListener("popstate", () => done(), { signal });
  mutation.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["inert", "hidden", "open", "disabled", "data-collapsed"],
  });
  expire(5000);
  schedule();
  return cleanup;
}
