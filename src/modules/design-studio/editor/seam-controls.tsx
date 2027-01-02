import { wrapToolsAvailable } from "./availability";
import { StudioIcon } from "../components/studio-icon";
import { garmentPartCopy } from "../components/garment-part-copy";
import { hasPartOnSide } from "./garment-parts";
import { useId } from "react";
import { currentWrapMapping, type DesignObject } from "./document";
import type { LocalizedStudioProps, Side } from "../types";
import type { Editor } from "./use-editor";
import {
  hasSeamRegistration,
  otherSide,
  exceedsEdgeProfile,
  seamScene,
  type SeamFragment,
} from "./seam-mapping";
import { polygonArea } from "./edge-profile";
import { vectorName } from "./vector-catalog";
import { SurfaceHits } from "./decoration-surface";
import "./seam-controls.css";

type Props = { editor: Editor } & LocalizedStudioProps;
export function SeamWrapControl({
  editor,
  copy,
  locale,
  object,
}: Props & { object: DesignObject | undefined }) {
  if (!wrapToolsAvailable || !object || !hasSeamRegistration(editor.state.project)) return null;
  const { state } = editor;
  const canContinue =
    !object.garmentPart || hasPartOnSide(object.garmentPart, otherSide(state.activeSide));
  const legacy = object.seamWrap && object.seamWrap.mapping !== currentWrapMapping;
  const limited =
    object.visible &&
    !object.garmentPart &&
    object.seamWrap &&
    !legacy &&
    exceedsEdgeProfile(
      state.activeSide,
      state.transient[object.id] ?? object.transform,
      seamScene(state.project, state.activeSide, state.transient).outgoing.get(object.id) ?? [],
    );
  return (
    <fieldset className="ds-element-group ds-seam-control">
      <legend>
        <StudioIcon name="seamWrap" />
        {copy.seams.title}
      </legend>
      <label>
        <input
          type="checkbox"
          checked={Boolean(object.seamWrap)}
          disabled={object.locked || !object.visible || !canContinue}
          onChange={(event) => editor.controller.setSeamWrap(event.target.checked)}
        />
        {object.garmentPart ? garmentPartCopy[locale].continuePart : copy.seams.toggle}
      </label>
      <p>
        {!canContinue
          ? garmentPartCopy[locale].localOnly
          : object.garmentPart
            ? garmentPartCopy[locale].continuationHint
            : legacy
              ? copy.seams.legacy
              : copy.seams.hint}
      </p>
      {limited && <p className="ds-edge-limit">{copy.seams.limit}</p>}
    </fieldset>
  );
}
function sourceName(part: SeamFragment, { copy, locale, editor }: Props) {
  const obj = part.object;
  const name = obj.customName
    ? obj.name
    : obj.kind === "artwork"
      ? (editor.catalog.artworks.find((a) => a.id === obj.artwork.id)?.name[locale] ?? obj.name)
      : obj.kind === "shape" || obj.kind === "sticker"
        ? vectorName(obj, locale)
        : obj.name;
  return [copy.seams.edit, copy.workspace[part.sourceSide], name].join(" · ");
}
function selectSource(editor: Editor, side: Side, id: string) {
  if (editor.state.view !== "both") editor.controller.setView(side);
  editor.controller.select(side, [id]);
}
export function FragmentHits({
  parts,
  side,
  ...props
}: Props & { parts: SeamFragment[]; side: Side }) {
  const bySource = new Map<string, SeamFragment[]>();
  for (const part of parts) {
    const group = bySource.get(part.object.id) ?? [];
    group.push(part);
    bySource.set(part.object.id, group);
  }
  return (
    <>
      {[...bySource.values()].map((p) => {
        const { id, garmentPart } = p[0]!.object;
        const hit = <FragmentHit key={id} parts={p} side={side} {...props} />;
        return garmentPart ? (
          <SurfaceHits key={id} side={side} part={garmentPart} vector clipped>
            {hit}
          </SurfaceHits>
        ) : (
          hit
        );
      })}
    </>
  );
}
function FragmentHit({ parts, side, ...props }: Props & { parts: SeamFragment[]; side: Side }) {
  const clipId = useId();
  const ranked = parts
    .map((part) => ({ part, rings: part.patches.flatMap((p) => p.target) }))
    .map((group) => ({
      ...group,
      area: group.rings.reduce((sum, r) => sum + Math.abs(polygonArea(r)), 0),
    }))
    .sort((a, b) => b.area - a.area);
  const part = ranked[0]!.part;
  const rings = ranked.flatMap((g) => g.rings);
  const points = rings.flat();
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  const space = props.editor.state.project.sides[side].space;
  const pct = (n: number) => n * 100 + "%";
  const polygons = rings
    .map(
      (ring) =>
        "M" +
        ring.map((p) => ((p.x - x) / w).toFixed(5) + " " + ((p.y - y) / h).toFixed(5)).join("L") +
        "Z",
    )
    .join("");
  const label = sourceName(part, props);
  return (
    <>
      <svg className="ds-edge-clip-def" aria-hidden="true" width="0" height="0">
        <defs>
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            <path d={polygons} />
          </clipPath>
        </defs>
      </svg>
      <button
        type="button"
        className="ds-seam-hit"
        data-seam-source={part.object.id}
        data-seam-edge={part.sourceEdge}
        data-seam-edges={ranked.map((g) => g.part.sourceEdge).join(" ")}
        aria-label={label}
        data-tooltip={label}
        style={{
          left: pct(x / space.width),
          top: pct(y / space.height),
          width: pct(w / space.width),
          height: pct(h / space.height),
          clipPath: "url(#" + clipId + ")",
        }}
        onClick={() => selectSource(props.editor, part.sourceSide, part.object.id)}
      />
    </>
  );
}
export function LinkedLayers({ parts, ...props }: Props & { parts: SeamFragment[] }) {
  const sources = [...new Map(parts.map((p) => [p.object.id, p])).values()].reverse();
  if (!sources.length) return null;
  return (
    <div className="ds-linked-layers" role="group" aria-label={props.copy.seams.linked}>
      <span>{props.copy.seams.linked}</span>
      {sources.map((part) => (
        <button
          type="button"
          key={part.object.id}
          onClick={() => selectSource(props.editor, part.sourceSide, part.object.id)}
        >
          <StudioIcon name="seamWrap" />
          {sourceName(part, props)}
        </button>
      ))}
    </div>
  );
}
