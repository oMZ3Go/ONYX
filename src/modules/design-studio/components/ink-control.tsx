import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { StudioCopy } from "../types";
import { isInk, rememberInk, useRecentInks } from "./recent-inks";
import { StudioIcon } from "./studio-icon";

// Source colors from the ONYX brand and Studio ink tokens. Document colors stay theme independent.
const inks = ["#f3f7fa", "#102e40", "#a8d2e6", "#8aa9ba", "#171717"];
const creationInks = ["#000000", "#ffffff", "#8aa9ba", "#1a3651", "#a8d2e6", "#dddddd"];

function luminance(color: string) {
  const channel = (offset: number) => {
    const srgb = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

const draftNavy = "#152d3a";
const draftPaper = "#eef0f2";
const navyLuminance = luminance(draftNavy) + 0.05;
const paperLuminance = luminance(draftPaper) + 0.05;
export function contrastingInk(ink: string) {
  const level = luminance(ink) + 0.05;
  if (level / navyLuminance >= 4.5) return draftNavy;
  if (paperLuminance / level >= 4.5) return draftPaper;
  return level / 0.05 >= 4.5 ? "#000000" : "#ffffff";
}

function SwatchRow({
  colors,
  label,
  value,
  choose,
  pending = false,
}: {
  colors: readonly string[];
  label: string;
  value: string;
  choose: (value: string) => void;
  pending?: boolean;
}) {
  return (
    <div className="ds-ink-palette" role="group" aria-label={label}>
      {colors.map((color) => (
        <button
          type="button"
          key={pending ? "draft" : color}
          aria-label={label + " " + color}
          title={color}
          aria-pressed={color === value.toLowerCase()}
          onClick={() => choose(color)}
        >
          <i style={{ backgroundColor: color }}>
            {color === value.toLowerCase() && (
              <StudioIcon name="check" style={{ color: contrastingInk(color) }} />
            )}
          </i>
        </button>
      ))}
    </div>
  );
}

function RecentSwatches({
  pending,
  value,
  copy,
  choose,
}: {
  pending: string | null;
  value: string;
  copy: StudioCopy;
  choose: (color: string) => void;
}) {
  const recent = useRecentInks();
  // Keep the following action under the pointer when the first HEX commit happens on blur.
  // The pending chip previews the first edit until it is explicitly accepted.
  if (!recent.length && !pending) return null;
  const label = recent.length ? copy.textTools.recentColors : copy.textEditing.apply;
  return (
    <div className="ds-recent-inks">
      <span>{label}</span>
      <SwatchRow
        colors={recent.length ? recent : [pending!]}
        pending={!recent.length}
        label={label}
        value={value}
        choose={choose}
      />
    </div>
  );
}
export function Ink({
  label,
  value,
  copy,
  change,
  preview,
  swatches = false,
  textInk = false,
  creationPalette,
}: {
  label: string;
  value: string;
  copy: StudioCopy;
  change: (s: string) => void;
  preview?: (s: string) => void;
  swatches?: boolean;
  textInk?: boolean;
  creationPalette?: string;
}) {
  const [draft, setDraft] = useState<{ value: string; source: "hex" | "picker" } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const input = draft?.value ?? value;
  const valid = isInk(input);
  const finish = (next: string) => {
    if (!isInk(next)) {
      preview?.(value);
      return;
    }
    change(next.toLowerCase());
    rememberInk(next);
    setDraft(null);
  };
  const commitPicker = useEffectEvent((next: string) => finish(next));
  useEffect(() => {
    const field = picker.current!;
    // The native dialog sends input while sampling and change when a color is accepted.
    const accepted = () => commitPicker(field.value);
    field.addEventListener("change", accepted);
    return () => field.removeEventListener("change", accepted);
  }, []);
  return (
    <fieldset className="ds-ink-fields" data-creation={!!creationPalette}>
      <legend>{creationPalette ?? label}</legend>
      {creationPalette && !textInk && (
        <SwatchRow
          colors={creationInks}
          label={creationPalette}
          value={valid ? input : value}
          choose={finish}
        />
      )}
      <div className="ds-ink-picker">
        <label className="ds-native-color">
          {creationPalette && (
            <>
              <StudioIcon name="eyedropper" />
              <span>{copy.textTools.customColor}</span>
              <i style={{ backgroundColor: valid ? input : value }} />
            </>
          )}
          <input
            ref={picker}
            type="color"
            aria-label={label}
            value={valid ? input : value}
            onInput={(e) => {
              setDraft({ value: e.currentTarget.value, source: "picker" });
              preview?.(e.currentTarget.value);
            }}
          />
        </label>
        <input
          type="text"
          dir="ltr"
          spellCheck={false}
          aria-label={label + " · HEX"}
          value={input}
          aria-invalid={!valid || undefined}
          maxLength={7}
          onChange={(e) => {
            setDraft({ value: e.target.value, source: "hex" });
            if (isInk(e.target.value)) preview?.(e.target.value);
          }}
          onBlur={() => {
            if (draft?.source === "hex") finish(draft.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              finish(input);
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              setDraft(null);
              preview?.(value);
            }
          }}
        />
      </div>
      {!valid && <small role="status">{copy.textTools.invalidColor}</small>}
      {(creationPalette || textInk) && (
        <RecentSwatches
          pending={draft?.source === "hex" && valid ? input : null}
          value={valid ? input : value}
          copy={copy}
          choose={finish}
        />
      )}
      {swatches && <SwatchRow colors={inks} label={label} value={value} choose={finish} />}
    </fieldset>
  );
}
