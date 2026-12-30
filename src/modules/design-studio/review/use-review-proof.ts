import type { HoodView } from "../editor/hood-view";
import { useEffect, useState } from "react";
import { captureProject } from "../projects/project-types";
import { activeResources } from "../projects/active-resources";
import type { Editor } from "../editor/use-editor";
import { logicalRegion, type Region } from "../editor/garment-parts";
import type { Side } from "../types";
import type { ReviewIssue } from "./validation";

export interface Proof {
  inspectBack?: (mode: Exclude<HoodView, "natural">) => Promise<string>;
  urls?: Record<Side, string>;
  issues: ReviewIssue[];
  ink?: Record<Side, { layers: number; incoming: boolean; parts: Region[] }>;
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
      const [{ ProjectPaint }, { renderReview, inspectBack }, { validateReview }] =
        await Promise.all([
          import("../projects/project-paint"),
          import("../projects/project-render"),
          import("./validation"),
        ]);
      job.signal.throwIfAborted();
      const content = captureProject(controller, activeResources());
      const paint = new ProjectPaint(content, job.signal);
      try {
        const ink: NonNullable<Proof["ink"]> = {
          front: { layers: 0, incoming: false, parts: [] },
          back: { layers: 0, incoming: false, parts: [] },
        };
        const issues = await validateReview(
          content,
          catalog,
          job.signal,
          paint,
          (side, incoming, part) => {
            if (part) ink[side].parts.push(logicalRegion(part));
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
        const cache = new Map<string, Promise<string>>();
        const workingView = (mode: Exclude<HoodView, "natural">) => {
          const cached = cache.get(mode);
          if (cached) return cached;
          const ready = inspectBack(content, job.signal, mode)
            .then((blob) => {
              job.signal.throwIfAborted();
              return url(blob);
            })
            .catch((error) => {
              cache.delete(mode);
              throw error;
            });
          cache.set(mode, ready);
          return ready;
        };
        return {
          issues,
          ink,
          inspectBack: workingView,
          urls: { front: url(sides.front), back: url(sides.back) },
        };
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
