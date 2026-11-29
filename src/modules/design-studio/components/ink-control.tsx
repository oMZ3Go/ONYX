import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { StudioCopy } from "../types";

// Source colors from the ONYX brand and Studio ink tokens. Document colors stay theme independent.
const inks = ["#f3f7fa", "#102e40", "#a8d2e6", "#8aa9ba", "#171717"];
export function Ink({
  label,
  value,
  copy,
  change,
  preview,
  swatches = false,
}: {
  label: string;
  value: string;
  copy: StudioCopy;
  change: (s: string) => void;
  preview?: (s: string) => void;
  swatches?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const input = draft ?? value;
  const valid = /^#[0-9a-f]{6}$/i.test(input);
  const finish = (next: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(next)) {
      preview?.(value);
      return;
    }
    change(next.toLowerCase());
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
    <fieldset className="ds-ink-fields">
      <legend>{label}</legend>
      <div className="ds-ink-picker">
        <input
          ref={picker}
          type="color"
          aria-label={label}
          value={valid ? input : value}
          onInput={(e) => {
            setDraft(e.currentTarget.value);
            preview?.(e.currentTarget.value);
          }}
          onBlur={(e) => {
            if (draft !== null) finish(e.currentTarget.value);
          }}
        />
        <input
          type="text"
          dir="ltr"
          spellCheck={false}
          aria-label={label + " · HEX"}
          value={input}
          aria-invalid={!valid || undefined}
          maxLength={7}
          onChange={(e) => {
            setDraft(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) preview?.(e.target.value);
          }}
          onBlur={() => {
            if (draft !== null) finish(draft);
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
      {swatches && (
        <div className="ds-ink-palette" role="group" aria-label={copy.textTools.palette}>
          {inks.map((ink) => (
            <button
              type="button"
              key={ink}
              aria-label={label + " " + ink}
              title={ink}
              aria-pressed={ink === value.toLowerCase()}
              onClick={() => finish(ink)}
            >
              <i style={{ backgroundColor: ink }} />
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
