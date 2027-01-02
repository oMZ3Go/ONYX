import type { LocalizedStudioProps, WorkspaceTheme } from "../types";
import { StudioIcon } from "./studio-icon";
import { MobileMenu } from "./mobile-menu";

const themes = ["main", "light", "dark"] as const;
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
      items={themes.map((value) => ({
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

export function WelcomeAppearance({
  copy,
  theme,
  onTheme,
  onClose,
  closeLabel,
}: Pick<LocalizedStudioProps, "copy"> & {
  closeLabel?: string;
  theme: WorkspaceTheme;
  onTheme: (value: WorkspaceTheme) => void;
  onClose?: () => void;
}) {
  const labels = copy.navigation;
  return (
    <section className="ds-welcome-appearance" role="group" aria-label={labels.appearance}>
      <strong>{labels.appearance}</strong>
      <div>
        {themes.map((value) => (
          <button
            type="button"
            key={value}
            data-palette={value}
            aria-pressed={value === theme}
            onClick={() => onTheme(value)}
          >
            <span aria-hidden="true">
              <StudioIcon name={icons[value]} />
            </span>
            {labels[value]}
          </button>
        ))}
      </div>
      {onClose && (
        <button
          type="button"
          className="ds-dismiss"
          data-tooltip={closeLabel}
          aria-label={closeLabel}
          onClick={onClose}
        >
          <StudioIcon name="closePreview" />
        </button>
      )}
    </section>
  );
}
