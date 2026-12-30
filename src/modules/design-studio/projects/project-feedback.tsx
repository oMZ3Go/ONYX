import type { ProjectWorkspace } from "./use-project-workspace";
import { StudioToast, type StudioNotice } from "../components/studio-toast";

export function ProjectFeedback({
  compact,
  projects,
  onOpen,
  reviewing,
}: {
  compact: boolean;
  projects: ProjectWorkspace;
  onOpen: () => void;
  reviewing: boolean;
}) {
  const { copy, busy, notice, draftIssue, restored, noticeIssue } = projects;
  let project: StudioNotice | undefined;
  let perform: (() => void) | undefined;
  if (busy) {
    project = { tone: "progress", text: busy.split(" (")[0]!, key: "progress" };
    if (busy !== copy.saving) {
      project.action = copy.cancel;
      perform = projects.cancel;
    }
  } else if (notice) {
    project = { text: notice, tone: noticeIssue ? "error" : "success" };
    if (noticeIssue === "conflict") {
      project.action = copy.saveAs;
      perform = () => projects.save(true);
    } else if (["quota", "unavailable"].includes(noticeIssue)) {
      project.action = copy.exportShort;
      perform = () => projects.exportProject();
    } else if (projects.status === "failed") {
      project.action = copy.visit;
      perform = () => {
        projects.dismiss();
        onOpen();
      };
    }
  } else if (draftIssue) {
    project = { tone: "warning", text: copy.draftFailed, action: copy.exportShort, key: "backup" };
    perform = () => projects.exportProject();
  } else if (restored && !reviewing) {
    project = {
      tone: "info",
      text: restored === "latest" ? copy.restored : copy.fallback,
      action: copy.blank,
      key: "restored",
    };
    perform = projects.startBlank;
  }
  return (
    <StudioToast
      compact={compact}
      project={projects.prompt ? undefined : project}
      close={copy.close}
      onDismiss={projects.dismiss}
      onAction={() => perform?.()}
    />
  );
}
