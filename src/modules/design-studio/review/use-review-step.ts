import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// The App Router synchronizes native history calls with useSearchParams.
// Stay on the same document, preserving controller, original blobs and undo.
export function useReviewStep() {
  const reviewing = useSearchParams().get("step") === "review";
  const [entered, setEntered] = useState(false);
  const wasReviewing = useRef(false);
  useEffect(() => {
    const returning = wasReviewing.current && !reviewing;
    wasReviewing.current = reviewing;
    if (!returning) return;
    // The footer is still visibility:hidden at time zero of its return transition.
    const button = document.querySelector<HTMLElement>(".ds-continue");
    const until = performance.now() + 600;
    function restore() {
      if (!button?.isConnected || document.activeElement !== document.body) return;
      if (getComputedStyle(button).visibility === "visible") button.focus({ preventScroll: true });
      else if (performance.now() < until) frame = requestAnimationFrame(restore);
    }
    let frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [reviewing]);
  const review = () => {
    if (new URL(location.href).searchParams.get("step") === "review") return;
    const url = new URL(location.href);
    url.searchParams.set("step", "review");
    setEntered(true);
    history.pushState({ onyxReview: true }, "", url);
  };
  function edit() {
    const url = new URL(location.href);
    url.searchParams.delete("step");
    // The marker survives a reload, but the live editor and its panel state
    // do not. Keep recovery on the new page instead of unloading it again.
    if (!entered || !history.state?.onyxReview) history.replaceState(null, "", url);
    else {
      window.addEventListener(
        "popstate",
        () => {
          // Keep the language chosen while reviewing.
          if (location.pathname !== url.pathname) history.replaceState(null, "", url);
        },
        { once: true },
      );
      history.back();
    }
  }
  return { reviewing, entered, review, edit };
}
