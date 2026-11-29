import { useEffectEvent, useLayoutEffect, useRef, type MouseEvent } from "react";

/** Keep native modality and focus until the surface and its scrim finish leaving. */
export function useStudioDialog(open: boolean, onClosed: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const animation = useRef<Animation | null>(null);
  const finish = useEffectEvent(onClosed);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const style = getComputedStyle(dialog);
      animation.current = dialog.animate(
        [
          { opacity: 0, transform: "translateY(6px) scale(.986)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: Number.parseFloat(style.getPropertyValue("--ds-overlay-enter")),
          easing: style.getPropertyValue("--ds-ease").trim(),
          fill: "both",
        },
      );
    }
    return () => {
      animation.current?.cancel();
      animation.current = null;
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    const motion = animation.current;
    if (!motion) {
      if (!open) finish();
      return;
    }
    motion.updatePlaybackRate(open ? 1 : -1.25);
    motion.play();
    let current = true;
    void motion.finished
      .then(() => {
        if (current && !open) finish();
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [open]);
  return ref;
}

export function clickedBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
  );
}
