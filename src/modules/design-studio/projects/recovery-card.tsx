import { useId, useEffect, useState } from "react";
import { projectRepository, type DraftSummary } from "./project-repository";
import { MobileMenu } from "../components/mobile-menu";
import { StudioIcon } from "../components/studio-icon";
import type { ProjectWorkspace } from "./use-project-workspace";
import type { ProjectSummary } from "./project-types";
import { ProjectThumbnails } from "./project-thumbnails";
import { projectCopy } from "./project-copy";

export function RecoveryCard({
  item,
  actions,
  date,
  latest,
}: {
  item: DraftSummary;
  actions: ProjectWorkspace;
  date: string;
  latest: boolean;
}) {
  const { copy, session } = actions;
  const id = useId();
  const current =
    session.draftId === item.id &&
    session.draftVersion === item.version &&
    (actions.dirty || (!!item.clean && item.projectVersion === session.saved?.version));
  const linked =
    item.clean &&
    actions.items.find((p) => p.id === item.projectId && p.version === item.projectVersion);
  const saved =
    linked && linked.previews.front.size && linked.previews.back.size ? linked.previews : undefined;
  const [preview, setPreview] = useState<ProjectSummary["previews"]>();
  const [label, setLabel] = useState("");
  const images = saved ?? preview;
  const name = label || item.name;
  useEffect(() => {
    if (saved) return;
    // Only decode previews while Saved is visible. Reading never writes a draft.
    const job = new AbortController();
    async function paint() {
      const { content, summary } = await projectRepository.loadDraft(item.id);
      if (summary.version !== item.version || job.signal.aborted) return;
      if (
        !item.projectId &&
        [projectCopy.en.untitled, projectCopy.ar.untitled].includes(item.name)
      ) {
        for (const side of [content.project.sides.front, content.project.sides.back]) {
          const layer = side.objectsById[side.layerOrder.at(-1) ?? ""];
          if (!layer) continue;
          const text = (layer.kind === "text" ? layer.text : layer.name).trim();
          const letters = Array.from(text);
          if (letters.length)
            setLabel(letters.slice(0, 42).join("") + (letters.length > 42 ? "…" : ""));
          break;
        }
      }
      const { renderThumbnails } = await import("./project-render");
      const previews = await renderThumbnails(content, job.signal);
      if (!job.signal.aborted) setPreview(previews);
    }
    void paint().catch(() => {
      if (!job.signal.aborted) setPreview({ front: new Blob(), back: new Blob() });
    });
    return () => job.abort();
  }, [item.id, item.version, item.projectId, item.name, saved]);
  return (
    <article data-draft-id={item.id} className="ds-recovery-card">
      <div className="ds-recovery-meta">
        <span>{latest ? copy.latest : copy.previous}</span>
        <time dateTime={item.modified}>{date}</time>
      </div>
      <div className="ds-recovery-row">
        <div className="ds-recovery-image">
          {images ? (
            <ProjectThumbnails previews={images} copy={copy} />
          ) : (
            <StudioIcon name="garmentOutline" />
          )}
        </div>
        <div className="ds-recovery-info">
          <strong dir="auto">{name}</strong>
          <div className="ds-project-draft-actions">
            {current ? (
              <span>
                <StudioIcon name="check" />
                {copy.active}
              </span>
            ) : (
              <button type="button" disabled={!!actions.busy} onClick={() => actions.recover(item)}>
                <StudioIcon name="reset" />
                {copy.recover}
              </button>
            )}
            <MobileMenu
              id={id}
              label={copy.more + " · " + name}
              className="ds-project-more"
              align="end"
              trigger={<StudioIcon name="more" />}
              items={[
                {
                  id: "remove",
                  label: copy.remove,
                  icon: <StudioIcon name="delete" />,
                  onSelect: () => actions.manageDraft(item),
                },
              ]}
            />
          </div>
        </div>
      </div>
    </article>
  );
}
