import { useState } from "react";
import type { ProjectWorkspace } from "./use-project-workspace";
import { StudioToast, type StudioNotice } from "../components/studio-toast";

export function ProjectFeedback({
  compact,
  projects,
  onOpen,
}: {
  compact: boolean;
  projects: ProjectWorkspace;
  onOpen: () => void;
}) {
  const { copy, busy, notice, draftIssue } = projects;
  const [dismissed, setDismissed] = useState("");
  const recovery =
    projects.status === "notSaved" &&
    projects.drafts.some((d) => d.id !== projects.session.draftId);
  const warning =
    draftIssue === "full"
      ? copy.draftFull
      : draftIssue
        ? copy.draftFailed
        : recovery
          ? copy.recoverAvailable
          : "";
  const warningText = dismissed === warning ? "" : warning;
  const text = busy ? busy.split(" (")[0]! : notice || warningText;
  const tone = busy
    ? "progress"
    : notice && projects.noticeIssue
      ? "error"
      : !notice && warningText
        ? "warning"
        : "success";
  let action: string | undefined;
  let perform: (() => void) | undefined;
  if (busy) {
    if (busy !== copy.saving) {
      action = copy.cancel;
      perform = projects.cancel;
    }
  } else if (notice && projects.noticeIssue === "conflict") {
    action = copy.saveAs;
    perform = () => void projects.save(true);
  } else if (notice && ["quota", "unavailable"].includes(projects.noticeIssue)) {
    action = copy.exportShort;
    perform = () => void projects.exportProject();
  } else if (warningText || projects.status === "failed") {
    action = copy.visit;
    perform = () => {
      onOpen();
      setDismissed(warning);
      projects.dismiss();
    };
  }
  const project: StudioNotice | undefined =
    text && !projects.prompt
      ? { text, tone, action, key: "project:" + tone + ":" + text }
      : undefined;
  return (
    <StudioToast
      compact={compact}
      project={project}
      close={copy.close}
      onDismiss={() => {
        setDismissed(warning);
        projects.dismiss();
      }}
      onAction={() => perform?.()}
    />
  );
}
