import { useEffect, useState } from "react";
import { captureProject } from "../projects/project-types";
import { activeResources } from "../projects/active-resources";
import type { Editor } from "../editor/use-editor";
import type { Side } from "../types";
import type { ReviewIssue } from "./validation";

export interface Proof {
  urls?: Record<Side, string>;
  issues: ReviewIssue[];
  ink?: Record<Side, { layers: number; incoming: boolean }>;
}
// Size and quantity do not alter the artwork. Use a single bounded render
// session for the two faces, independent of the zoom, locale and size controls.
export function useReviewProof({ controller, catalog }: Editor) {
  const [attempt, setAttempt] = useState(0);
  const [proof, setProof] = useState<Proof>();
  useEffect(() => {
    const job = new AbortController();
    const urls: string[] = [];
    const render = async () => {
      const [{ ProjectPaint }, { renderReview }, { validateReview }] = await Promise.all([
        import("../projects/project-paint"),
        import("../projects/project-render"),
        import("./validation"),
      ]);
      job.signal.throwIfAborted();
      const content = captureProject(controller, activeResources());
      const paint = new ProjectPaint(content, job.signal);
      try {
        const ink = {
          front: { layers: 0, incoming: false },
          back: { layers: 0, incoming: false },
        };
        const issues = await validateReview(
          content,
          catalog,
          job.signal,
          paint,
          (side, incoming) => {
            if (incoming) ink[side].incoming = true;
            else ink[side].layers++;
          },
        );
        if (issues.some((i) => i.level === "error")) return { issues };
        const sides = await renderReview(content, job.signal, paint);
        job.signal.throwIfAborted();
        const url = (blob: Blob) => {
          const src = URL.createObjectURL(blob);
          urls.push(src);
          return src;
        };
        return { issues, ink, urls: { front: url(sides.front), back: url(sides.back) } };
      } finally {
        paint.dispose();
      }
    };
    void render()
      .then((result) => {
        if (!job.signal.aborted) setProof(result);
      })
      .catch((error) => {
        if (!job.signal.aborted)
          setProof({
            issues: [
              {
                level: "error",
                code:
                  error instanceof Error && /image|upload/i.test(error.message)
                    ? "asset"
                    : "reference",
              },
            ],
          });
      });
    return () => {
      job.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [controller, catalog, attempt]);
  return {
    proof,
    retry: () => {
      setProof(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
