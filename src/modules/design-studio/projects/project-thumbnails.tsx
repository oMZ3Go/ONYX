import { useEffect, useState } from "react";
import Image from "next/image";
import { StudioIcon } from "../components/studio-icon";
import type { ProjectCopy } from "./project-copy";
import type { ProjectSummary } from "./project-types";

function Thumbnail({
  blob,
  title,
  unavailable,
}: {
  blob: Blob;
  title: string;
  unavailable: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!blob.size) return;
    const url = URL.createObjectURL(blob);
    const frame = requestAnimationFrame(() => setSrc(url));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  if (!blob.size || src === "")
    return (
      <span
        className="ds-project-thumb-missing"
        role="img"
        aria-label={title + " · " + unavailable}
      >
        <StudioIcon name="garmentOutline" />
        <small aria-hidden="true">{unavailable}</small>
      </span>
    );
  return src ? (
    <Image
      draggable={false}
      unoptimized
      src={src}
      alt={title}
      width={192}
      height={96}
      onError={() => setSrc("")}
    />
  ) : null;
}
export function ProjectThumbnails({
  view = "both",
  previews,
  copy,
}: {
  view?: "front" | "back" | "both";
  previews: ProjectSummary["previews"];
  copy: ProjectCopy;
}) {
  return (
    <div className="ds-project-thumbs" data-view={view}>
      {(["front", "back"] as const)
        .filter((side) => view === "both" || view === side)
        .map((side) => (
          <div key={side} className="ds-project-side">
            <Thumbnail
              blob={previews[side]}
              title={copy[side]}
              unavailable={copy.thumbnailUnavailable}
            />
            <span className="ds-project-side-label" aria-hidden="true">
              {copy[side]}
            </span>
          </div>
        ))}
    </div>
  );
}
