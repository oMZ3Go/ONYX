import { Icon } from "@/components/icon";
import type { LibrarySection, LocalizedStudioProps, Panel } from "../types";
import { MobileMenu } from "./mobile-menu";
import { StudioIcon } from "./studio-icon";

export type MobileTab = LibrarySection | "home" | "properties" | "layers";
const libraryTabs = ["artwork", "upload", "text", "shapes", "saved"] as const;
const inspectorTabs = ["properties", "layers"] as const;

export function mobileTabLabel(tab: MobileTab, copy: LocalizedStudioProps["copy"]) {
  if (tab === "home") return copy.library.title;
  if (tab === "properties") return copy.arrangement.properties;
  if (tab === "layers") return copy.layers.title;
  return copy.tools[tab];
}

export function MobileTabIcon({ tab }: { tab: MobileTab }) {
  switch (tab) {
    case "home":
      return <StudioIcon name="folder" />;
    case "artwork":
      return <Icon name="image" />;
    case "text":
      return <Icon name="text" />;
    case "properties":
      return <Icon name="adjustments" />;
    case "saved":
      return <StudioIcon name="bookmark" />;
    default:
      return <StudioIcon name={tab} />;
  }
}

export function MobileTabMenu({
  group,
  selected,
  copy,
  onSelect,
}: {
  group: Exclude<Panel, null> | "all";
  selected: MobileTab | null;
  copy: LocalizedStudioProps["copy"];
  onSelect: (tab: MobileTab) => void;
}) {
  const library = group === "library";
  const title =
    group === "all" && selected
      ? mobileTabLabel(selected, copy)
      : library
        ? copy.library.title
        : copy.properties.title;
  const tabs =
    group === "all" ? [...libraryTabs, ...inspectorTabs] : library ? libraryTabs : inspectorTabs;
  return (
    <MobileMenu
      id={group === "all" ? "ds-sheet-tabs" : `ds-toggle-${group}`}
      label={title}
      className={group === "all" ? "ds-sheet-tab-selector" : "ds-upper-trigger"}
      trigger={
        <>
          {group === "all" && selected ? (
            <MobileTabIcon tab={selected} />
          ) : library ? (
            <StudioIcon name="folder" />
          ) : (
            <Icon name="adjustments" />
          )}
          <span>{title}</span>
          <StudioIcon name="chevron" className="ds-menu-chevron" />
        </>
      }
      items={tabs.map((tab) => ({
        id: tab,
        label: mobileTabLabel(tab, copy),
        icon: <MobileTabIcon tab={tab} />,
        selected: selected === tab,
        kind: "radio",
        separatorBefore: group === "all" && tab === "properties",
        onSelect: () => onSelect(tab),
      }))}
    />
  );
}
