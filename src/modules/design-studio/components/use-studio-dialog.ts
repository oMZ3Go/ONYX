import { useEffectEvent, useLayoutEffect, useRef, type MouseEvent, type RefObject } from "react";

function durationInMilliseconds(value: string) {
  const duration = Number.parseFloat(value);
  return value.trimEnd().endsWith("ms") ? duration : duration * 1000;
}

/** Paint the live surface through a dry-brush edge, then release the mask and its layer. */
export function useStudioBrush(
  ref: RefObject<HTMLElement | null>,
  present: boolean,
  open: boolean,
  onClosed: () => void,
) {
  const track = useRef<Animation | null>(null);
  const closed = useEffectEvent(onClosed);
  useLayoutEffect(() => {
    if (!present) return;
    const element = ref.current!;
    delete element.dataset.concealed;
    const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    let current = true;
    const finish = () => {
      if (!current) return;
      current = false;
      // A completed exit must stay masked until React actually removes the dialog.
      // Cancelling the fill here exposes one unmasked frame before the next commit.
      if (!open) {
        element.dataset.concealed = "true";
        closed();
        return;
      }
      track.current?.cancel();
      track.current = null;
      delete element.dataset.brushing;
      delete element.dataset.ink;
    };
    const preferenceChanged = () => {
      if (reduced.matches) finish();
    };
    if (reduced.matches) {
      finish();
      return;
    }
    const style = getComputedStyle(element);
    const duration = durationInMilliseconds(style.getPropertyValue("--ds-overlay-enter"));
    const exitDuration = durationInMilliseconds(style.getPropertyValue("--ds-overlay-exit"));
    // Effects can drop to zero while a dialog is open. Finish without reversing a zero-duration track.
    if (!(duration > 0 && exitDuration > 0)) {
      finish();
      return;
    }
    if (!track.current) {
      element.dataset.brushing = "true";
      const simple = element.closest('.ds-page[data-performance="low"]');
      if (!simple && CSS.supports("mask-position", "100% 0")) element.dataset.ink = "true";
      const frames = simple
        ? [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }]
        : CSS.supports("mask-position", "100% 0")
          ? [{ maskPosition: "100% 0%" }, { maskPosition: "0% 0%" }]
          : [{ opacity: 0 }, { opacity: 1 }];
      track.current = element.animate(frames, {
        duration,
        easing: style.getPropertyValue("--ds-overlay-ease").trim(),
        fill: "both",
      });
      track.current.pause();
      track.current.currentTime = open ? 0 : duration;
    }
    const animation = track.current;
    animation.updatePlaybackRate(open ? 1 : -duration / exitDuration);
    if (!open && animation.currentTime === 0) {
      finish();
      return;
    }
    animation.play();
    const backdrop =
      !open &&
      element
        .getAnimations({ subtree: true })
        .find(
          (candidate) =>
            candidate.effect instanceof KeyframeEffect &&
            candidate.effect.pseudoElement === "::backdrop",
        );
    void Promise.allSettled(
      backdrop ? [animation.finished, backdrop.finished] : [animation.finished],
    ).then(finish);
    reduced.addEventListener("change", preferenceChanged);
    return () => {
      current = false;
      reduced.removeEventListener("change", preferenceChanged);
    };
  }, [ref, present, open]);
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      track.current?.cancel();
      track.current = null;
      if (element) {
        delete element.dataset.brushing;
        delete element.dataset.concealed;
        delete element.dataset.ink;
      }
    };
  }, [ref, present]);
}

// WebKit can leave the body focused after a pointer click. Establish the
// actual invoking button before showModal snapshots the focus return target.
export function focusDialogButton(event: MouseEvent<HTMLElement>) {
  const button = event.target instanceof Element ? event.target.closest("button") : null;
  if (button && event.currentTarget.contains(button) && button !== document.activeElement)
    button.focus({ preventScroll: true });
}

export function useStudioDialog(open: boolean, onClosed: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  useStudioBrush(ref, true, open, onClosed);
  return ref;
}

export function clickedBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
  );
}
