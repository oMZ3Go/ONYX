import { useId, useRef, useState } from "react";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { useStudioDialog, clickedBackdrop } from "../components/use-studio-dialog";
import type { ProjectCopy } from "./project-copy";
import { StudioIcon } from "../components/studio-icon";
import { ProjectThumbnails } from "./project-thumbnails";
import type { ProjectSummary } from "./project-types";

export interface ProjectQuestion {
  title: string;
  detail: string;
  confirm: string;
  defaultName?: string;
  secondary?: string;
  context?: {
    name: string;
    caption: string;
    state?: string;
    view?: "front" | "back" | "both";
    previews?: ProjectSummary["previews"];
  };
  storage?: boolean;
  destructive?: boolean;
}
export type ProjectAnswer = { action: "confirm" | "secondary" | "cancel"; name: string };

export function ProjectDialog({
  question,
  copy,
  answer,
}: {
  question: ProjectQuestion;
  copy: ProjectCopy;
  answer: (result: ProjectAnswer) => void;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(question.defaultName ?? "");
  const [decision, setDecision] = useState<ProjectAnswer | null>(null);
  const [invalid, setInvalid] = useState(false);
  const dialog = useStudioDialog(!decision, () => {
    if (decision) answer(decision);
  });
  const close = () => setDecision({ action: "cancel", name: "" });
  return (
    <dialog
      ref={dialog}
      className="ds-overlay ds-project-dialog"
      data-open={!decision}
      data-destructive={question.destructive || undefined}
      inert={!!decision}
      aria-labelledby={id}
      aria-describedby={id + "-hint"}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (clickedBackdrop(e)) close();
      }}
    >
      <StudioOverlayHeading
        id={id}
        title={question.title}
        icon={question.destructive ? "delete" : question.storage ? "bookmark" : "folder"}
        closeLabel={copy.close}
        onClose={close}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value = name.trim();
          if (
            question.defaultName !== undefined &&
            (!value || value.length > 120 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value))
          ) {
            setInvalid(true);
            field.current?.focus();
            return;
          }
          setDecision({ action: "confirm", name: value });
        }}
      >
        <div className="ds-project-dialog-body">
          {question.context && (
            <div className="ds-project-dialog-context" data-view={question.context.view}>
              {question.context.previews ? (
                <ProjectThumbnails
                  view={question.context.view}
                  previews={question.context.previews}
                  copy={copy}
                />
              ) : (
                <span className="ds-project-mark">
                  <StudioIcon name="garmentOutline" />
                </span>
              )}
              <div>
                <small>{question.context.caption}</small>
                <strong dir="auto">{question.context.name}</strong>
                {question.context.state && <small>{question.context.state}</small>}
              </div>
            </div>
          )}
          <p
            id={id + "-hint"}
            className={question.storage ? "ds-accessible-help" : undefined}
            dir="auto"
          >
            {question.detail}
          </p>
          {question.defaultName !== undefined && (
            <label>
              {copy.name}
              <input
                ref={field}
                autoFocus
                type="text"
                dir="auto"
                value={name}
                maxLength={120}
                aria-invalid={invalid}
                aria-describedby={invalid ? id + "-error" : undefined}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  setName(e.target.value);
                  setInvalid(false);
                }}
              />
            </label>
          )}
          {question.defaultName !== undefined && (
            <p id={id + "-error"} role="alert">
              {invalid ? copy.nameInvalid : ""}
            </p>
          )}
          {question.storage && (
            <div className="ds-project-destination">
              <StudioIcon name="device" />
              <div>
                <strong>{copy.localCaption}</strong>
                <p>{copy.backupHint}</p>
              </div>
            </div>
          )}
        </div>
        <footer className="ds-project-dialog-actions">
          <button type="button" onClick={close}>
            <StudioIcon name="closePreview" />
            {copy.cancel}
          </button>
          {question.secondary && (
            <button type="button" onClick={() => setDecision({ action: "secondary", name: "" })}>
              {question.secondary}
            </button>
          )}
          <button type="submit" className="ds-overlay-primary">
            <StudioIcon
              name={question.destructive ? "delete" : question.storage ? "bookmark" : "check"}
            />
            {question.confirm}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
