import { hoodLift } from "./hood-view";
export function drawLiftedHood(ctx: CanvasRenderingContext2D, source: CanvasImageSource) {
  ctx.drawImage(source, 0, -hoodLift, 1774, 887);
}
