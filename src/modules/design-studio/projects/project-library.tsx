import { destination } from "../rabbit/guide";
import { focusDialogButton } from "../components/use-studio-dialog";
import { useId, useRef, useLayoutEffect } from "react";
import { MobileMenu } from "../components/mobile-menu";
import { StudioIcon } from "../components/studio-icon";
import type { ProjectWorkspace } from "./use-project-workspace";
import type { ProjectSummary } from "./project-types";
import { RecoveryCard } from "./recovery-card";
import { ProjectThumbnails } from "./project-thumbnails";
import "./project-ui.css";

function Card({
  item,
  actions,
  date,
}: {
  item: ProjectSummary;
  actions: ProjectWorkspace;
  date: string;
}) {
  const { copy } = actions;
  const menuId = useId();
  const card = useRef<HTMLElement>(null);
  async function afterDelete() {
    const node = card.current;
    if (!node || !node.isConnected) return;
    const neighbour = node.nextElementSibling ?? node.previousElementSibling;
    const destination =
      neighbour?.querySelector<HTMLButtonElement>(".ds-project-open") ??
      node
        .closest(".ds-project-collection")
        ?.querySelector<HTMLButtonElement>(".ds-project-section-title button");
    if (node.contains(document.activeElement) || document.activeElement === document.body)
      destination?.focus({ preventScroll: true });
    node.inert = true;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      await node.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.97)" }], {
        duration: 140,
        easing: "ease-in",
        fill: "forwards",
      }).finished;
  }
  return (
    <article ref={card} className="ds-project-card" data-project-id={item.id}>
      <ProjectThumbnails previews={item.previews} copy={copy} />
      <div className="ds-project-card-info">
        <strong dir="auto">{item.name}</strong>
        <time dateTime={item.modified} data-tooltip={copy.modified + " · " + date}>
          <StudioIcon name="modified" />
          <span className="ds-accessible-help">{copy.modified} · </span>
          {date}
        </time>
        <div className="ds-project-card-actions">
          <button
            type="button"
            className="ds-project-open"
            aria-label={copy.open + " · " + item.name}
            onClick={() => actions.open(item)}
          >
            {copy.open}
            <StudioIcon name="chevron" className="directional" />
          </button>
          <MobileMenu
            id={menuId}
            label={copy.more + " · " + item.name}
            className="ds-project-more"
            align="end"
            trigger={<StudioIcon name="more" />}
            items={[
              {
                id: "rename",
                label: copy.rename,
                icon: <StudioIcon name="editText" />,
                onSelect: () => actions.manage(item, "rename"),
              },
              {
                id: "duplicate",
                label: copy.duplicate,
                icon: <StudioIcon name="duplicate" />,
                onSelect: () => actions.manage(item, "duplicate"),
              },
              {
                id: "export",
                label: copy.export,
                icon: <StudioIcon name="download" />,
                onSelect: () => actions.exportProject(item),
              },
              {
                id: "remove",
                label: copy.remove,
                separatorBefore: true,
                icon: <StudioIcon name="delete" />,
                onSelect: () => actions.manage(item, "remove", afterDelete),
              },
            ]}
          />
        </div>
      </div>
    </article>
  );
}

export function ProjectLibrary({ actions, locale }: { actions: ProjectWorkspace; locale: string }) {
  if (actions.practice) {
    const ar = locale === "ar",
      { saved, archive, act } = actions.practice;
    return (
      <section className="ds-practice-shelf ds-project-library">
        <h3>{ar ? "نسخة التدريب" : "Practice copy"}</h3>
        <p>
          {ar
            ? "هذه الملفات مؤقتة وتختفي عند مغادرة التدريب."
            : "These files live in memory until you leave practice."}
        </p>
        <button type="button" onClick={() => act("save")}>
          {ar ? "حفظ نسخة" : "Save a copy"}
        </button>
        <button type="button" data-practice-open disabled={!saved} onClick={() => act("open")}>
          {ar ? "فتح النسخة" : "Open copy"}
        </button>
        <button type="button" data-practice-export disabled={!saved} onClick={() => act("export")}>
          {ar ? "تصدير للتدريب" : "Export practice .ox"}
        </button>
        <button
          type="button"
          data-practice-import
          disabled={!archive}
          onClick={() => act("import")}
        >
          {ar ? "استيراد نسخة التدريب" : "Import practice .ox"}
        </button>
        <button
          type="button"
          data-practice-recovery
          disabled={!saved}
          onClick={() => act("recovery")}
        >
          {ar ? "استعادة النسخة" : "Restore copy"}
        </button>
      </section>
    );
  }
  return <SavedLibrary actions={actions} locale={locale} />;
}
function SavedLibrary({ actions, locale }: { actions: ProjectWorkspace; locale: string }) {
  const { copy, items, drafts, listState, session, status, busy } = actions;
  const input = useRef<HTMLInputElement>(null);
  const title = useId();
  const collection = useRef<HTMLElement>(null);
  const positions = useRef(new Map<string, { x: number; y: number; name: string }>());
  useLayoutEffect(() => {
    const shelf = collection.current;
    if (!shelf) return;
    const next = new Map<string, { x: number; y: number; name: string }>();
    const animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const entries = [...shelf.querySelectorAll<HTMLElement>(".ds-project-card")].map((node) => ({
      node,
      id: node.dataset.projectId!,
      x: node.offsetLeft,
      y: node.offsetTop,
      name: node.querySelector("strong")?.textContent ?? "",
    }));
    for (const { node, id, x, y, name } of entries) {
      next.set(id, { x, y, name });
      const previous = positions.current.get(id);
      if (!animate || !previous) continue;
      const dx = previous.x - x,
        dy = previous.y - y;
      if (dx || dy)
        node.animate(
          [{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }],
          { duration: 200, easing: "ease-out" },
        );
      if (previous.name !== name)
        node.querySelector("strong")?.animate(
          [
            { opacity: 0, transform: "translateY(4px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 160 },
        );
    }
    positions.current = next;
  }, [items]);
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const date = (iso: string) =>
    Number.isFinite(Date.parse(iso)) ? formatter.format(new Date(iso)) : "—";
  const stateLabel = {
    notSaved: copy.newBadge,
    unsaved: copy.unsavedBadge,
    saving: copy.saving,
    saved: copy.savedBadge,
    failed: copy.statusFailed,
  }[status];
  return (
    <div
      className="ds-project-library"
      onClickCapture={focusDialogButton}
      aria-label={copy.library}
    >
      <section className="ds-project-current" aria-label={copy.workingDesign}>
        <span className="ds-project-mark">
          <StudioIcon name="garmentOutline" />
        </span>
        <div className="ds-project-current-info">
          <span>{copy.workingDesign}</span>
          <strong dir="auto">{session.name || copy.untitled}</strong>
          <span className="ds-project-state" data-state={status}>
            <i aria-hidden="true" />
            {stateLabel}
          </span>
        </div>
        <div className="ds-project-tools ds-project-save-actions">
          <button
            type="button"
            className="ds-project-primary"
            ref={destination("saved")}
            aria-label={copy.save}
            onClick={() => actions.save()}
            disabled={!!busy}
          >
            <StudioIcon name="bookmark" />
            {copy.saveShort}
          </button>
          <button type="button" onClick={() => actions.save(true)} disabled={!!busy}>
            <StudioIcon name="duplicate" />
            {copy.saveAs}
          </button>
        </div>
      </section>
      <section
        ref={collection}
        className="ds-project-collection"
        aria-labelledby={title}
        aria-busy={listState === "loading"}
      >
        <header className="ds-project-section-title">
          <h3 id={title}>
            <StudioIcon name="folder" />
            {copy.deviceLibrary}
          </h3>
          <button
            type="button"
            aria-label={copy.create}
            data-tooltip={copy.create}
            onClick={actions.fresh}
          >
            <StudioIcon name="plus" />
          </button>
        </header>
        {listState === "loading" ? (
          <p className="ds-project-message" role="status">
            <StudioIcon name="modified" />
            {copy.load}
          </p>
        ) : listState === "error" ? (
          <div className="ds-project-message">
            <StudioIcon name="notice" />
            <p role="alert">{copy.unavailable}</p>
            <button type="button" onClick={actions.retry}>
              {copy.retry}
            </button>
          </div>
        ) : items.length ? (
          <div className="ds-project-cards">
            {items.map((item) => (
              <Card key={item.id} item={item} actions={actions} date={date(item.modified)} />
            ))}
          </div>
        ) : (
          <div className="ds-project-empty">
            <span className="ds-project-mark">
              <StudioIcon name="folder" />
            </span>
            <strong>{copy.emptyTitle}</strong>
            <p>{copy.empty}</p>
          </div>
        )}
      </section>
      {listState === "ready" && !!drafts.length && (
        <section className="ds-project-drafts">
          <h3>
            <StudioIcon name="reset" />
            {copy.drafts}
          </h3>
          {drafts.map((d, index) => (
            <RecoveryCard
              key={d.id + ":" + d.version}
              item={d}
              latest={index === 0}
              actions={actions}
              date={date(d.modified)}
            />
          ))}
        </section>
      )}
      <section className="ds-project-transfer">
        <h3>
          <StudioIcon name="file" />
          {copy.portableFiles}
        </h3>
        <p className="ds-project-note">{copy.portable}</p>
        <div className="ds-project-tools">
          <button
            type="button"
            aria-label={copy.export}
            onClick={() => actions.exportProject()}
            disabled={!!busy}
          >
            <StudioIcon name="download" />
            {copy.exportShort}
          </button>
          <button
            type="button"
            aria-label={copy.import}
            onClick={() => input.current?.click()}
            disabled={!!busy}
          >
            <StudioIcon name="upload" />
            {copy.importShort}
          </button>
        </div>
        <input
          hidden
          type="file"
          ref={input}
          aria-label={copy.import}
          accept=".ox"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) actions.importProject(file);
          }}
        />
      </section>
      <p className="ds-project-footnote">
        <StudioIcon name="device" />
        {copy.localStorageHint}
      </p>
    </div>
  );
}
