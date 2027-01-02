import { useLayoutEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { direction } from "@/i18n/config";
import { defaultDesktopLayout, type DesktopLayout, type UpdateLayout } from "../desktop-layout";
import {
  performanceModes,
  type PerformanceMode,
  type PerformanceQuality,
} from "../performance-policy";
import { WelcomeAppearance } from "./appearance-control";
import type { WorkspaceTheme, LocalizedStudioProps } from "../types";
import { useStudioGuides } from "../use-studio-guides";
import { rotationCopy } from "../editor/rotation-copy";
import { arrangementCopy } from "./arrangement-copy";
import { LayoutPreview } from "./layout-preview";
import { StudioIcon } from "./studio-icon";
import { StudioOverlayHeading } from "./studio-overlay-heading";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import "./arrange-workspace.css";

interface Props extends LocalizedStudioProps {
  layout: DesktopLayout;
  onPreview: (value: DesktopLayout | null) => void;
  onChange: UpdateLayout;
  onClose: () => void;
  open: boolean;
  onClosed: () => void;
  onboarding: boolean;
  onStarted?: () => void;
  theme: WorkspaceTheme;
  onTheme: (theme: WorkspaceTheme) => void;
  clip: boolean;
  onClip: (clip: boolean) => void;
  performanceMode: PerformanceMode;
  performanceQuality: PerformanceQuality;
  onPerformanceMode: (mode: PerformanceMode) => void;
}

export function ArrangeWorkspace({
  layout,
  onPreview,
  onChange,
  locale,
  copy,
  onClose,
  open,
  onClosed,
  onboarding,
  onStarted,
  theme,
  onTheme,
  clip,
  onClip,
  performanceMode,
  performanceQuality,
  onPerformanceMode,
}: Props) {
  const [draft, setDraft] = useState(layout);
  const change = (next: DesktopLayout) => {
    setDraft(next);
    onPreview(next);
  };
  // Also discard a preview when the window crosses into the mobile breakpoint.
  useLayoutEffect(() => () => onPreview(null), [onPreview]);
  const [settings, setSettings] = useState(false);
  const [guides, setGuide] = useStudioGuides();
  const [initial] = useState({ guides, clip, performanceMode });
  const [dismissed, setDismissed] = useState<DesktopLayout | null>(null);
  const shown = open && !dismissed;
  const dialog = useStudioDialog(shown, () => {
    if (onboarding && dismissed) onChange(() => dismissed);
    onClosed();
  });
  const text = arrangementCopy[locale];
  const options = [
    ["smart", copy.workspace.smartAlignment, <StudioIcon key="smart" name="smartAlignment" />],
    ["rotation", rotationCopy[locale].label, <StudioIcon key="rotation" name="rotation" />],
    ["clip", copy.editor.clip, <StudioIcon key="clip" name="clip" />],
    ["outline", copy.seams.outline, <StudioIcon key="outline" name="garmentOutline" />],
    ["grid", copy.workspace.grid, <Icon key="grid" name="grid" />],
    ["snap", copy.workspace.snap, <StudioIcon key="snap" name="magnet" />],
  ] as const;
  function close(confirm = false) {
    if (confirm && onboarding) onStarted?.();
    if (!confirm || !onboarding) onPreview(null);
    if (onboarding)
      setDismissed(confirm && draft !== layout ? draft : { ...layout, followLocale: true });
    else if (confirm) {
      if (draft !== layout) onChange(() => draft);
    } else {
      // Settings preview immediately through the same controls used by the canvas.
      for (const [key] of options) {
        if (key !== "clip" && initial.guides[key] !== guides[key])
          setGuide(key, initial.guides[key]);
      }
      if (clip !== initial.clip) onClip(initial.clip);
      if (performanceMode !== initial.performanceMode) onPerformanceMode(initial.performanceMode);
    }
    onClose();
  }
  return (
    <dialog
      ref={dialog}
      id="ds-arrange-dialog"
      data-open={shown}
      inert={!shown}
      className="ds-overlay ds-arrange-dialog"
      data-onboarding={onboarding}
      aria-labelledby="ds-arrange-title"
      dir={direction(locale)}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (clickedBackdrop(event)) close();
      }}
    >
      <StudioOverlayHeading
        id="ds-arrange-title"
        title={onboarding ? text.choose : copy.arrangement.title}
        closeLabel={copy.overlayTools.closeArrange}
        onClose={() => close()}
      />
      <div className="ds-overlay-body ds-arrange-body">
        {!onboarding && (
          <div className="ds-arrange-switch" data-settings={settings}>
            <button type="button" aria-pressed={!settings} onClick={() => setSettings(false)}>
              <StudioIcon name="panel" />
              {copy.arrangement.layout}
            </button>
            <button
              type="button"
              id="ds-arrange-settings"
              aria-pressed={settings}
              onClick={() => setSettings(true)}
            >
              <StudioIcon name="workspaceTools" />
              {text.settings}
            </button>
          </div>
        )}
        <div className="ds-arrange-scroll" key={settings ? "settings" : "layout"}>
          {onboarding && <WelcomeAppearance theme={theme} copy={copy} onTheme={onTheme} />}
          {settings ? (
            <div className="ds-arrange-settings">
              {options.map(([key, label, icon]) => (
                <button
                  type="button"
                  key={key}
                  data-setting={key}
                  aria-pressed={key === "clip" ? clip : guides[key]}
                  disabled={key === "snap" && !guides.grid}
                  onClick={() => (key === "clip" ? onClip(!clip) : setGuide(key, !guides[key]))}
                >
                  {icon}
                  {label}
                  {key === "rotation" && guides.rotation && (
                    <small>{rotationCopy[locale].hint}</small>
                  )}
                  {key === "snap" && !guides.grid && <small>{text.snapHint}</small>}
                  <span aria-hidden="true" />
                </button>
              ))}
              <fieldset className="ds-performance-options" data-mode={performanceMode}>
                <legend>{text.performance}</legend>
                <div className="ds-performance-track">
                  {performanceModes.map((mode) => (
                    <label key={mode}>
                      <input
                        type="radio"
                        name="ds-performance"
                        value={mode}
                        checked={mode === performanceMode}
                        onChange={() => onPerformanceMode(mode)}
                      />
                      <span>{text[mode]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="ds-effective-quality" role="status">
                {text.effective}{" "}
                <strong key={performanceQuality}>{text[performanceQuality]}</strong>
              </div>
            </div>
          ) : (
            <LayoutPreview
              locale={locale}
              copy={copy}
              onboarding={onboarding}
              draft={draft}
              change={change}
              onPreview={onPreview}
            />
          )}
        </div>
      </div>
      <footer className="ds-overlay-footer">
        {!onboarding && (
          <>
            <button
              type="button"
              className="ds-arrange-reset"
              onClick={() => {
                change({
                  ...defaultDesktopLayout(
                    Math.max(260, Math.min(320, Math.round(window.innerWidth * 0.26))),
                    locale === "ar" ? "left" : "right",
                  ),
                  followLocale: true,
                });
                setSettings(false);
              }}
            >
              <StudioIcon name="reset" /> {copy.arrangement.reset}
            </button>
            <button type="button" onClick={() => close()}>
              {text.cancel}
            </button>
          </>
        )}
        <button
          type="button"
          className="ds-arrange-done ds-overlay-primary"
          onClick={() => close(true)}
        >
          {onboarding ? text.start : copy.arrangement.done}
          <StudioIcon name="check" />
        </button>
      </footer>
    </dialog>
  );
}
