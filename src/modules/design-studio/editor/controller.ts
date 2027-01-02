import { type HoodView, hoodVisibility, hoodTarget, isHood, transferPlacement } from "./hood-view";
import type { Side, StudioCatalog, ViewMode } from "../types";
import {
  currentWrapMapping,
  documentNumberLimit,
  type AssetRecord,
  type DesignObject,
  type EditorProject,
  type SideDocument,
  type SizeLine,
  type Transform,
  type TextObject,
} from "./document";
import { checkedText, textFields, textSettings, textLimits, type TextSettings } from "./text-model";
import { stretchedSize, stretchTextEdge } from "./text-stretch";
import { shapeCatalog, stickerDefinition, type ShapeType } from "./vector-catalog";
import {
  defaultShape,
  defaultSticker,
  validateShapeData,
  validateStickerData,
  vectorLimits,
  type ShapeObject,
  type ShapeCreationPaint,
  type StickerObject,
  type ShapePatch,
} from "./vector-model";
import { fontManifest, textFontReady } from "./text-fonts";
import { availableTextLayout, layoutText } from "./text-layout";
import { documentLimits, parseEditorProject } from "./validation";
import { catalogAsset, resolvePlacementProduct } from "./catalog-assets";
import { UploadRepository } from "./upload-repository";
import { originalDraft, type ImageDraft } from "./image-model";
import { apply, objectToDocument } from "./coordinates";
import type { RotationPreview } from "./rotation";
import { hasSeamRegistration, otherSide } from "./seam-mapping";
import { garmentPartAnchor } from "./vector-hoodie";
import { correspondingPlacement, reflectPlacement } from "./garment-placement";
import {
  hasPartOnSide,
  hoodieColors,
  mirroredPart,
  vectorRegistration,
  type GarmentPart,
  type HoodieColor,
} from "./garment-parts";
import { garmentCenter } from "../grid";
import { isQuantity, reviewQuantity, reviewSizes } from "../review/sizes";

export const HISTORY_LIMIT = 100;
const HISTORY_BYTES = 8 * 1024 * 1024;
type Transforms = Readonly<Record<string, Transform>>;
type Entry = {
  side: Side;
  before: SideDocument;
  transfer?: { before: SideDocument; after: SideDocument };
  after: SideDocument;
  assetsBefore: EditorProject["assets"];
  assetsAfter: EditorProject["assets"];
  fontsBefore: EditorProject["fonts"];
  fontsAfter: EditorProject["fonts"];
  garmentBefore: EditorProject["garment"];
  garmentAfter: EditorProject["garment"];
  bytes: number;
};
export interface EditorState {
  project: EditorProject;
  activeSide: Side;
  view: ViewMode;
  hoodView: HoodView;
  clipGarment: boolean;
  linkDimensions: boolean;
  textResize: "frame" | "stretch";
  selection: Record<Side, readonly string[]>;
  transient: Transforms;
  transientText: Readonly<Record<string, TextObject>>;
  rotationPreview?: RotationPreview;
  editingText: { side: Side; id: string } | null;
  textAppearance: { id: string; fill?: string; strokeInk?: string; shadowInk?: string } | null;
  vectorPreview: ShapeObject | StickerObject | null;
  undoCount: number;
  redoCount: number;
}
export const angle = (value: number) => ((((value + 180) % 360) + 360) % 360) - 180;
export function bounds(transforms: readonly Transform[]) {
  const points = transforms.flatMap((t) =>
    [-0.5, 0.5].flatMap((x) => [-0.5, 0.5].map((y) => apply(objectToDocument(t), { x, y }))),
  );
  const left = Math.min(...points.map((p) => p.x)),
    right = Math.max(...points.map((p) => p.x));
  const top = Math.min(...points.map((p) => p.y)),
    bottom = Math.max(...points.map((p) => p.y));
  return {
    left,
    right,
    top,
    bottom,
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
}

/** Canonical commands only. No React, canvas nodes, image bytes, camera or persistence. */
export class EditorController {
  private state: EditorState;
  private listeners = new Set<() => void>();
  private past: Entry[] = [];
  private future: Entry[] = [];
  readonly uploads = new UploadRepository((id) => {
    const uses = (side: SideDocument) =>
      Object.values(side.objectsById).some(
        (object) =>
          (object.kind === "image" || object.kind === "artwork") &&
          (object.assetId === id || object.sourceAssetId === id),
      );
    return (
      uses(this.state.project.sides.front) ||
      uses(this.state.project.sides.back) ||
      [...this.past, ...this.future].some((entry) => uses(entry.before) || uses(entry.after))
    );
  });
  private gestureSequence = 0;
  private gesture: {
    id: number;
    side: Side;
    revision: number;
    before: Transforms;
    shapeId?: string;
  } | null = null;
  constructor(
    project: EditorProject,
    private catalog: StudioCatalog,
    private now = () => new Date().toISOString(),
    private newId = () => crypto.randomUUID(),
  ) {
    this.state = {
      project: parseEditorProject(project),
      activeSide: "back",
      view: "back",
      hoodView: "natural",
      clipGarment: true,
      linkDimensions: true,
      textResize: "frame",
      selection: { front: [], back: [] },
      transient: {},
      transientText: {},
      editingText: null,
      textAppearance: null,
      vectorPreview: null,
      undoCount: 0,
      redoCount: 0,
    };
  }
  getSnapshot = () => this.state;
  setProjectIdentity(id: string, createdAt: string) {
    if (this.state.project.id !== id || this.state.project.createdAt !== createdAt) {
      const updatedAt =
        this.state.project.updatedAt < createdAt ? createdAt : this.state.project.updatedAt;
      this.emit({ project: { ...this.state.project, id, createdAt, updatedAt } });
    }
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private epoch = 0;
  get actionEpoch() {
    return this.epoch;
  }
  private emit(patch: Partial<EditorState>) {
    if (
      patch.project ||
      patch.selection ||
      patch.activeSide ||
      patch.view ||
      patch.editingText !== undefined
    )
      this.epoch++;
    this.state = {
      ...this.state,
      ...patch,
      ...(patch.project || patch.selection || patch.activeSide || patch.view
        ? { vectorPreview: null }
        : {}),
      undoCount: this.past.length,
      redoCount: this.future.length,
    };
    if (patch.project) this.uploads.collect();
    this.listeners.forEach((listener) => listener());
  }
  select(side: Side, ids: readonly string[], additive = false) {
    this.cancel();
    const current = this.state.selection[side];
    const next = additive
      ? [...current.filter((id) => !ids.includes(id)), ...ids.filter((id) => !current.includes(id))]
      : [...ids];
    this.emit({
      activeSide: side,
      editingText: null,
      textAppearance: null,
      selection: {
        ...this.state.selection,
        [side]: [...new Set(next)].filter((id) => this.state.project.sides[side].objectsById[id]),
      },
    });
  }
  setView(view: ViewMode) {
    this.cancel();
    this.emit({
      view,
      activeSide: view === "both" ? this.state.activeSide : view,
      editingText: null,
      textAppearance: null,
    });
  }
  setSide(side: Side) {
    this.cancel();
    this.emit({ activeSide: side, editingText: null, textAppearance: null });
  }
  setHoodView(stored: HoodView) {
    const hoodView = hoodVisibility(stored);
    if (!this.gesture && this.state.hoodView !== hoodView) this.emit({ hoodView });
  }
  setClip(clipGarment: boolean) {
    this.emit({ clipGarment });
  }
  setLinkDimensions(linkDimensions: boolean) {
    if (this.state.linkDimensions !== linkDimensions) this.emit({ linkDimensions });
  }
  setTextResize(textResize: EditorState["textResize"]) {
    if (this.state.textResize !== textResize) this.emit({ textResize });
  }
  /** Persist review choices without spending an artwork Undo or discarding Redo. */
  setReview(sizeId: string | null, quantity: number, others: readonly SizeLine[] = []) {
    const { project } = this.state;
    const sizes = reviewSizes(project, "en", this.catalog);
    const available = (id: string) => sizes.some((s) => s.id === id && s.available);
    const otherSizes = others.map(({ sizeId, quantity }) => ({ sizeId, quantity }));
    if (
      !isQuantity(quantity) ||
      (sizeId !== null && !available(sizeId)) ||
      (sizeId === null && others.length > 0) ||
      others.length > 63 ||
      new Set([sizeId, ...others.map((s) => s.sizeId)]).size !== others.length + 1 ||
      others.some((line) => !available(line.sizeId) || !isQuantity(line.quantity)) ||
      (project.garment.sizeId === sizeId &&
        reviewQuantity(project) === quantity &&
        (project.review?.otherSizes?.length ?? 0) === others.length &&
        others.every((line, index) => {
          const previous = project.review?.otherSizes?.[index];
          return line.sizeId === previous?.sizeId && line.quantity === previous.quantity;
        }))
    )
      return false;
    this.cancel();
    this.emit({
      project: {
        ...project,
        revision: project.revision + 1,
        updatedAt: this.now(),
        garment: { ...project.garment, sizeId },
        review: otherSizes.length ? { quantity, otherSizes } : { quantity },
      },
    });
    return true;
  }
  get availableArtworks() {
    return this.catalog.artworks;
  }

  // Stage a multi-operation edit on an isolated document. The draft may resolve
  // listed uploads, but the live repository retains ownership of every blob.
  async transaction(
    side: Side,
    ids: readonly string[],
    valid: () => boolean,
    stage: (draft: EditorController) => Promise<boolean>,
  ) {
    if (!valid() || this.gesture || this.state.editingText) return false;
    const base = this.state.project;
    const draft = new EditorController(base, this.catalog, this.now, this.newId);
    draft.sourceUploads = this.uploads;
    draft.setView(side);
    draft.setHoodView(this.state.hoodView);
    draft.select(side, ids);
    if (!(await stage(draft)) || !valid() || base !== this.state.project) return false;
    const { project, activeSide, selection } = draft.state;
    const other = otherSide(activeSide);
    const changed = (key: Side) =>
      JSON.stringify(base.sides[key]) !== JSON.stringify(project.sides[key]);
    const transfer = changed(other);
    if (!transfer && !changed(activeSide) && base.garment.color === project.garment.color)
      return false;
    this.commit(
      activeSide,
      project.sides[activeSide],
      project.assets,
      project.fonts,
      project.garment,
      transfer ? project.sides[other] : undefined,
    );
    if (this.state.view !== "both" && this.state.view !== activeSide) this.setView(activeSide);
    this.select(activeSide, selection[activeSide]);
    return (
      this.state.project.revision === base.revision + 1 &&
      this.state.project.garment.color === project.garment.color &&
      JSON.stringify(this.state.project.sides) === JSON.stringify(project.sides) &&
      JSON.stringify(this.state.selection[activeSide]) === JSON.stringify(selection[activeSide])
    );
  }
  private sourceUploads?: UploadRepository;

  // Build an entire one-face suggestion in an isolated editor. Normal
  // validation, text layout and placement budgets apply to each operation.
  // Only the final validated side enters the live undo history.
  applyComposition(
    side: Side,
    changes: { color?: HoodieColor; art?: string; text?: TextSettings },
  ) {
    if (this.gesture || this.state.editingText) return false;
    const base = this.state.project;
    const draft = new EditorController(base, this.catalog, this.now, this.newId);
    draft.setView(side);
    if (
      changes.color &&
      changes.color !== base.garment.color &&
      !draft.setHoodieColor(changes.color)
    )
      return false;
    draft.setHoodView(this.state.hoodView);
    const part = hoodTarget(side, base);
    const art = changes.art ? draft.add(side, changes.art, part) : undefined;
    const text = changes.text ? draft.addText(side, changes.text, part) : undefined;
    if (!art && !text && draft.state.project.garment.color === base.garment.color) return false;
    const ids = [art?.id, text?.id].filter((v): v is string => !!v);
    const project = draft.state.project;
    const doc = project.sides[side];
    let after = doc;
    if (art && text) {
      const offset = (art.transform.height + text.transform.height) * 0.5 + 14;
      after = {
        ...doc,
        objectsById: {
          ...doc.objectsById,
          [text.id]: {
            ...text,
            transform: {
              ...text.transform,
              centerY: art.transform.centerY + offset,
            },
          },
        },
      };
    }
    this.commit(side, after, project.assets, project.fonts, project.garment);
    if (ids.length) {
      if (this.state.view !== "both" && this.state.view !== side) this.setView(side);
      this.select(side, ids);
    }
    return (
      this.state.project.revision === base.revision + 1 &&
      ids.every((id) => !!this.state.project.sides[side].objectsById[id])
    );
  }
  setHoodieColor(color: HoodieColor) {
    const { project, activeSide } = this.state;
    if (
      project.garment.registration !== vectorRegistration ||
      project.garment.color === color ||
      !hoodieColors.includes(color)
    )
      return false;
    this.commit(activeSide, project.sides[activeSide], project.assets, project.fonts, {
      ...project.garment,
      color,
    });
    return true;
  }
  renameLayer(id: string, next: string) {
    const { project, activeSide: side, selection } = this.state;
    const doc = project.sides[side],
      o = doc.objectsById[id];
    const name = next.trim();
    if (
      !o ||
      this.gesture ||
      selection[side].length !== 1 ||
      selection[side][0] !== id ||
      !name ||
      name === o.name ||
      name.length > 256 ||
      /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name)
    )
      return false;
    this.commit(side, {
      ...doc,
      objectsById: { ...doc.objectsById, [id]: { ...o, name, customName: true } },
    });
    return true;
  }
  setGarmentPart(part: GarmentPart | undefined, wrap = false) {
    const { activeSide: side, project, selection } = this.state;
    const object = this.editable()[0];
    if (
      project.garment.registration !== vectorRegistration ||
      selection[side].length !== 1 ||
      !object ||
      (object.garmentPart === part && !!object.seamWrap === wrap) ||
      (wrap &&
        (!hasSeamRegistration(project) || (part && !hasPartOnSide(part, otherSide(side))))) ||
      (part !== undefined && !hasPartOnSide(part, side))
    )
      return false;
    const doc = project.sides[side];
    const updated = { ...object };
    if (part) updated.garmentPart = part;
    else delete updated.garmentPart;
    if (wrap) updated.seamWrap = { mapping: currentWrapMapping, sourceSide: side };
    else delete updated.seamWrap;
    this.commit(side, { ...doc, objectsById: { ...doc.objectsById, [object.id]: updated } });
    return true;
  }
  setSeamWrap(enabled: boolean) {
    const { activeSide: side, project, selection } = this.state;
    const object = this.editable()[0];
    if (
      selection[side].length !== 1 ||
      !object ||
      Boolean(object.seamWrap) === enabled ||
      (enabled &&
        (!hasSeamRegistration(project) ||
          (object.garmentPart && !hasPartOnSide(object.garmentPart, otherSide(side)))))
    )
      return;
    const updated = { ...object };
    if (enabled) updated.seamWrap = { mapping: currentWrapMapping, sourceSide: side };
    else delete updated.seamWrap;
    const doc = project.sides[side];
    this.commit(side, { ...doc, objectsById: { ...doc.objectsById, [object.id]: updated } });
  }
  lockSelection() {
    const side = this.state.activeSide,
      doc = this.state.project.sides[side],
      ids = this.state.selection[side].filter((id) => doc.objectsById[id]?.visible);
    if (!ids.length) return;
    const locked = !ids.every((id) => doc.objectsById[id]?.locked);
    const objects = { ...doc.objectsById };
    for (const id of ids) if (objects[id]) objects[id] = { ...objects[id], locked };
    this.commit(side, { ...doc, objectsById: objects });
  }
  recoverSelection() {
    const [object] = this.editable();
    const side = this.state.activeSide;
    if (this.state.selection[side].length === 1 && object?.garmentPart) {
      const { x, y } = garmentPartAnchor(side, object.garmentPart);
      this.transforms(side, { [object.id]: { ...object.transform, centerX: x, centerY: y } });
    } else this.centerSelection("both");
  }
  centerSelection(axis: "x" | "y" | "both") {
    const objects = this.editable();
    if (
      !objects.length ||
      (axis === "both" && objects.length !== this.state.selection[this.state.activeSide].length)
    )
      return;
    const side = this.state.activeSide,
      space = this.state.project.sides[side].space,
      reference = garmentCenter(side, space),
      b = bounds(objects.map((o) => o.transform));
    const dx = axis !== "y" ? reference.x - b.centerX : 0,
      dy = axis !== "x" ? reference.y - b.centerY : 0;
    this.transforms(
      side,
      Object.fromEntries(
        objects.map((o) => [
          o.id,
          { ...o.transform, centerX: o.transform.centerX + dx, centerY: o.transform.centerY + dy },
        ]),
      ),
    );
  }
  stepOrder(direction: "forward" | "backward") {
    if (!this.canStepOrder(direction)) return;
    const side = this.state.activeSide,
      doc = this.state.project.sides[side],
      ids = new Set(this.editable().map((o) => o.id)),
      order = [...doc.layerOrder];
    if (direction === "forward") {
      for (let i = order.length - 2; i >= 0; i--)
        if (ids.has(order[i]!) && !ids.has(order[i + 1]!))
          [order[i], order[i + 1]] = [order[i + 1]!, order[i]!];
    } else {
      for (let i = 1; i < order.length; i++)
        if (ids.has(order[i]!) && !ids.has(order[i - 1]!))
          [order[i], order[i - 1]] = [order[i - 1]!, order[i]!];
    }
    this.commit(side, { ...doc, layerOrder: order });
  }
  /** All positions are zero-based indices into the canonical bottom-to-top stack. */
  moveLayer(side: Side, id: string, to: number, revision = this.state.project.revision) {
    if (side !== this.state.activeSide || revision !== this.state.project.revision) return false;
    const doc = this.state.project.sides[side];
    const object = doc.objectsById[id];
    const from = doc.layerOrder.indexOf(id);
    if (
      !object?.visible ||
      object.locked ||
      from < 0 ||
      !Number.isInteger(to) ||
      to < 0 ||
      to >= doc.layerOrder.length ||
      to === from
    )
      return false;
    const order = [...doc.layerOrder];
    order.splice(from, 1);
    order.splice(to, 0, id);
    this.commit(side, { ...doc, layerOrder: order });
    return true;
  }
  /** Insertion indices are top-first, excluding the moving row. */
  insertLayer(
    side: Side,
    id: string,
    hood: boolean,
    index: number,
    revision = this.state.project.revision,
  ) {
    const { project, activeSide } = this.state;
    const doc = project.sides[side],
      o = doc.objectsById[id];
    if (
      side !== activeSide ||
      revision !== project.revision ||
      !o?.visible ||
      o.locked ||
      this.gesture ||
      this.state.editingText ||
      !Number.isInteger(index) ||
      index < 0
    )
      return false;
    if (side !== "back" || project.garment.registration !== vectorRegistration)
      return !hood && this.moveLayer(side, id, doc.layerOrder.length - 1 - index, revision);
    const top = [...doc.layerOrder].reverse();
    const matches = (key: string) => isHood(doc.objectsById[key]?.garmentPart) === hood;
    const group = top.filter(matches);
    const from = group.indexOf(id);
    if (from >= 0) {
      if (index === from || index >= group.length) return false;
      group.splice(from, 1);
      group.splice(index, 0, id);
      let i = 0;
      this.commit(side, {
        ...doc,
        layerOrder: top.map((key) => (matches(key) ? group[i++]! : key)).reverse(),
      });
      return true;
    }
    if (index > group.length) return false;
    const order = top.filter((key) => key !== id);
    const at = group[index]
      ? order.indexOf(group[index]!)
      : group.length
        ? order.indexOf(group.at(-1)!) + 1
        : hood
          ? 0
          : order.length;
    order.splice(at, 0, id);
    const moved: DesignObject = {
      ...o,
      garmentPart: hood ? "hood" : "torso-full",
      transform: transferPlacement(o.transform, hood),
    };
    this.commit(side, {
      ...doc,
      objectsById: { ...doc.objectsById, [id]: moved },
      layerOrder: order.reverse(),
    });
    this.select(side, [id]);
    return true;
  }
  canStepOrder(direction: "forward" | "backward") {
    const { activeSide, project, selection } = this.state;
    const doc = project.sides[activeSide];
    const ids = new Set(selection[activeSide]);
    if (!ids.size || this.editable().length !== ids.size) return false;
    const step = direction === "forward" ? 1 : -1;
    return doc.layerOrder.some((id, index) => {
      const neighbor = doc.layerOrder[index + step];
      return ids.has(id) && neighbor !== undefined && !ids.has(neighbor);
    });
  }
  private editable(side = this.state.activeSide) {
    return this.state.selection[side]
      .map((id) => this.state.project.sides[side].objectsById[id]!)
      .filter((o) => o && !o.locked && o.visible);
  }
  private commit(
    side: Side,
    after: SideDocument,
    assets = this.state.project.assets,
    fonts = this.state.project.fonts,
    garment = this.state.project.garment,
    movedFrom?: SideDocument,
  ) {
    this.cancel();
    const p = this.state.project,
      before = p.sides[side];
    if (
      garment === p.garment &&
      JSON.stringify(before) === JSON.stringify(after) &&
      assets === p.assets &&
      fonts === p.fonts
    )
      return;
    const sides = { ...p.sides, [side]: after, ...(movedFrom && { [otherSide(side)]: movedFrom }) };
    const referenced = new Set(
      Object.values(sides).flatMap((doc) =>
        Object.values(doc.objectsById).flatMap((object) =>
          object.kind === "image" || object.kind === "artwork"
            ? [object.assetId, object.sourceAssetId]
            : [],
        ),
      ),
    );
    const next = parseEditorProject({
      ...p,
      revision: p.revision + 1,
      updatedAt: this.now(),
      sides,
      garment,
      fonts,
      assets: Object.fromEntries(
        Object.entries(assets).filter(
          ([id, asset]) =>
            asset.source.kind !== "local" || asset.mime === "font/woff2" || referenced.has(id),
        ),
      ),
    });
    const entry = {
      side,
      before,
      after: next.sides[side],
      ...(movedFrom && {
        transfer: { before: p.sides[otherSide(side)], after: next.sides[otherSide(side)] },
      }),
      assetsBefore: p.assets,
      assetsAfter: next.assets,
      fontsBefore: p.fonts,
      fontsAfter: next.fonts,
      garmentBefore: p.garment,
      garmentAfter: next.garment,
      bytes: 0,
    };
    entry.bytes = new TextEncoder().encode(JSON.stringify(entry)).byteLength;
    if (entry.bytes > HISTORY_BYTES) throw new Error("Command exceeds history limit");
    this.past.push(entry);
    while (
      this.past.length > HISTORY_LIMIT ||
      this.past.reduce((sum, e) => sum + e.bytes, 0) > HISTORY_BYTES
    )
      this.past.shift();
    this.future = [];
    this.emit({
      project: next,
      selection: this.prune(next),
      editingText: null,
      textAppearance: null,
    });
  }
  private prune(project: EditorProject) {
    return {
      front: this.state.selection.front.filter((id) => project.sides.front.objectsById[id]),
      back: this.state.selection.back.filter((id) => project.sides.back.objectsById[id]),
    };
  }
  /** Apply a requested target before the first commit. A later change of mask
   * deliberately keeps the existing transform until the user chooses Move. */
  private initialPosition(side: Side, part?: GarmentPart) {
    const { garment, sides } = this.state.project;
    if (!part) {
      const { space } = sides[side];
      return { centerX: space.width / 2, centerY: space.height * 0.43 };
    }
    if (garment.registration !== vectorRegistration || !hasPartOnSide(part, side))
      throw new RangeError("Unavailable garment part");
    if (side === "back" && part === "torso-full" && this.state.hoodView === "hidden")
      return { centerX: 887, centerY: 205 };
    const { x, y } = garmentPartAnchor(side, part);
    return { centerX: x, centerY: y };
  }
  previewAsset(id: string) {
    return (
      this.uploads.resolve(id)?.record ?? catalogAsset(this.state.project, this.catalog, id).asset
    );
  }
  add(side: Side, artworkId: string, part?: GarmentPart, draft?: ImageDraft) {
    return this.prepareImage(side, artworkId, part, draft).commit();
  }
  addUpload(side: Side, assetId: string, part?: GarmentPart, draft?: ImageDraft) {
    if (!(this.sourceUploads ?? this.uploads).resolve(assetId)) throw Error("Image unavailable");
    return this.prepareImage(side, assetId, part, draft).commit();
  }
  prepareImage(side: Side, id: string, part?: GarmentPart, draft?: ImageDraft, masterId?: string) {
    const base = this.state.project;
    resolvePlacementProduct(base, this.catalog);
    const repository = this.sourceUploads ?? this.uploads;
    const upload = repository.resolve(id);
    if (upload) {
      if (!repository.getSnapshot().includes(upload)) throw Error("Image unavailable");
      return this.place(
        side,
        upload.record,
        upload.name,
        {
          kind: "image",
          crop: draft?.crop ?? { x: 0, y: 0, ...upload.record.pixels },
          ...(draft && { imageEdit: draft.imageEdit }),
        },
        part,
        masterId,
      );
    }
    const { artwork, asset } = catalogAsset(base, this.catalog, id);
    return this.place(
      side,
      asset,
      artwork.name.en,
      {
        kind: "artwork",
        artwork: { id: artwork.id, revision: this.catalog.revision },
        rights: { ...artwork.rights },
        ...(draft && { crop: draft.crop, imageEdit: draft.imageEdit }),
      },
      part,
      masterId,
    );
  }
  /** Only the target reference changes. The first source remains a direct dependency,
   * even when a second revision replaces the last placement of an earlier master. */
  proposeMaster(id: string, assetId: string, base: EditorProject) {
    const side = this.state.activeSide,
      doc = base.sides[side],
      o = doc.objectsById[id];
    const asset = this.uploads.resolve(assetId);
    const current = () =>
      this.state.project === base &&
      this.state.activeSide === side &&
      this.state.selection[side].length === 1 &&
      this.editable()[0] === o &&
      !this.gesture &&
      this.uploads.resolve(assetId) === asset;
    if (!asset || !current() || !o || (o.kind !== "image" && o.kind !== "artwork"))
      throw Error("stale");
    if (o.assetId === assetId) return;
    const updated = { ...o, assetId, sourceAssetId: o.sourceAssetId ?? o.assetId };
    const after = { ...doc, objectsById: { ...doc.objectsById, [id]: updated } };
    const sides = { ...base.sides, [side]: after };
    const assets = { ...base.assets, [assetId]: asset.record };
    if (
      o.sourceAssetId &&
      !Object.values(sides).some((face) =>
        Object.values(face.objectsById).some(
          (item) => "assetId" in item && item.assetId === o.assetId,
        ),
      )
    )
      delete assets[o.assetId];
    const project = parseEditorProject({
      ...base,
      sides,
      assets,
      revision: base.revision + 1,
      updatedAt: this.now(),
    });
    return {
      project,
      commit: () => {
        if (!current()) throw Error("stale");
        this.commit(side, after, assets);
      },
    };
  }
  editImage(id: string, draft: ImageDraft) {
    const side = this.state.activeSide,
      doc = this.state.project.sides[side];
    const object = this.editable()[0];
    if (
      this.state.selection[side].length !== 1 ||
      (object?.kind !== "image" && object?.kind !== "artwork") ||
      object.id !== id
    )
      return false;
    const size = this.state.project.assets[object.assetId]!.pixels!;
    // Reset to the legacy representation. Applying an unchanged session is a no-op.
    const unedited = originalDraft(size, draft.crop).imageEdit;
    const updated = { ...object };
    updated.crop = draft.crop;
    const prior = object.crop ?? size;
    if (JSON.stringify(unedited) === JSON.stringify(draft.imageEdit)) delete updated.imageEdit;
    else updated.imageEdit = draft.imageEdit;
    if (
      updated.kind === "artwork" &&
      updated.crop?.width === size.width &&
      updated.crop.height === size.height &&
      !updated.imageEdit
    )
      delete updated.crop;
    if (JSON.stringify(object) === JSON.stringify(updated)) return true;
    // Cropping changes the local frame. Keep the garment anchor, rotation, flips
    // and longest side. A pan, zoom or mask edit preserves the exact transform.
    const t = object.transform,
      { width, height } = draft.crop;
    const scale = Math.max(t.width, t.height) / Math.max(width, height);
    const transform =
      width * prior.height === height * prior.width
        ? t
        : { ...t, width: width * scale, height: height * scale };
    this.commit(this.state.activeSide, {
      ...doc,
      objectsById: {
        ...doc.objectsById,
        [id]: { ...updated, transform },
      },
    });
    return true;
  }
  private placementScale(side: Side, part?: GarmentPart) {
    if (side === "back" && part === "hood") return { width: 264, height: 148 };
    if (side === "back" && part === "torso-full" && this.state.hoodView === "hidden")
      return { width: 180, height: 100 };
    return undefined;
  }
  private newVector(side: Side, name: string, width: number, height: number, part?: GarmentPart) {
    resolvePlacementProduct(this.state.project, this.catalog);
    const doc = this.state.project.sides[side];
    if (
      Object.values(doc.objectsById).filter((o) => o.kind === "shape" || o.kind === "sticker")
        .length >= vectorLimits.objects
    )
      throw new Error("Vector object budget");
    const limits = this.placementScale(side, part);
    const scale = Math.min(
      1,
      (limits?.width ?? doc.space.width * 0.6) / width,
      (limits?.height ?? doc.space.height * 0.65) / height,
    );
    return {
      id: this.newId(),
      name,
      visible: true,
      locked: false,
      opacity: 1,
      ...(part && { garmentPart: part }),
      transform: {
        ...this.initialPosition(side, part),
        width: width * scale,
        height: height * scale,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
      },
    };
  }
  private insertVector<T extends ShapeObject | StickerObject>(side: Side, object: T): T {
    const doc = this.state.project.sides[side];
    this.commit(side, {
      ...doc,
      objectsById: { ...doc.objectsById, [object.id]: object },
      layerOrder: [...doc.layerOrder, object.id],
    });
    this.select(side, [object.id]);
    return object;
  }
  addShape(
    side: Side,
    type: ShapeType,
    paint?: ShapeCreationPaint,
    part?: GarmentPart,
  ): ShapeObject {
    const def = shapeCatalog.find((entry) => entry.type === type);
    if (!def) throw new Error("Unknown shape");
    return this.insertVector(side, {
      ...this.newVector(side, def.name.en, def.size[0], def.size[1], part),
      ...defaultShape(type, paint),
    });
  }
  addSticker(
    side: Side,
    id: string,
    colors?: readonly string[],
    part?: GarmentPart,
  ): StickerObject {
    const def = stickerDefinition(id),
      w = def.viewBox[2],
      h = def.viewBox[3],
      scale = 215 / Math.max(w, h);
    const sticker = defaultSticker(id);
    if (colors) validateStickerData(sticker.sticker, colors);
    return this.insertVector(side, {
      ...this.newVector(side, def.name.en, w * scale, h * scale, part),
      ...sticker,
      colors: colors ? [...colors] : sticker.colors,
    });
  }
  private selectedVector(id: string) {
    const { activeSide, selection, project } = this.state;
    const object = project.sides[activeSide].objectsById[id];
    if (
      selection[activeSide].length === 1 &&
      selection[activeSide][0] === id &&
      object?.visible &&
      !object.locked &&
      (object.kind === "sticker" || object.kind === "shape")
    )
      return object;
  }
  private changedShape(id: string, patch: ShapePatch): ShapeObject | undefined {
    const o = this.selectedVector(id);
    if (o?.kind !== "shape") return;
    if (Object.keys(patch).some((k) => !["geometry", "fill", "stroke", "shadow"].includes(k)))
      throw new Error("Invalid shape patch");
    const result = { ...o, ...patch };
    validateShapeData(result.geometry, result.fill, result.stroke, result.shadow);
    if (result.geometry.type !== o.geometry.type) throw new Error("Shape type cannot change");
    return result;
  }
  private changedSticker(id: string, colors: readonly string[]): StickerObject | undefined {
    const o = this.selectedVector(id);
    if (o?.kind !== "sticker") return;
    validateStickerData(o.sticker, colors);
    return { ...o, colors: [...colors] };
  }
  private applyVector(object: ShapeObject | StickerObject | undefined) {
    if (!object) return false;
    const side = this.state.activeSide,
      doc = this.state.project.sides[side];
    if (JSON.stringify(doc.objectsById[object.id]) === JSON.stringify(object)) {
      this.clearVectorPreview();
      return false;
    }
    this.commit(side, { ...doc, objectsById: { ...doc.objectsById, [object.id]: object } });
    return true;
  }
  updateShape(id: string, patch: ShapePatch) {
    return this.applyVector(this.changedShape(id, patch));
  }
  updateSticker(id: string, colors: readonly string[]) {
    return this.applyVector(this.changedSticker(id, colors));
  }
  previewShape(id: string, patch: ShapePatch) {
    const result = this.changedShape(id, patch);
    if (result) this.emit({ vectorPreview: structuredClone(result) });
  }
  previewSticker(id: string, colors: readonly string[]) {
    const result = this.changedSticker(id, colors);
    if (result) this.emit({ vectorPreview: result });
  }
  clearVectorPreview() {
    if (this.state.vectorPreview) this.emit({ vectorPreview: null });
  }

  private commitText(side: Side, object: TextObject, adding = false) {
    const p = this.state.project,
      doc = p.sides[side],
      manifest = fontManifest(object.fontId);
    this.commit(
      side,
      {
        ...doc,
        objectsById: { ...doc.objectsById, [object.id]: object },
        layerOrder: adding ? [...doc.layerOrder, object.id] : doc.layerOrder,
      },
      { ...p.assets, ...manifest.assets },
      { ...p.fonts, [object.fontId]: manifest.record },
    );
  }
  addText(side: Side, settings: TextSettings, part?: GarmentPart) {
    const values = checkedText(settings);
    if (!textFontReady(values.fontId, values.style, values.text))
      throw new Error("Font is not ready");
    const doc = this.state.project.sides[side];
    if (
      Object.values(doc.objectsById).filter((o) => o.kind === "text").length >= textLimits.objects
    )
      throw new Error("Text object budget");
    const layout = stretchedSize(layoutText(values), values);
    const limits = this.placementScale(side, part);
    const scale = Math.min(
      1,
      (limits?.width ?? doc.space.width * 0.6) / layout.width,
      (limits?.height ?? doc.space.height * 0.65) / layout.height,
    );
    const object: TextObject = {
      id: this.newId(),
      kind: "text",
      ...textFields(values),
      visible: true,
      locked: false,
      opacity: 1,
      ...(part && { garmentPart: part }),
      transform: {
        ...this.initialPosition(side, part),
        width: layout.width * scale,
        height: layout.height * scale,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
      },
    };
    this.commitText(side, object, true);
    this.select(side, [object.id]);
    return object;
  }
  private selectedText(id: string) {
    const { activeSide, selection, project } = this.state;
    const o = project.sides[activeSide].objectsById[id];
    return selection[activeSide].length === 1 &&
      selection[activeSide][0] === id &&
      o?.kind === "text" &&
      o.visible &&
      !o.locked
      ? o
      : undefined;
  }
  updateText(id: string, patch: Partial<TextSettings>) {
    const o = this.selectedText(id);
    if (!o) return false;
    const previous = textSettings(o),
      values = checkedText({ ...previous, ...patch });
    if (JSON.stringify(previous) === JSON.stringify(values)) {
      this.clearTextAppearance();
      return false;
    }
    if (!textFontReady(values.fontId, values.style, values.text))
      throw new Error("Font is not ready");
    const layout = layoutText(values);
    const old =
      o.typography && textFontReady(previous.fontId, previous.style, previous.text)
        ? availableTextLayout(previous)
        : undefined;
    const before = old && stretchedSize(old, previous);
    const after = stretchedSize(layout, values);
    const scale = o.transform.width / (before?.width ?? previous.layoutWidth);
    const extra = before ? Math.max(0, o.transform.height - before.height * scale) : 0;
    // Preserve exact frames (including extra leading or a short numeric frame) on
    // proportion and ink edits. Only a changed layout needs fresh measurements.
    const size =
      old && layout.width === old.width && layout.height === old.height
        ? {
            width: o.transform.width * (values.scaleX / previous.scaleX),
            height: o.transform.height * (values.scaleY / previous.scaleY),
          }
        : {
            width: after.width * scale,
            height: after.height * scale + extra * (values.scaleY / previous.scaleY),
          };
    this.commitText(this.state.activeSide, {
      ...o,
      ...textFields(values),
      ...(o.customName && { name: o.name }),
      transform: {
        ...o.transform,
        ...size,
      },
    });
    return true;
  }
  beginTextEdit(id: string) {
    if (!this.selectedText(id)) return false;
    this.cancel();
    this.emit({ editingText: { id, side: this.state.activeSide }, textAppearance: null });
    return true;
  }
  cancelTextEdit() {
    if (this.state.editingText) this.emit({ editingText: null });
  }
  previewTextAppearance(
    id: string,
    patch: { fill?: string; strokeInk?: string; shadowInk?: string },
  ) {
    const inks = Object.values(patch);
    if (this.selectedText(id) && inks.length && inks.every((ink) => /^#[a-f\d]{6}$/iu.test(ink)))
      this.emit({ textAppearance: { id, ...patch } });
  }
  clearTextAppearance() {
    if (this.state.textAppearance) this.emit({ textAppearance: null });
  }
  private resizeText(o: TextObject, t: Transform): TextObject {
    if (!o.typography || !textFontReady(o.fontId, o.style, o.text)) return { ...o, transform: t };
    const horizontal = t.width !== o.transform.width,
      vertical = t.height !== o.transform.height;
    if (horizontal === vertical) return { ...o, transform: t };
    const s = textSettings(o),
      old = availableTextLayout(s);
    if (!old) return { ...o, transform: t };
    const size = stretchedSize(old, s);
    const scale = o.transform.width / size.width;
    if (horizontal) {
      const layoutWidth = Math.min(
        textLimits.layoutWidth.max,
        Math.max(textLimits.layoutWidth.min, (s.layoutWidth * t.width) / o.transform.width),
      );
      const next = stretchedSize(layoutText({ ...s, layoutWidth }), s);
      const width = next.width * scale;
      const fraction = (width - o.transform.width) / (t.width - o.transform.width);
      return {
        ...o,
        typography: { ...o.typography, layoutWidth },
        transform: {
          ...t,
          width,
          centerX: o.transform.centerX + (t.centerX - o.transform.centerX) * fraction,
          centerY: o.transform.centerY + (t.centerY - o.transform.centerY) * fraction,
          height: next.height * scale + Math.max(0, o.transform.height - size.height * scale),
        },
      };
    }
    const height = Math.max(t.height, size.height * scale);
    const ratio = (height - o.transform.height) / (t.height - o.transform.height);
    return {
      ...o,
      transform: {
        ...t,
        height,
        centerX: o.transform.centerX + (t.centerX - o.transform.centerX) * ratio,
        centerY: o.transform.centerY + (t.centerY - o.transform.centerY) * ratio,
      },
    };
  }
  private place(
    side: Side,
    asset: AssetRecord,
    name: string,
    source:
      | Pick<Extract<DesignObject, { kind: "image" }>, "kind" | "crop" | "imageEdit">
      | Pick<
          Extract<DesignObject, { kind: "artwork" }>,
          "kind" | "artwork" | "rights" | "crop" | "imageEdit"
        >,
    part?: GarmentPart,
    masterId?: string,
  ) {
    const base = this.state.project;
    const master = masterId ? this.uploads.resolve(masterId) : undefined;
    if (masterId && !master) throw Error("Image unavailable");
    const pixels = source.crop ?? asset.pixels!;
    const doc = this.state.project.sides[side],
      limits = this.placementScale(side, part),
      width = Math.min(
        limits?.width ?? doc.space.width * 0.15,
        ((limits?.height ?? doc.space.height * 0.28) * pixels.width) / pixels.height,
      );
    const id = this.newId();
    const object: DesignObject = {
      id,
      ...source,
      name,
      assetId: masterId ?? asset.id,
      ...(master && { sourceAssetId: asset.id }),
      visible: true,
      locked: false,
      opacity: 1,
      ...(part && { garmentPart: part }),
      transform: {
        ...this.initialPosition(side, part),
        width,
        height: (width * pixels.height) / pixels.width,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
      },
    };
    const after = {
      ...doc,
      objectsById: { ...doc.objectsById, [id]: object },
      layerOrder: [...doc.layerOrder, id],
    };
    const assets = {
      ...base.assets,
      [asset.id]: asset,
      ...(master && { [master.record.id]: master.record }),
    };
    return {
      get project() {
        return parseEditorProject({
          ...base,
          sides: { ...base.sides, [side]: after },
          assets,
          revision: base.revision + 1,
        });
      },
      commit: () => {
        if (
          base !== this.state.project ||
          (masterId && (this.gesture || this.uploads.resolve(masterId) !== master))
        )
          throw Error("stale");
        this.commit(side, after, assets);
        this.select(side, [id]);
        return object;
      },
    };
  }
  transforms(
    side: Side,
    transforms: Transforms,
    shaped: Readonly<Record<string, TextObject>> = {},
    ink?: string,
  ) {
    const doc = this.state.project.sides[side],
      objects = { ...doc.objectsById };
    for (const [id, transform] of Object.entries(transforms)) {
      const object = objects[id];
      if (!object || object.locked || !object.visible)
        throw new Error("Object cannot be transformed");
      objects[id] =
        shaped[id] ??
        (object.kind === "text"
          ? this.resizeText(object, { ...transform, rotationDeg: angle(transform.rotationDeg) })
          : {
              ...object,
              transform: { ...transform, rotationDeg: angle(transform.rotationDeg) },
            });
      if (ink !== undefined) {
        const next = objects[id]!;
        if (!/^#[a-f0-9]{6}$/i.test(ink)) throw Error("Invalid ink");
        if (next.kind === "text") objects[id] = { ...next, fill: ink };
        else if (next.kind === "shape")
          objects[id] = { ...next, fill: { color: ink, opacity: next.fill?.opacity ?? 1 } };
        else throw Error("Object cannot be recolored");
      }
    }
    this.commit(side, { ...doc, objectsById: objects });
  }
  begin(shapeId?: string) {
    this.cancel();
    const objects = this.editable();
    if (!objects.length || (shapeId && this.selectedVector(shapeId)?.kind !== "shape"))
      return false;
    this.gesture = {
      id: ++this.gestureSequence,
      side: this.state.activeSide,
      revision: this.state.project.revision,
      before: Object.fromEntries(objects.map((o) => [o.id, o.transform])),
      shapeId,
    };
    return true;
  }
  getGesture() {
    return this.gesture;
  }
  preview(transforms: Transforms, gestureId = this.gesture?.id, rotationPreview?: RotationPreview) {
    if (
      !this.gesture ||
      gestureId !== this.gesture.id ||
      this.gesture.revision !== this.state.project.revision
    )
      return;
    if (
      Object.keys(transforms).length !== Object.keys(this.gesture.before).length ||
      Object.keys(transforms).some((id) => !this.gesture!.before[id])
    )
      return;
    if (
      Object.entries(transforms).some(
        ([id, t]) =>
          ![t.centerX, t.centerY, t.width, t.height, t.rotationDeg].every(Number.isFinite) ||
          (t.width < 1 && t.width !== this.gesture!.before[id]!.width) ||
          (t.height < 1 && t.height !== this.gesture!.before[id]!.height) ||
          Math.max(Math.abs(t.centerX), Math.abs(t.centerY), t.width, t.height) >
            documentNumberLimit,
      )
    )
      return;
    const shaped: Record<string, TextObject> = {},
      effective = { ...transforms };
    const doc = this.state.project.sides[this.gesture.side];
    try {
      for (const [id, t] of Object.entries(transforms)) {
        const o = doc.objectsById[id];
        if (o?.kind === "text") {
          shaped[id] =
            this.state.textResize === "stretch" &&
            this.state.selection[this.gesture.side].length === 1
              ? stretchTextEdge(o, t)
              : this.resizeText(o, t);
          effective[id] = shaped[id]!.transform;
        }
      }
    } catch {
      return;
    }
    this.emit({ transient: effective, transientText: shaped, rotationPreview });
  }
  finish(gestureId = this.gesture?.id) {
    if (gestureId !== this.gesture?.id) return;
    const gesture = this.gesture,
      transforms = this.state.transient,
      shaped = this.state.transientText;
    this.gesture = null;
    if (gesture?.shapeId) {
      const result = this.state.vectorPreview;
      if (
        gesture.revision === this.state.project.revision &&
        result?.id === gesture.shapeId &&
        result.kind === "shape"
      )
        this.updateShape(result.id, { geometry: result.geometry });
      else this.clearVectorPreview();
      return;
    }
    this.emit({ transient: {}, transientText: {}, rotationPreview: undefined });
    if (
      gesture &&
      transforms !== gesture.before &&
      gesture.revision === this.state.project.revision &&
      Object.keys(transforms).length
    )
      this.transforms(gesture.side, transforms, shaped);
  }
  cancel = () => {
    if (!this.gesture && !Object.keys(this.state.transient).length) return;
    const geometry = this.gesture?.shapeId;
    this.gesture = null;
    this.emit({
      transient: {},
      transientText: {},
      rotationPreview: undefined,
      ...(geometry ? { vectorPreview: null } : {}),
    });
  };
  numeric(
    field: "centerX" | "centerY" | "width" | "height" | "rotationDeg",
    value: number,
    linkedSize = this.state.linkDimensions,
  ) {
    const object = this.editable()[0];
    if (
      !object ||
      this.state.selection[this.state.activeSide].length !== 1 ||
      !Number.isFinite(value)
    )
      return;
    const t = object.transform;
    if (t[field] === value || ((field === "width" || field === "height") && value < 1)) return;
    const next = { ...t, [field]: value };
    if (field === "width" || field === "height") {
      const other = field === "width" ? "height" : "width";
      if (linkedSize) {
        next[other] = t[other] * (value / t[field]);
        if (next[other] < 1 || next[other] > documentNumberLimit)
          throw new Error("Linked dimension outside the supported range");
      }
      if (object.kind === "text" && !linkedSize) {
        // The numeric fields specify an exact frame. Reflow its content when the
        // width changes; the text painter fits complete glyphs uniformly inside it.
        const reflowed = field === "width" ? this.resizeText(object, next) : object;
        this.transforms(
          this.state.activeSide,
          { [object.id]: next },
          {
            [object.id]: { ...reflowed, transform: next },
          },
        );
        return;
      }
    }
    this.transforms(this.state.activeSide, { [object.id]: next });
  }
  setSelectionInk(fill: string) {
    const { activeSide: side, selection, project } = this.state;
    const ids = selection[side],
      doc = project.sides[side];
    if (!ids.length || !/^#[0-9a-f]{6}$/i.test(fill)) return;
    const objectsById = { ...doc.objectsById };
    for (const id of ids) {
      const o = doc.objectsById[id];
      if (!o || o.locked || !o.visible) return;
      if (o.kind === "text") objectsById[id] = { ...o, fill };
      else if (o.kind === "shape")
        objectsById[id] = { ...o, fill: { color: fill, opacity: o.fill?.opacity ?? 1 } };
      else return;
    }
    this.commit(side, { ...doc, objectsById });
  }
  setOpacity(value: number) {
    const side = this.state.activeSide;
    const object = this.editable()[0];
    if (
      !object ||
      this.state.selection[side].length !== 1 ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 1 ||
      value === object.opacity
    )
      return;
    const doc = this.state.project.sides[side];
    this.commit(side, {
      ...doc,
      objectsById: { ...doc.objectsById, [object.id]: { ...object, opacity: value } },
    });
  }
  flip(axis: "x" | "y") {
    const side = this.state.activeSide;
    const object = this.editable()[0];
    if (!object || this.state.selection[side].length !== 1 || (axis !== "x" && axis !== "y"))
      return;
    const flag = axis === "x" ? "flipX" : "flipY";
    this.transforms(side, {
      [object.id]: { ...object.transform, [flag]: !object.transform[flag] },
    });
  }
  duplicate() {
    this.copyObjects(this.state.activeSide, this.editable(), (t) => ({
      ...t,
      centerX: t.centerX + 20,
      centerY: t.centerY + 20,
    }));
  }
  private copyObjects(
    side: Side,
    selection: readonly DesignObject[],
    place: (t: Transform, object: DesignObject) => Transform,
    partForCopy: (part: GarmentPart) => GarmentPart | undefined = (part) => part,
    move = false,
  ) {
    if (!selection.length) return false;
    const doc = this.state.project.sides[side];
    const objects = { ...doc.objectsById },
      order = [...doc.layerOrder],
      ids: string[] = [];
    const newText = selection.filter((o) => o.kind === "text").length;
    const vectors = (o: DesignObject) => o.kind === "shape" || o.kind === "sticker";
    const newVectors = selection.filter(vectors).length;
    if (order.length + selection.length > documentLimits.objectsPerSide) return false;
    if (
      newVectors &&
      Object.values(objects).filter(vectors).length + newVectors > vectorLimits.objects
    )
      return false;
    if (
      newText &&
      Object.values(objects).filter((o) => o.kind === "text").length + newText > textLimits.objects
    )
      return false;
    for (const o of selection) {
      const transform = place(o.transform, o);
      if (Math.max(Math.abs(transform.centerX), Math.abs(transform.centerY)) > documentNumberLimit)
        return false;
      const id = move ? o.id : this.newId();
      if (objects[id]) return false;
      ids.push(id);
      objects[id] = {
        ...o,
        id,
        transform,
        ...(o.seamWrap && { seamWrap: { ...o.seamWrap, sourceSide: side } }),
      };
      if (o.garmentPart) {
        const part = partForCopy(o.garmentPart);
        const copy = { ...objects[id]! };
        if (part) copy.garmentPart = part;
        else delete copy.garmentPart;
        objects[id] = copy;
      }
      order.push(id);
    }
    const from = this.state.project.sides[otherSide(side)];
    const moving = new Set(ids);
    this.commit(
      side,
      { ...doc, objectsById: objects, layerOrder: order },
      undefined,
      undefined,
      undefined,
      move
        ? {
            ...from,
            objectsById: Object.fromEntries(
              Object.entries(from.objectsById).filter(([id]) => !moving.has(id)),
            ),
            layerOrder: from.layerOrder.filter((id) => !moving.has(id)),
          }
        : undefined,
    );
    if (this.state.view !== "both" && this.state.view !== side) this.setView(side);
    this.select(side, ids);
    return true;
  }
  placeSelection(
    operation: "mirror" | "mirrorCopy" | "oppositeCopy" | "oppositeMove",
    axis: "x" | "y" = "x",
    keepOrientation = false,
    fallback?: GarmentPart | "entire",
  ) {
    const { project, activeSide: side, selection } = this.state;
    const ids = new Set(selection[side]);
    if (!ids.size || this.editable().length !== ids.size || !hasSeamRegistration(project))
      return false;
    const doc = project.sides[side];
    // Layer order, not checkbox click order, controls the copies' stacking.
    const objects = doc.layerOrder.filter((id) => ids.has(id)).map((id) => doc.objectsById[id]!);
    const origin = garmentCenter(side, doc.space);
    if (operation === "oppositeCopy" || operation === "oppositeMove") {
      const target = otherSide(side),
        destination = garmentCenter(target, project.sides[target].space);
      const needsTarget = objects.some(
        (o) => o.garmentPart && !hasPartOnSide(o.garmentPart, target),
      );
      if (needsTarget && fallback !== "entire" && !hasPartOnSide(fallback, target)) return false;
      return this.copyObjects(
        target,
        objects,
        (t, object) => {
          const part = object.garmentPart;
          if (part && hasPartOnSide(part, target)) {
            const from = garmentPartAnchor(side, part),
              to = garmentPartAnchor(target, part);
            return {
              ...t,
              centerX: to.x - (t.centerX - from.x),
              centerY: to.y + (t.centerY - from.y),
            };
          }
          if (part && fallback && fallback !== "entire") {
            const anchor = garmentPartAnchor(target, fallback);
            return { ...t, centerX: anchor.x, centerY: anchor.y };
          }
          return correspondingPlacement(t, side, origin, destination);
        },
        (part) =>
          hasPartOnSide(part, target) ? part : fallback === "entire" ? undefined : fallback,
        operation === "oppositeMove",
      );
    }
    const reflect = (t: Transform) => reflectPlacement(t, origin, axis, keepOrientation);
    const reflectedPart = (part: GarmentPart) => (axis === "x" ? mirroredPart(part) : part);
    if (operation === "mirrorCopy") return this.copyObjects(side, objects, reflect, reflectedPart);
    const transforms = Object.fromEntries(objects.map((o) => [o.id, reflect(o.transform)]));
    if (
      Object.values(transforms).some(
        (t) => Math.max(Math.abs(t.centerX), Math.abs(t.centerY)) > documentNumberLimit,
      )
    )
      return false;
    const objectsById = { ...doc.objectsById };
    for (const object of objects) {
      objectsById[object.id] = {
        ...object,
        transform: transforms[object.id]!,
        ...(object.garmentPart && { garmentPart: reflectedPart(object.garmentPart) }),
      };
    }
    this.commit(side, { ...doc, objectsById });
    return true;
  }
  remove() {
    const side = this.state.activeSide,
      doc = this.state.project.sides[side],
      ids = this.editable().map((o) => o.id);
    this.commit(side, {
      ...doc,
      objectsById: Object.fromEntries(
        Object.entries(doc.objectsById).filter(([id]) => !ids.includes(id)),
      ),
      layerOrder: doc.layerOrder.filter((id) => !ids.includes(id)),
    });
  }
  flag(id: string, flag: "locked" | "visible") {
    const side = this.state.activeSide,
      doc = this.state.project.sides[side],
      o = doc.objectsById[id];
    if (!o || (flag === "visible" && o.locked)) return;
    this.commit(side, {
      ...doc,
      objectsById: { ...doc.objectsById, [id]: { ...o, [flag]: !o[flag] } },
    });
  }
  order(direction: "front" | "back") {
    if (!this.canStepOrder(direction === "front" ? "forward" : "backward")) return;
    const side = this.state.activeSide,
      doc = this.state.project.sides[side],
      ids = this.editable().map((o) => o.id),
      selected = doc.layerOrder.filter((id) => ids.includes(id)),
      rest = doc.layerOrder.filter((id) => !ids.includes(id));
    this.commit(side, {
      ...doc,
      layerOrder: direction === "front" ? [...rest, ...selected] : [...selected, ...rest],
    });
  }
  align(edge: "left" | "center" | "right" | "top" | "middle" | "bottom") {
    const objects = this.editable();
    if (!objects.length) return;
    const side = this.state.activeSide,
      space = this.state.project.sides[side].space;
    if (edge === "center" || edge === "middle") {
      const reference = garmentCenter(side, space);
      const axis = edge === "center" ? "centerX" : "centerY";
      const coordinate = edge === "center" ? reference.x : reference.y;
      this.transforms(
        side,
        Object.fromEntries(objects.map((o) => [o.id, { ...o.transform, [axis]: coordinate }])),
      );
      return;
    }
    const target =
      objects.length > 1
        ? bounds(objects.map((o) => o.transform))
        : {
            left: 0,
            right: space.width,
            top: 0,
            bottom: space.height,
          };
    this.transforms(
      side,
      Object.fromEntries(
        objects.map((o) => {
          const b = bounds([o.transform]);
          const dx =
            edge === "left" ? target.left - b.left : edge === "right" ? target.right - b.right : 0;
          const dy =
            edge === "top" ? target.top - b.top : edge === "bottom" ? target.bottom - b.bottom : 0;
          return [
            o.id,
            {
              ...o.transform,
              centerX: o.transform.centerX + dx,
              centerY: o.transform.centerY + dy,
            },
          ];
        }),
      ),
    );
  }
  history(direction: "undo" | "redo") {
    // A manipulation is provisional. Undo consumes it before the last command.
    if (this.gesture) {
      this.cancel();
      return;
    }
    this.clearVectorPreview();
    const from = direction === "undo" ? this.past : this.future,
      to = direction === "undo" ? this.future : this.past,
      entry = from.at(-1);
    if (!entry) return;
    const p = this.state.project,
      undo = direction === "undo";
    const project = parseEditorProject({
      ...p,
      revision: p.revision + 1,
      updatedAt: this.now(),
      sides: {
        ...p.sides,
        [entry.side]: undo ? entry.before : entry.after,
        ...(entry.transfer && {
          [otherSide(entry.side)]: undo ? entry.transfer.before : entry.transfer.after,
        }),
      },
      assets: undo ? entry.assetsBefore : entry.assetsAfter,
      fonts: undo ? entry.fontsBefore : entry.fontsAfter,
      garment: {
        ...(undo ? entry.garmentBefore : entry.garmentAfter),
        sizeId: p.garment.sizeId,
      },
    });
    from.pop();
    to.push(entry);
    this.emit({
      project,
      editingText: null,
      textAppearance: null,
      selection: this.prune(project),
      activeSide: undo && entry.transfer ? otherSide(entry.side) : entry.side,
      view:
        this.state.view === "both"
          ? "both"
          : undo && entry.transfer
            ? otherSide(entry.side)
            : entry.side,
    });
  }
}
