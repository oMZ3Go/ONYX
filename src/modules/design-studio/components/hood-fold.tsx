import { useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "../editor/use-editor";
import { hoodViewFor } from "../editor/hood-view";
import { garmentPartClip } from "../editor/vector-hoodie";
import { captureProject } from "../projects/project-types";
import { activeResources } from "../projects/active-resources";

// A short-lived composite in the same registered plane as the back.
// The editor continues to own the hit paths and the two end states.
export function useHoodFold({ controller, state }: Editor, enabled: boolean, outline: boolean) {
  const target = hoodViewFor(state, "back");
  const [display, setDisplay] = useState(target);
  const [moving, setMoving] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  const motion = useRef<Animation | null>(null);
  const revision = state.project.revision;
  useLayoutEffect(() => {
    const el = host.current;
    const anim = motion.current;
    if (
      !enabled ||
      !el ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motionPaused === "true"
    ) {
      anim?.cancel();
      motion.current = null;
      setMoving(false);
      setDisplay(target);
      return;
    }
    if (anim && anim.effect?.getTiming().duration && anim.playState === "finished") {
      anim.cancel();
      motion.current = null;
      setMoving(false);
      setDisplay(target);
      return;
    }
    if (anim) {
      anim.playbackRate = target === "hidden" ? 1 : -1;
      anim.play();
      return;
    }
    if (display === target) return;
    const job = new AbortController();
    const load = async () => {
      const { ProjectPaint } = await import("../projects/project-paint");
      job.signal.throwIfAborted();
      const paint = new ProjectPaint(captureProject(controller, activeResources()), job.signal);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 456;
        canvas.height = 302;
        const ctx = canvas.getContext("2d")!;
        ctx.translate(-659, 0);
        const path = garmentPartClip("back", "hood");
        ctx.save();
        ctx.clip(path);
        ctx.drawImage(await paint.garment("back", false), 0, 0);
        await paint.side(ctx, "back");
        ctx.restore();
        if (outline) {
          ctx.strokeStyle = getComputedStyle(el).color;
          ctx.lineWidth = 2;
          ctx.stroke(path);
        }
        job.signal.throwIfAborted();
        el.replaceChildren(canvas);
        const fold = el.animate(
          [
            { transform: "none", opacity: 1 },
            { transform: "scale(.97,.72)", opacity: 0.9, offset: 0.46 },
            { transform: "scale(.9,.06)", opacity: 0 },
          ],
          { duration: 225, easing: "cubic-bezier(.33,0,.2,1)", fill: "both" },
        );
        if (target === "natural") {
          fold.currentTime = 225;
          fold.reverse();
        }
        motion.current = fold;
        setMoving(true);
        fold.onfinish = () => {
          if (motion.current !== fold) return;
          setDisplay(fold.playbackRate > 0 ? "hidden" : "natural");
          setMoving(false);
          motion.current = null;
          fold.cancel();
          el.replaceChildren();
        };
      } finally {
        paint.dispose();
      }
    };
    void load().catch(() => {
      if (!job.signal.aborted) setDisplay(target);
    });
    return () => job.abort();
  }, [target, enabled, controller, display, outline, revision]);
  useLayoutEffect(
    () => () => {
      motion.current?.cancel();
      motion.current = null;
    },
    [],
  );
  return {
    display: moving ? ("hidden" as const) : display,
    moving,
    overlay: <span aria-hidden="true" ref={host} className="ds-hood-fold" hidden={!moving} />,
  };
}
