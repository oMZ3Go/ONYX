import { Group } from "react-konva";
import type { ReactNode } from "react";
import { registeredClip, sourceRemainderClip } from "./seam-clips";
import type { SeamFragment } from "./seam-mapping";

/** Remove transferred pixels even with the garment alpha mask switched off. */
export function SourceRemainder({
  parts,
  children,
}: {
  parts: SeamFragment[];
  children: ReactNode;
}) {
  return <Group clipFunc={() => [sourceRemainderClip(parts), "evenodd"]}>{children}</Group>;
}
export function ProjectedFragment({ part, children }: { part: SeamFragment; children: ReactNode }) {
  return (
    <>
      {part.patches.map((patch, i) => (
        <Group key={i} clipFunc={(ctx) => [registeredClip(ctx._context, patch)]}>
          <Group
            x={patch.x}
            y={patch.y}
            rotation={patch.rotation}
            skewX={patch.skewX}
            skewY={patch.skewY}
          >
            {children}
          </Group>
        </Group>
      ))}
    </>
  );
}
