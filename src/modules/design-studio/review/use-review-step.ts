import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

// The App Router synchronizes native history calls with useSearchParams.
// Stay on the same document, preserving controller, original blobs and undo.
export function useReviewStep() {
  const reviewing = useSearchParams().get("step") === "review";
  const wasReviewing = useRef(false);
  useEffect(() => {
    if (wasReviewing.current && !reviewing)
      document.querySelector<HTMLElement>(".ds-continue")?.focus({ preventScroll: true });
    wasReviewing.current = reviewing;
  }, [reviewing]);
  const review = () => {
    if (new URL(location.href).searchParams.get("step") === "review") return;
    const url = new URL(location.href);
    url.searchParams.set("step", "review");
    history.pushState({ onyxReview: true }, "", url);
  };
  function edit() {
    const url = new URL(location.href);
    url.searchParams.delete("step");
    if (!history.state?.onyxReview) history.replaceState(null, "", url);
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
  return { reviewing, review, edit };
}
