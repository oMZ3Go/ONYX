import { apply, documentToClient, type SurfaceGeometry } from "./coordinates";
import { rotationHandleOffset } from "./resize";
import type { RotationPreview } from "./rotation";
import "./rotation.css";

export function RotationReadout({
  preview: { frame, snapped },
  geometry,
}: {
  preview: RotationPreview;
  geometry: SurfaceGeometry;
}) {
  const map = documentToClient(geometry);
  const { x, y } = apply(map, { x: frame.centerX, y: frame.centerY });
  const { width, height } = geometry.viewport;
  const radians = (frame.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const w = (frame.width * map.a) / 2;
  const h = (frame.height * map.d) / 2;
  const grip = h + rotationHandleOffset;
  const dx = w * Math.abs(cos) + h * Math.abs(sin);
  const dy = w * Math.abs(sin) + h * Math.abs(cos);
  // Keep the upright badge beyond the selection and grip, with room for a
  // fingertip. Position in viewport pixels so zoom never scales the label.
  const below = y + Math.max(dy, -grip * cos) + 38;
  const above = y - Math.max(dy, grip * cos) - 38;
  const right = x + Math.max(dx, grip * sin) + 60;
  const left = x - Math.max(dx, -grip * sin) - 60;
  const fitsBelow = below < height - 21;
  const fitsAbove = above > 21;
  const beside = !fitsBelow && !fitsAbove;
  const badgeX = beside ? (right < width - 40 || (left < 40 && x < width / 2) ? right : left) : x;
  const badgeY = beside ? y : fitsBelow ? below : above;
  return (
    <span
      className="ds-rotation-readout"
      data-snapped={snapped}
      dir="ltr"
      aria-hidden="true"
      style={{
        left: Math.max(40, Math.min(width - 40, badgeX)),
        top: Math.max(21, Math.min(height - 21, badgeY)),
      }}
    >
      {Math.round(frame.rotationDeg * 10) / 10}°
    </span>
  );
}
