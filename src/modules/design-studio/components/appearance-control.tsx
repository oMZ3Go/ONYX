import type { LocalizedStudioProps, WorkspaceTheme } from "../types";
import { StudioIcon } from "./studio-icon";
import { MobileMenu } from "./mobile-menu";

const icons = { main: "palette", light: "sun", dark: "moon" } as const;
export function AppearanceControl({
  copy,
  theme,
  onTheme,
}: Pick<LocalizedStudioProps, "copy"> & {
  theme: WorkspaceTheme;
  onTheme: (theme: WorkspaceTheme) => void;
}) {
  const labels = copy.navigation;
  return (
    <MobileMenu
      id="ds-appearance"
      className="ds-appearance-toggle"
      label={labels.appearance + " · " + labels[theme]}
      align="end"
      trigger={<StudioIcon key={theme} name={icons[theme]} data-theme-icon={icons[theme]} />}
      items={(["main", "light", "dark"] as const).map((value) => ({
        id: value,
        label: labels[value],
        icon: <StudioIcon name={icons[value]} />,
        kind: "radio",
        selected: value === theme,
        onSelect: () => onTheme(value),
      }))}
    />
  );
}
