import { useState } from "react";
import { MobileMenu, type MobileMenuItem } from "../components/mobile-menu";
import { StudioIcon } from "../components/studio-icon";
import type { LocalizedStudioProps, ViewMode } from "../types";

const poses = {
  relaxed: ["طبيعي", "Relaxed"],
  spread: ["وضعية T", "T-Pose"],
  held: ["ممسوك من الكتفين", "Held up"],
  hanger: ["على شمّاعة", "Hanger"],
  wave: ["تموّج", "Wave"],
  walk: ["مشي", "Walk"],
};
export type Pose = keyof typeof poses;
export type CameraAction = "front" | "back" | "fit" | "pan" | "in" | "out";
export type CameraMemory = {
  action?: (key: CameraAction) => void;
  panX?: number;
  panY?: number;
  updated?: (scale: number) => void;
  yaw?: number;
  pitch?: number;
  zoom?: number;
  phase?: number;
  wave?: number;
};
export function useModelView() {
  const [manual, choose] = useState(false);
  const [active, change] = useState(false);
  const [pose, setPose] = useState<Pose>("relaxed");
  const [lastStatic, remember] = useState<Pose>("relaxed");
  const [playing, play] = useState(false);
  const [physics, setPhysics] = useState(false);
  const [scale, setScale] = useState(100);
  const [camera] = useState<CameraMemory>({ updated: setScale });
  return {
    manual,
    choose,
    lastStatic,
    remember,
    active,
    physics,
    setPhysics,
    scale,
    change,
    pose,
    setPose,
    playing,
    play,
    camera,
  };
}
export type ModelView = ReturnType<typeof useModelView>;
export function ViewMenu({
  controls,
  copy,
  view,
  onView,
  compact,
  review,
}: LocalizedStudioProps & {
  controls: ModelView;
  view: ViewMode;
  onView: (view: ViewMode) => void;
  compact?: boolean;
  review?: boolean;
}) {
  const w = copy.workspace;
  const { active, change } = controls;
  const items: MobileMenuItem[] = active
    ? [
        {
          id: "2d",
          label: "2D",
          icon: <StudioIcon name={view} />,
          onSelect: () => {
            controls.play(false);
            change(false);
          },
        },
      ]
    : (["front", "back", "both"] as const).map((face) => ({
        id: face,
        label: compact && face === "both" ? w.bothShort : w[face],
        icon: <StudioIcon name={face} />,
        kind: "radio",
        selected: view === face,
        onSelect: () => onView(face),
      }));
  items.push({
    id: "3d",
    label: "3D",
    kind: "radio",
    selected: active,
    icon: <StudioIcon name="cube" />,
    onSelect: () => change(true),
  });
  if (active)
    for (const face of ["front", "back"] as const)
      items.push({
        id: face,
        label: w[face],
        icon: <StudioIcon name={face} />,
        onSelect: () => controls.camera.action?.(face),
      });
  return (
    <MobileMenu
      id={review ? "ds-review-view" : "ds-view-menu"}
      align="center"
      label={w.view + " · " + (active ? "3D" : w[view])}
      trigger={
        <>
          <StudioIcon name={active ? "cube" : view} data-view-icon={active ? "3d" : view} />
          {compact && <small>{active ? "3D" : view === "both" ? w.bothShort : w[view]}</small>}
        </>
      }
      items={items}
    />
  );
}

export function ModelOptions({
  controls,
  locale,
  review,
}: {
  controls: ModelView;
  locale: string;
  review?: boolean;
}) {
  const { active, physics, setPhysics, pose, setPose, play, remember } = controls;
  if (!active) return null;
  const ar = locale === "ar";
  const items: MobileMenuItem[] = [];
  for (const key of Object.keys(poses) as Pose[])
    items.push({
      id: key,
      icon: <StudioIcon name={key === "wave" ? "wave" : key === "walk" ? "playMotion" : "front"} />,

      label: poses[key][ar ? 0 : 1]!,
      kind: "radio",
      selected: pose === key,
      onSelect: () => {
        controls.choose(true);
        if (key !== "walk" && key !== "wave") remember(key);
        setPose(key);
        play(
          (key === "walk" || key === "wave") &&
            !matchMedia("(prefers-reduced-motion: reduce)").matches &&
            document.documentElement.dataset.motionPaused !== "true",
        );
      },
    });

  const hint = ar
    ? "فيزياء القماش · يتحرك القماش مع السحب والتدوير ثم يستقر"
    : "Physics · fabric follows drags and turns and settles";
  items.push({
    id: "physics",
    label: ar ? "فيزياء القماش" : "Physics",
    title: hint,
    separatorBefore: true,
    icon: <StudioIcon name="wave" />,
    kind: "checkbox",
    selected: physics,
    keepOpen: true,
    onSelect: () => setPhysics(!physics),
  });
  const title = (ar ? "خيارات 3D" : "3D options") + " · " + poses[pose][ar ? 0 : 1]!;
  return (
    <MobileMenu
      id={review ? "ds-review-options-menu" : "ds-model-options"}
      className="ds-model-options"
      label={title}
      title={title}
      trigger={<StudioIcon name="modelOptions" />}
      items={items}
      align="center"
    />
  );
}
export function Playback({ controls: c, locale }: { controls: ModelView; locale: string }) {
  const ar = locale === "ar",
    pause = c.playing ? (ar ? "إيقاف مؤقت" : "Pause") : ar ? "متابعة" : "Resume",
    stop = ar ? "إيقاف الحركة" : "Stop";
  if (!c.active) return null;
  return (
    <div
      className="ds-playback"
      hidden={c.pose !== "wave" && c.pose !== "walk"}
      role="group"
      aria-label={poses[c.pose][ar ? 0 : 1]}
    >
      <button
        type="button"
        data-action="playback"
        aria-label={pause}
        data-tooltip={pause}
        onClick={() => c.play(!c.playing)}
      >
        <StudioIcon name={c.playing ? "pauseMotion" : "playMotion"} />
      </button>
      <button
        type="button"
        data-action="stop"
        aria-label={stop}
        data-tooltip={stop}
        onClick={() => {
          c.play(false);
          c.setPose(c.lastStatic);
        }}
      >
        <StudioIcon name="stopMotion" />
      </button>
    </div>
  );
}
