import type { SVGProps } from "react";

// The highlighted square is the selected layer. The third plane denotes the end of the stack.
const pair = "M15 9V3H3v12h6M9 9h12v12H9Z";
const stack = "M12 6V2H2v10h4M16 10V6H6v10h4M10 10h12v12H10Z";
const hoodie =
  "M8 5.7C8 3.2 9.6 2 12 2s4 1.2 4 3.7l3 1.9 3.2 8-2.9 1.2-2.8-5.4v10h-9v-10l-2.8 5.4-2.9-1.2 3.2-8Z";
const highlightedPlanes = {
  forward: "M9 9h12v12H9Z",
  backward: "M3 3h12v6H9v6H3Z",
  toFront: "M10 10h12v12H10Z",
  toBack: "M2 2h10v4H6v6H2Z",
};

const paths = {
  wave: "M2 12h2c2 0 2-7 4-7s2 14 4 14 2-14 4-14 2 7 4 7h2",
  modelOptions: "M3 9V6l8-4 8 4v3M3 6l8 4 8-4M11 10v3M3 13v5l6 3M14 15h8M14 20h8M17 13v4M20 18v4",
  cube: "m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5M12 12v10",
  palette:
    "M21.5 11a9.5 9.5 0 1 0-10 10.5c2.6.1 3.2-1.6 2.3-3.1-1.4-2.4.3-4.1 2.5-4.1H18a3.3 3.3 0 0 0 3.5-3.3ZM7 10h.2M10.4 6.7h.2M15.2 7.5h.2M6.9 14.6h.2",
  fill: "m9 3 8 8-7 7-8-8 7-7Zm-5.5 8h12M16 19c0-1.6 2-4 2-4s2 2.4 2 4a2 2 0 0 1-4 0Z",
  stroke: "m4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4M13 20h8",
  shadow: "M3 3h12v12H3zM18 7h3v14H7v-3",
  rotation: "M5 10a7 7 0 1 1 2 7M5 5v5h5",
  eyedropper: "m14 4 2 2 2-2a2 2 0 0 1 3 3l-2 2 1 1-2 2-2-2-8 8-4 1 1-4 8-8-1-1Z",
  placementMark: hoodie + " M9 13h6m-3-3v6",
  garmentOutline: hoodie,
  playMotion: "M6 4v16l13-8Z",
  stopMotion: "M6 6h12v12H6Z",
  pauseMotion: "M8 5v14M16 5v14",
  minimize: "M5 12h14",
  privacy: "M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6ZM9 12l2 2 4-4",
  latestMessage: "M5 9l7 7 7-7",
  sendMessage: "M3 4 21 12 3 20l3-8Zm3 8h15",
  more: "M4 12h.1M12 12h.1M20 12h.1",
  maskView: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM12 3v18m3-16v14m3-12v10",
  dotScreen:
    "M5 5h.2M12 5h.2M19 5h.2M4 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0m7 0a1 1 0 1 0 2 0 1 1 0 1 0-2 0m7 0a1 1 0 1 0 2 0 1 1 0 1 0-2 0M3 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0m7 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0m7 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  adjustments:
    "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m-6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  workspaceTools: "M4 7h6m4 0h6M4 17h10m4 0h2M10 4v6m6 4v6",
  typeText: "M3 6V4h14v2m-7-2v16m-4 0h8m1-9h7m-3.5 0v9",
  editText: "M3 5h10M8 5v14M5 19h5m3-5 7-7 2 2-7 7-3 1Z",
  previewImage: "M15.5 9a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Zm-2 4.8L21 21M5.8 9h6.4M9 5.8v6.4",
  smartAlignment: "M12 2v5m0 10v5M2 12h5m10 0h5M7 7h10v10H7Z",
  hoodHidden:
    "M5 8a7 7 0 0 1 1-3M10 1.3A7 7 0 0 1 19 8l2 7q-.2 1-.9 1.9M17 19q-2 2-5 3-8-3-9-7l1-4M5 16q1-5 4-7m3-2q3 0 5 4M2 2l20 20",
  transferSurface: "M4 8h15l-4-4M20 16H5l4 4",
  hoodView: "M5 8a7 7 0 0 1 14 0l2 7q-1 4-9 7-8-3-9-7ZM5 16q2-9 7-9t7 9M12 7V2m-5 13 5 4 5-4",
  closePreview: "m6 6 12 12M18 6 6 18",
  pickPart:
    "M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 1 16 0 8 8 0 1 1-16 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  selectPointer: "M5 3 20 12.5l-7 1.1 3.2 6.1-3.1 1.5-3.2-6.1-3.7 4.1Z",
  magnet: "M4 4h5v9a3 3 0 0 0 6 0V4h5v9a8 8 0 0 1-16 0ZM4 8h5m6 0h5",
  panelUp: "M12 19V5m-6 6 6-6 6 6",
  panelPin: "M8 3h8l-1 7 3 4v1H6v-1l3-4-1-7Zm4 12v7",
  panelDown: "M12 5v14m-6-6 6 6 6-6",
  flipX: "M12 2v3m0 3v3m0 3v3m0 3v2M3 18l6-11v11H3Zm18 0L15 7v11h6Z",
  flipY: "M2 12h3m3 0h3m3 0h3m3 0h2M6 3l11 6H6V3Zm0 18 11-6H6v6Z",
  hoodieMirrorX: `${hoodie}M12 5v2m0 3v2m0 3v2m0 3v1M6.5 12.5h11m-9-2-2 2 2 2m7-4 2 2-2 2`,
  hoodieMirrorY: `${hoodie}M7 12.5h2m2 0h2m2 0h2M12 6.5v12m-2-10 2-2 2 2m-4 8 2 2 2-2`,
  copyToFront: `${hoodie}M8.8 5.8 12 8.1l3.2-2.3M7 15h8m-3-3 3 3-3 3`,
  copyToBack: `${hoodie}M8 5.7c.2 3.6 1.6 5.4 4 6.5 2.4-1.1 3.8-2.9 4-6.5M17 16H9m3-3-3 3 3 3`,
  grip: "M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1",
  cropImage: "M6 2v16h16M2 6h16v16M11 13l9-10",
  polygon: "M5 6 16 3 21 15 9 21 3 14ZM3 4h4v4H3zM14 2h3v3h-3zM19 13h3v3h-3zM8 19h3v3H8z",
  bearing: "M12 3 5 20l7-4 7 4Z",
  pencil: "M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16ZM14 6l4 4",
  advance: "M3 12h17M13 5l7 7-7 7",
  ruler: "m3 16 13-13 5 5-13 13zM7 12l3 3m0-6 2 2m1-5 3 3",
  inspect: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6",
  lasso: "M5 15C-1 6 8 2 15 4c9 2 8 11 1 13-4 1-9 0-10-2m0 0c-4-1-3 6 1 4s0-6-1-4Zm2 3q4 5 10 2",
  check: "m5 12 4.5 4.5L19 7",
  eyeOff:
    "m3 3 18 18M9.5 5.5A13 13 0 0 1 12 5c6 0 10 7 10 7a20 20 0 0 1-3.7 4.5M6.1 6.8A19 19 0 0 0 2 12s4 7 10 7c1.8 0 3.5-.6 5-1.4M10 10a3 3 0 0 0 4 4",
  toFront: stack,
  toBack: stack,
  alignLeft: "M3 3v18M7 5h13v5H7zM7 14h8v5H7z",
  alignRight: "M21 3v18M4 5h13v5H4zM9 14h8v5H9z",
  alignTop: "M3 3h18M5 7h5v13H5zM14 7h5v8h-5z",
  alignBottom: "M3 21h18M5 4h5v13H5zM14 9h5v8h-5z",
  aspectRatio: "M14 4h6v6M20 4l-6 6M10 20H4v-6m0 6 6-6",
  linked:
    "m10 13.5 4-4m-6 3-1.5 1.5a3.5 3.5 0 0 0 5 5l3-3a3.5 3.5 0 0 0 0-5m1.5.5 1.5-1.5a3.5 3.5 0 1 0-5-5l-3 3a3.5 3.5 0 0 0 0 5",
  unlinked: "M4 4l16 16M7.5 12.5l-1 1a3.5 3.5 0 0 0 5 5l2-2m-3-10 2-2a3.5 3.5 0 0 1 5 5l-1 1",
  seamWrap: "M9 5H5v14h4m6-14h4v14h-4M8 12h8m-3-3 3 3-3 3",
  centerX: "M12 2v20M3 8h18v8H3V8Z",
  centerY: "M2 12h20M8 3h8v18H8V3Z",
  forward: pair,
  backward: pair,
  duplicate: "M8 8h12v12H8V8ZM4 16H3V3h13v1",
  delete: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  lock: "M5 10h14v11H5V10Zm3 0V6a4 4 0 0 1 8 0v4M12 14v3",
  unlock: "M5 10h14v11H5V10Zm3 0V6a4 4 0 0 1 8 0M12 14v3",
  clip: `${hoodie}M9.5 13.5l1.75 1.75 3.5-3.5`,
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20 15.5A9 9 0 0 1 8.5 4a9 9 0 1 0 11.5 11.5Z",
  front: `${hoodie}M8.8 5.8 12 8.1l3.2-2.3M9 17.6l1.4-3h3.2l1.4 3`,
  back: `${hoodie}M8 5.7c.2 3.6 1.6 5.4 4 6.5 2.4-1.1 3.8-2.9 4-6.5`,
  both: "M5.8 10c0-3.6 5.4-3.6 5.4 0l2 1.2 2.3 5.5-2 .8-1.6-3.4v7H5.1v-7l-1.5 3.4-2-.8 2.3-5.5ZM6.4 10l2.1 1.7 2.1-1.7M11.5 5.6c0-4.1 6-4.1 6 0l2.6 1.6 2.4 6.5-2.2.9-1.9-4v7.3h-2M12 5.7c.3 1.7 1.2 3 2.5 3.7 1.6-.7 2.5-2.1 2.8-3.7",
  compact: "M4 9h16v11H4V9Zm0 0V4h16v5M8 15h8",
  panel: "M4 4h16v16H4V4Zm0 7h16",
  expand: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
  dockLeft: "M4 4h16v16H4V4Zm5 0v16m9-8h-6m3-3-3 3 3 3",
  dockRight: "M4 4h16v16H4V4Zm11 0v16M6 12h6m-3-3 3 3-3 3",
  reset: "M4 10a8 8 0 1 1 0 5M4 4v6h6",
  hand: "M7.5 13V6.5a1.5 1.5 0 0 1 3 0v4.75-7a1.5 1.5 0 1 1 3 0v7-5a1.5 1.5 0 0 1 3 0v5-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-13 3.6l-3-4.7a1.7 1.7 0 0 1 2.6-2.1Z",
  move: "M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4",
  resize: "M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4",
  undo: "M8.5 4.5 3 10l5.5 5.5M3 10h10.5c4.2 0 6.5 2.1 6.5 5.2S17.8 20 14.2 20H12",
  redo: "m15.5 4.5 5.5 5.5-5.5 5.5M21 10H10.5C6.3 10 4 12.1 4 15.2S6.2 20 9.8 20H12",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  fit: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  fullscreen: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M3 3l6 6m6 6 6 6M21 3l-6 6M9 15l-6 6",
  exitFullscreen: "M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6M3 3l6 6m6 6 6 6M21 3l-6 6M9 15l-6 6",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6",
  cloud: "M7 18H5a4 4 0 0 1-.7-7.94A7 7 0 0 1 18 9a4.5 4.5 0 0 1 1 8.9M12 21V11m-4 4 4-4 4 4",
  folder: "M3 7V4h6l3 3h9v14H3V7Zm0 3h18",
  layers: "m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  device: "M3 4h18v13H3zM8 21h8m-4-4v4",
  modified: "M12 3a9 9 0 1 0 .01 0ZM12 7v5l3 2",
  notice: "M12 3 2 21h20L12 3Zm0 6v5m0 3v.1",
  bookmark: "M6 3h12v19l-6-4-6 4V3Z",
  file: "M5 3h9l5 5v13H5V3Zm9 0v6h5",
  chevron: "m9 5 7 7-7 7",
  shapes: "M8 3 2 13h12L8 3Zm8 8a5 5 0 1 1-5 5m5-10h5v5",
  sticker:
    "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v7L13 20H6.5A2.5 2.5 0 0 1 4 17.5Zm9 14v-5a2 2 0 0 1 2-2h5",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
} as const;
export function StudioIcon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3.5 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {Object.hasOwn(highlightedPlanes, name) && (
        <path
          d={highlightedPlanes[name as keyof typeof highlightedPlanes]}
          fill="currentColor"
          fillOpacity=".55"
          stroke="none"
        />
      )}
      <path d={paths[name]} />
    </svg>
  );
}
