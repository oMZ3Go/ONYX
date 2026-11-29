import { StudioIcon } from "../components/studio-icon";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "./use-editor";
import { bounds } from "./controller";
import { apply, documentToClient, type SurfaceGeometry } from "./coordinates";
import { toolbarPosition } from "./render-quality";
import { hasSeamRegistration } from "./seam-mapping";
import { rotationHandleOffset, selectionFrame } from "./resize";
import { shapeHandles } from "./shape-handles";

export function ContextToolbar({
  editor,
  geometry,
  copy,
  locale,
}: LocalizedStudioProps & { editor: Editor; geometry: SurfaceGeometry }) {
  const { state, controller } = editor,
    side = state.activeSide,
    doc = state.project.sides[side];
  const selected = state.selection[side]
    .map((id) => doc.objectsById[id]!)
    .filter((o) => o?.visible);
  if (!selected.length) return null;
  const transform = (o: (typeof selected)[number]) => state.transient[o.id] ?? o.transform;
  const b = bounds(selected.map(transform)),
    mapping = documentToClient(geometry);
  const a = apply(mapping, { x: b.left, y: b.top }),
    z = apply(mapping, { x: b.right, y: b.bottom });
  const unlocked = selected.filter((o) => !o.locked);
  const single =
    state.selection[side].length === 1 && selected.length === 1 ? selected[0] : undefined;
  const text = single?.kind === "text" ? single : undefined;
  let rotationControlY = a.y;
  if (unlocked.length) {
    const frame = selectionFrame(unlocked.map(transform));
    const axis = (frame.rotationDeg * Math.PI) / 180;
    const topCenter = apply(mapping, {
      x: frame.centerX + (Math.sin(axis) * frame.height) / 2,
      y: frame.centerY - (Math.cos(axis) * frame.height) / 2,
    });
    rotationControlY = topCenter.y - rotationHandleOffset * Math.cos(axis);
  }
  let top = Math.min(a.y, rotationControlY),
    bottom = Math.max(z.y, rotationControlY);
  if (single?.kind === "shape" && !single.locked) {
    const shape =
      state.vectorPreview?.kind === "shape" && state.vectorPreview.id === single.id
        ? state.vectorPreview
        : single;
    const t = transform(single),
      center = apply(mapping, { x: t.centerX, y: t.centerY });
    const w = t.width * Math.hypot(mapping.a, mapping.b),
      h = t.height * Math.hypot(mapping.c, mapping.d);
    const radians = (t.rotationDeg * Math.PI) / 180;
    for (const handle of shapeHandles({ ...shape, transform: t }, w, h)) {
      const x = (handle.position.x - 0.5) * w + handle.inset.x,
        y = (handle.position.y - 0.5) * h + handle.inset.y;
      const screenY = center.y + x * Math.sin(radians) + y * Math.cos(radians);
      top = Math.min(top, screenY - 16);
      bottom = Math.max(bottom, screenY + 16);
    }
  }
  const position = toolbarPosition(
    {
      left: a.x,
      top,
      right: z.x,
      bottom,
    },
    geometry.viewport,
    text ? 8 : 7,
  );
  const editable = selected.every((o) => !o.locked);
  const wrapped = Boolean(single?.seamWrap);
  const actions = [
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
      name: copy.seams.toggle,
      icon: "seamWrap",
      run: () => controller.setSeamWrap(!wrapped),
      disabled: !editable || !single || !hasSeamRegistration(state.project),
    },
    {
      name: copy.editor.delete,
      icon: "delete",
      run: () => controller.remove(),
      disabled: !editable,
    },
  ] as const;
  return (
    <div
      className="ds-context-toolbar"
      data-editor-toolbar
      role="toolbar"
      aria-label={copy.editor.contextActions}
      dir={locale === "ar" ? "rtl" : "ltr"}
      style={{
        left: position.left,
        top: position.top,
        width: position.width,
        minHeight: position.height,
        gap: position.gap,
        padding: position.padding,
        justifyContent: "center",
      }}
    >
      {actions.map((action) => (
        <button
          type="button"
          key={action.icon}
          aria-label={action.name}
          aria-keyshortcuts={
            action.icon === "duplicate"
              ? "Control+D Meta+D"
              : action.icon === "delete"
                ? "Delete"
                : undefined
          }
          disabled={action.disabled}
          aria-pressed={action.icon === "seamWrap" ? wrapped : undefined}
          style={{ width: position.target, height: position.target }}
          onClick={(event) => {
            if (action.icon === "delete")
              event.currentTarget
                .closest<HTMLElement>(".ds-viewport")
                ?.focus({ preventScroll: true });
            action.run();
          }}
        >
          <StudioIcon name={action.icon} />
        </button>
      ))}
    </div>
  );
}
