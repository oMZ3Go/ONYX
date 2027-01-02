import { hoodOffset, hoodViewFor, shiftTransform } from "./hood-view";
import { coveredByHood } from "./decoration-surface";
import { wrapToolsAvailable } from "./availability";
import { useState } from "react";
import { MobileMenu, type MobileMenuItem } from "../components/mobile-menu";
import { garmentLabels, GarmentActions } from "./garment-actions";
import { StudioIcon } from "../components/studio-icon";
import type { LocalizedStudioProps } from "../types";
import { useInspectSelection, type Editor } from "./use-editor";
import { bounds } from "./controller";
import { apply, documentToClient, type SurfaceGeometry } from "./coordinates";
import { toolbarLayout } from "./render-quality";
import { hasSeamRegistration, otherSide } from "./seam-mapping";
import { hasPartOnSide } from "./garment-parts";
import { garmentPartCopy } from "../components/garment-part-copy";
import { rotationHandleOffset } from "./resize";

export function ContextToolbar({
  editor,
  compactColumns,
  availableLength,
  geometry,
  copy,
  locale,
}: LocalizedStudioProps & {
  editor: Editor;
  compactColumns?: number;
  availableLength: number;
  geometry: SurfaceGeometry;
}) {
  const [placementOpen, setPlacementOpen] = useState(false);
  const inspectSelection = useInspectSelection();
  const { state, controller } = editor,
    side = state.activeSide,
    doc = state.project.sides[side];
  const hood = hoodViewFor(state, side);
  const selected = state.selection[side]
    .map((id) => doc.objectsById[id]!)
    .filter((o) => o?.visible && !coveredByHood(side, hood, o));
  if (!selected.length || selected.length !== state.selection[side].length) return null;
  const single =
    state.selection[side].length === 1 && selected.length === 1 ? selected[0] : undefined;
  const text = single?.kind === "text" ? single : undefined;
  const compact = compactColumns !== undefined;

  function mobilePosition(columns: number) {
    // 44px commands, 2px gaps and a 3px inset including the border.
    const extent = (items: number) => items * 44 + (items - 1) * 2 + 6;
    const railHeight = extent(Math.ceil(5 / columns));
    const last = Math.max(0, geometry.viewport.height - railHeight);
    const center = last / 2;
    const map = documentToClient(geometry);
    const box = bounds(
      selected.map((object) =>
        shiftTransform(
          state.transient[object.id] ?? object.transform,
          hoodOffset(hood, object.garmentPart),
        ),
      ),
    );
    const far = apply(map, { x: box.right, y: box.bottom });
    const near = apply(map, { x: box.left, y: box.top });
    // Leave the rotation/resize targets free when a selection near the right
    // edge has enough room above or below it. The camera stays stationary.
    const clearance = rotationHandleOffset + 16;
    if (far.x + clearance < geometry.viewport.width - extent(columns)) return center;
    const above = near.y - clearance - railHeight;
    const below = far.y + clearance;
    if (center <= above || center >= below) return center;
    if (above >= 0 && (below > last || center - above < below - center)) return above;
    if (below <= last) return below;
    return -above < below - last ? 0 : last;
  }
  const editable = selected.every((o) => !o.locked);
  const canPlace =
    editable &&
    selected.length === state.selection[side].length &&
    hasSeamRegistration(state.project);
  const wrapped = Boolean(single?.seamWrap);
  const actions = (
    [
      {
        name: locale === "ar" ? "خصائص العنصر" : "Element properties",
        icon: "pencil",
        run: () => inspectSelection?.(),
        disabled: !editable,
      },
      ...(text
        ? [
            {
              name: copy.textEditing.edit,
              icon: "editText" as const,
              run: () => controller.beginTextEdit(text.id),
              disabled: !editable,
            },
          ]
        : []),
      {
        name: copy.editor.center,
        icon: "centerX",
        run: () => controller.centerSelection("x"),
        disabled: !editable,
      },
      {
        name: copy.editor.middle,
        icon: "centerY",
        run: () => controller.centerSelection("y"),
        disabled: !editable,
      },
      {
        name: copy.editor.forward,
        icon: "forward",
        run: () => controller.stepOrder("forward"),
        disabled: !controller.canStepOrder("forward"),
      },
      {
        name: copy.editor.backward,
        icon: "backward",
        run: () => controller.stepOrder("backward"),
        disabled: !controller.canStepOrder("backward"),
      },
      {
        name: copy.editor.duplicate,
        icon: "duplicate",
        run: () => controller.duplicate(),
        disabled: !editable,
      },
      {
        name: single?.garmentPart ? garmentPartCopy[locale].continuePart : copy.seams.toggle,
        icon: "seamWrap",
        run: () => controller.setSeamWrap(!wrapped),
        disabled:
          !editable ||
          !single ||
          !hasSeamRegistration(state.project) ||
          Boolean(single.garmentPart && !hasPartOnSide(single.garmentPart, otherSide(side))),
      },
      {
        name: copy.editor.delete,
        icon: "delete",
        run: () => controller.remove(),
        disabled: !editable,
      },
    ] as const
  ).filter((a) => wrapToolsAvailable || a.icon !== "seamWrap");
  const layout = compact ? null : toolbarLayout(availableLength, actions.length + 1);
  type Action =
    | (typeof actions)[number]
    | {
        name: string;
        icon: "flipX" | "flipY" | "toFront" | "toBack";
        run: () => void;
        disabled: boolean;
      };
  const button = (action: Action) => (
    <button
      type="button"
      key={action.icon}
      aria-label={action.name}
      data-tooltip={action.name}
      data-action={action.icon}
      aria-keyshortcuts={
        action.icon === "duplicate"
          ? "Control+D Meta+D"
          : action.icon === "delete"
            ? "Delete"
            : undefined
      }
      disabled={action.disabled}
      aria-pressed={action.icon === "seamWrap" ? wrapped : undefined}
      onClick={(event) => {
        if (action.icon === "delete")
          event.currentTarget
            .closest(".ds-canvas")
            ?.querySelector<HTMLElement>(".ds-viewport")
            ?.focus({ preventScroll: true });
        action.run();
      }}
    >
      <StudioIcon name={action.icon} />
    </button>
  );
  const duplicates = actions.filter(
    (action) => action.icon === "duplicate" || action.icon === "delete",
  );
  const extremes: Action[] = [
    {
      icon: "toFront",
      name: copy.layers.front,
      disabled: !controller.canStepOrder("forward"),
      run: () => controller.order("front"),
    },
    {
      icon: "toBack",
      name: copy.layers.back,
      disabled: !controller.canStepOrder("backward"),
      run: () => controller.order("back"),
    },
  ];
  const mirrors: Action[] =
    compact && single
      ? (["x", "y"] as const).map((axis) => ({
          icon: axis === "x" ? "flipX" : "flipY",
          name: axis === "x" ? copy.elementPanel.flipX : copy.elementPanel.flipY,
          run: () => controller.flip(axis),
          disabled: !editable,
        }))
      : [];
  const options: MobileMenuItem[] = compact
    ? [
        ...actions.filter(
          ({ icon }) => icon === "editText" || icon === "forward" || icon === "backward",
        ),
        ...extremes.slice(1),
        ...mirrors,
        ...actions.filter(
          ({ icon }) =>
            icon === "centerX" ||
            icon === "centerY" ||
            (icon === "seamWrap" && single && hasSeamRegistration(state.project)),
        ),
      ].map((action) => ({
        id: action.icon,
        label: action.name,
        icon: <StudioIcon name={action.icon} />,
        onSelect: action.run,
        disabled: action.disabled,
        separatorBefore: ["flipX", "centerX", "seamWrap"].includes(action.icon),
        ...(action.icon === "seamWrap" ? { kind: "checkbox" as const, selected: wrapped } : {}),
      }))
    : [];
  options.push({
    id: "garmentPlacement",
    label: garmentLabels[locale].title,
    icon: <StudioIcon name="garmentOutline" />,
    onSelect: () => setPlacementOpen(true),
    disabled: !canPlace,
    separatorBefore: true,
  });
  return (
    <>
      <div
        className="ds-context-toolbar"
        data-mobile={compact}
        data-editor-toolbar
        role="toolbar"
        aria-label={copy.editor.contextActions}
        dir={locale === "ar" ? "rtl" : "ltr"}
        style={
          layout
            ? {
                gap: layout.gap,
                padding: layout.padding,
                gridTemplateColumns:
                  layout.rows > 1 ? `repeat(${layout.columns},${layout.target}px)` : undefined,
              }
            : compactColumns
              ? { alignSelf: "start", top: mobilePosition(compactColumns) }
              : undefined
        }
      >
        {(compact
          ? [...actions.filter((a) => a.icon === "pencil"), ...duplicates, ...extremes.slice(0, 1)]
          : actions
        ).map(button)}
        <MobileMenu
          id="ds-object-more"
          label={copy.workspace.moreActions}
          align="end"
          trigger={<StudioIcon name="more" />}
          items={options}
        />
      </div>
      {placementOpen && (
        <GarmentActions
          editor={editor}
          copy={copy}
          locale={locale}
          onClose={() => setPlacementOpen(false)}
        />
      )}
    </>
  );
}
