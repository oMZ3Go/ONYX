import type { Task } from "./lessons";

const permanent = [
  ".ds-rabbit-wrap",
  ".ds-panel-resizer",
  "[role=separator]",
  ".ds-sheet-handle",
  ".ds-sheet-heading",
  ".ds-sheet-close",
  ".ds-panel-back",
  ".ds-panel-heading",
  ".ds-mode-toggle",
  ".ds-hand",
  ".ds-select-tool",
  ".ds-zoom",
  ".ds-fit",
  "#ds-tools-menu",
  ".ds-viewport",
  ".ds-model canvas",
  "dialog:modal",
  "[role=menu]",
  "[role=listbox]",
  ".ds-menu-popover",
  ".ds-context-more",
].join(",");
const fields =
  "button,a[href],input,select,textarea,summary,[role=button],[role=menuitem],[role=checkbox]";
const tools: Partial<Record<Task, string>> = {
  panel: ".ds-library,#ds-toggle-library,#ds-desktop-library",
  layout: ".ds-mobile-sheet .ds-sheet-heading,.ds-panel-resizer,#ds-desktop-library",
  image: ".ds-upload-library,.ds-image-preview,#ds-tool-upload",
  artwork: ".ds-library-artworks,.ds-library-card,.ds-library-search",
  text: ".ds-text-library",
  shape: ".ds-vector-library,.ds-vector-grid,.ds-vector-actions,.ds-creation-bar",
  sticker:
    ".ds-vector-library,.ds-sticker-grid,.ds-vector-actions,.ds-creation-bar,[data-vector-category]",
  edit: ".ds-layer-edit,[data-action=pencil]",
  opacity: ".ds-element-appearance",
  imageTools: ".ds-raster-actions",
  raster: ".ds-raster-actions",
  font: ".ds-font-picker",
  spacing: ".ds-draft-layout,.ds-draft-layout-fields",
  stretch: ".ds-text-stretch",
  outline: ".ds-no-fill",
  typeTools: ".ds-transform-controls",
  ink: ".ds-vector-inspector",
  covered: ".ds-layer-list",
  order: ".ds-layer-list",
  rename: ".ds-layer-title",
  stack: ".ds-layers,.ds-context-toolbar",
  transfer: ".ds-part-control,[data-action=seamWrap]",
  surface: ".ds-part-control",
  quantity: ".ds-review-quantity",
  size: ".ds-size-list",
  another: ".ds-add-dialog",
  pose: "#ds-model-options",
  walk: "#ds-model-options",
  wave: "#ds-model-options",
  physics: "#ds-model-options",
  guides: ".ds-guidance-tools",
  snap: ".ds-guidance-tools",
};
export function lessonAccess(page: Element, task: Task, target: string, signal: AbortSignal) {
  const allowed = [target, tools[task], permanent].filter(Boolean).join(",");
  const temporary = new Set<HTMLElement>();
  function permits(node: Element) {
    if (node.closest(".ds-rabbit-wrap,dialog:modal")) return true;
    const grip = node.closest<HTMLElement>("[data-grip],[data-handle]");
    if (grip) {
      const name = grip.dataset.grip ?? grip.dataset.handle;
      if (name === "rotate") return task === "rotate";
      if (name === "move") return task === "move" || task === "select";
      return task === "resize" || task === "geometry";
    }
    return !!node.closest(allowed) || !!node.closest("label")?.querySelector(target);
  }
  function refresh() {
    for (const node of page.querySelectorAll<HTMLElement>(fields)) {
      if (node.closest(".ds-rabbit-wrap")) continue;
      if (!permits(node)) {
        if (!temporary.has(node)) {
          node.dataset.tourInactive = "";
          temporary.add(node);
        }
      } else if (temporary.delete(node)) delete node.dataset.tourInactive;
    }
  }
  // Never swallow move/up or wheel. Capture stays with the real pan, artwork,
  // sheet resize or native scroll gesture until commit or cancellation.
  function guard(event: Event) {
    const el = event.target;
    if (!(el instanceof Element) || !page.contains(el) || permits(el)) return;
    if (!el.closest(fields)) return;
    if (event.type === "click" || event.type === "keydown") event.preventDefault();
    event.stopImmediatePropagation();
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "Tab" || e.key === " " || e.key === "Home") return;
    if (
      e.target instanceof Element &&
      e.target.closest(".ds-rabbit-wrap,dialog:modal,input,textarea,select,[contenteditable=true]")
    )
      return;
    const char = e.key.toLowerCase();
    if (
      ((e.ctrlKey || e.metaKey) && ["s", "z", "y", "d"].includes(char)) ||
      char === "delete" ||
      char === "backspace"
    ) {
      if (
        (char === "s" && task === "save") ||
        (char === "d" && task === "duplicate") ||
        (["z", "y"].includes(char) && ["undo", "redo"].includes(task)) ||
        (["delete", "backspace"].includes(char) && task === "remove")
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.key === "Enter") guard(e);
  }
  for (const type of ["pointerdown", "click", "dblclick", "contextmenu"])
    window.addEventListener(type, guard, { capture: true, signal });
  window.addEventListener("keydown", key, { capture: true, signal });
  const changes = new MutationObserver(refresh);
  changes.observe(page, { subtree: true, childList: true });
  signal.addEventListener(
    "abort",
    () => {
      changes.disconnect();
      for (const element of temporary) delete element.dataset.tourInactive;
    },
    { once: true },
  );
  refresh();
}
