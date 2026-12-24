import type { ComponentPropsWithoutRef } from "react";
import { StudioIcon } from "./studio-icon";

type Props = Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  compact?: boolean;
  busy?: boolean;
};

/** Keep the insertion action distinct from inspection and preview. */
export function AddButton({ className, compact, busy, disabled, children, ...props }: Props) {
  return (
    <button
      type="button"
      className={`ds-create-action ${className ?? ""}`}
      data-compact={compact || undefined}
      aria-busy={busy || undefined}
      disabled={busy || disabled}
      {...props}
    >
      <StudioIcon name="plus" />
      {children}
    </button>
  );
}
