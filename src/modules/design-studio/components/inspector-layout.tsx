import type { ReactNode } from "react";

export function InspectorLayout({
  section,
  tab,
  properties,
  layers,
}: {
  section?: "properties" | "layers";
  tab: string;
  properties: ReactNode;
  layers: ReactNode;
}) {
  if (section) return section === "properties" ? properties : layers;
  return (
    <div className="ds-inspector" data-tab={tab}>
      {properties}
      {layers}
    </div>
  );
}
