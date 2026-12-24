import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { WorkspaceState } from "../types";

export function InspectorLayout({
  compact,
  section,
  tab,
  properties,
  footer,
  layers,
}: {
  compact: boolean;
  section?: "properties" | "layers";
  tab: WorkspaceState["inspectorTab"];
  properties: ReactNode;
  footer: ReactNode;
  layers: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const positions = useRef({ element: 0, garment: 0, layers: 0, placement: 0 });
  useLayoutEffect(() => {
    if (compact && scroller.current) scroller.current.scrollTop = positions.current[tab];
  }, [compact, tab]);
  if (section) return section === "properties" ? properties : layers;
  return (
    <>
      <div
        className="ds-inspector"
        data-tab={tab}
        ref={scroller}
        onScroll={(event) => {
          if (compact) positions.current[tab] = event.currentTarget.scrollTop;
        }}
      >
        {properties}
        {layers}
      </div>
      {footer}
    </>
  );
}
