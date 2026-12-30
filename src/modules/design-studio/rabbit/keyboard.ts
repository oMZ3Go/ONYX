type Keyboard = EventTarget & { overlaysContent: boolean; boundingRect: DOMRect };

export function observeKeyboard(panel: HTMLElement, measure: () => void) {
  const keyboard = (navigator as Navigator & { virtualKeyboard?: Keyboard }).virtualKeyboard;
  let previous: boolean | undefined;
  const abort = new AbortController();
  const options = { signal: abort.signal };
  let baseline = { width: innerWidth, height: innerHeight };
  const page = panel.closest<HTMLElement>(".ds-page");
  function reset() {
    if (keyboard && previous !== undefined) {
      try {
        keyboard.overlaysContent = previous;
      } catch {
        /* Embedded web views may disallow overlays. */
      }
      previous = undefined;
    }
    page?.style.removeProperty("--chat-layout-height");
  }
  function focus() {
    if (!panel.querySelector("form input:focus")) {
      reset();
      measure();
      return;
    }
    baseline = { width: innerWidth, height: innerHeight };
    if (keyboard && previous === undefined) {
      try {
        previous = keyboard.overlaysContent;
        keyboard.overlaysContent = true;
      } catch {
        previous = undefined;
      }
    }
    measure();
  }
  panel.addEventListener("focusin", focus, options);
  panel.addEventListener(
    "focusout",
    () =>
      queueMicrotask(() => {
        if (!abort.signal.aborted) focus();
      }),
    options,
  );
  keyboard?.addEventListener("geometrychange", measure, options);
  return {
    area(rect: DOMRect) {
      const vv = window.visualViewport;
      const top = vv?.offsetTop ?? 0;
      const end = top + (vv?.height ?? innerHeight);
      const box = keyboard?.boundingRect;
      const focused = !!panel.querySelector("form input:focus");
      if (!focused || Math.abs(baseline.width - innerWidth) > 48)
        baseline = { width: innerWidth, height: innerHeight };
      const occluded =
        focused && box && box.height > 0 && box.right > rect.left && box.left < rect.right;
      const shrunk =
        focused && (!vv || vv.scale === 1) && baseline.height - (vv?.height ?? innerHeight) > 100;
      if (shrunk && baseline.height > innerHeight)
        page?.style.setProperty("--chat-layout-height", baseline.height + "px");
      else page?.style.removeProperty("--chat-layout-height");
      // A reported floating keyboard may leave more room below it.
      if (occluded && box.top - top < 190 && end - box.bottom > box.top - top)
        return { top: box.bottom + 4, end, keyboard: true };
      return {
        top,
        end: occluded ? Math.min(end, box.top) : end,
        keyboard: !!(occluded || shrunk),
      };
    },
    disconnect() {
      abort.abort();
      reset();
    },
  };
}
