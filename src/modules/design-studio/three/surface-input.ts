import {
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
  type BufferGeometry,
  type ShaderMaterial,
} from "three";
import { screenFrame, type Anchor, type ScreenFrame } from "./screen-frame";
import { alignment, material } from "./alignment";
import { garmentCenter } from "../grid";
import { clothRay } from "./cloth-ray";
import { type EditorController } from "../editor/controller";
import type { DesignObject } from "../editor/document";
import type { Side } from "../types";
import { onDecorationSurface } from "../editor/decoration-surface";
import { vectorRegistration } from "../editor/garment-parts";
import { pressIntent, withinFrame } from "../editor/gesture-intent";
import { rotateSelection } from "../editor/rotation";
import { selectionFrame, resizeSelection } from "../editor/resize";
import { isHood } from "../editor/hood-view";
import { charts, clothSide, type Chart } from "./mapping";

type Cloth = Mesh<BufferGeometry, ShaderMaterial>;
type UV = { x: number; y: number };
type Hit = UV & { chart: Chart };
type Grip = "move" | "resize" | "rotate";
type Press = {
  intent: ReturnType<typeof pressIntent>;
  start: Hit | null;
  grip?: Grip;
  captured?: ScreenFrame;
  pointer: UV;
  snapping?: ReturnType<typeof alignment>;
  samples: Hit[];
  origin: UV;
  ids: readonly string[];
  side: Side;
  revision: number;
  additive: boolean;
  transaction?: number;
  valid?: Hit;
  previous: UV;
  lastPointer?: PointerEvent;
  tapped: Hit | null;
};

const tile = (x: number, y: number) => Math.floor(x / 32) + 64 * Math.floor(y / 32);
// Build once in the static registered charts. Interpolate the CURRENT triangle,
// including the cuff and sleeve deformations, each time an anchor is displayed.
function indexChart(m: Cloth) {
  const {
    index,
    attributes: { uv, position },
  } = m.geometry;
  const cells = new Map<number, number[]>();
  for (let i = 0; i < index!.count; i += 3) {
    const a = index!.getX(i),
      b = index!.getX(i + 1),
      c = index!.getX(i + 2);
    const x = uv!.getX(a),
      y = uv!.getY(a),
      s = uv!.getX(b),
      t = uv!.getY(b),
      u = uv!.getX(c),
      v = uv!.getY(c);
    if (Math.abs((s - x) * (v - y) - (t - y) * (u - x)) < 0.001) continue;
    for (
      let col = Math.floor(Math.min(x, s, u) / 32);
      col <= Math.floor(Math.max(x, s, u) / 32);
      col++
    )
      for (
        let row = Math.floor(Math.min(y, t, v) / 32);
        row <= Math.floor(Math.max(y, t, v) / 32);
        row++
      ) {
        const k = col + row * 64;
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(i);
      }
  }
  const vertex = (i: number) => new Vector3().fromBufferAttribute(position!, i);
  return (x: number, y: number) => {
    let pt: Vector3 | undefined;
    for (const i of cells.get(tile(x, y)) ?? []) {
      const a = index!.getX(i),
        b = index!.getX(i + 1),
        c = index!.getX(i + 2);
      const ax = uv!.getX(a),
        ay = uv!.getY(a),
        bx = uv!.getX(b) - ax,
        by = uv!.getY(b) - ay,
        cx = uv!.getX(c) - ax,
        cy = uv!.getY(c) - ay;
      const det = bx * cy - cx * by;
      const f = ((x - ax) * cy - (y - ay) * cx) / det,
        g = (bx * (y - ay) - by * (x - ax)) / det;
      if (f < -0.00001 || g < -0.00001 || f + g > 1.00001) continue;
      pt = vertex(a)
        .multiplyScalar(1 - f - g)
        .addScaledVector(vertex(b), f)
        .addScaledVector(vertex(c), g);
    }
    return pt?.applyMatrix4(m.matrixWorld);
  };
}

export function surfaceInput(
  canvas: HTMLCanvasElement,
  controller: EditorController,
  meshes: Map<string, Cloth>,
  cam: PerspectiveCamera,
  pick: (hit: Hit[], additive: boolean) => void,
  invalidate: () => void,
  signal: AbortSignal,
  interaction: () => { guides: { smart: boolean; rotation: boolean } },
) {
  const host = canvas.parentElement!,
    controls = host.querySelector<HTMLElement>(".ds-cloth-handles")!;
  const buttons = Array.from(controls.querySelectorAll<HTMLButtonElement>("[data-grip]"));
  const indices = new Map<Chart, ReturnType<typeof indexChart>>();
  const ray = new Raycaster(),
    trace = clothRay(meshes);
  let projected: ScreenFrame | undefined;
  const outline = controls.querySelector<HTMLElement>(".ds-screen-frame")!;
  const guide = controls.querySelector<SVGPathElement>("path")!;
  const angleTip = controls.querySelector<HTMLElement>("output")!;
  let pending: Press | undefined;
  function hit(x: number, y: number): Hit | null {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new Vector2((2 * (x - rect.left)) / rect.width - 1, 1 - (2 * (y - rect.top)) / rect.height),
      cam,
    );
    const first = trace(ray.ray);
    if (!first || !clothSide(first.name)) return null;
    return { x: first.x, y: first.y, chart: first.name as Chart };
  }
  function allowed(o: DesignObject, h: Hit) {
    if (!o.visible || o.locked || !o.opacity) return false;
    if (controller.getSnapshot().project.garment.registration !== vectorRegistration) return true;
    if (o.garmentPart && isHood(o.garmentPart) !== (h.chart === "hood" || h.chart === "rim"))
      return false;
    return onDecorationSurface(
      charts[h.chart],
      h.x,
      h.y,
      true,
      o.garmentPart,
      h.chart === "back" && !!o.garmentPart,
    );
  }
  function selected(side: Side) {
    const s = controller.getSnapshot();
    return s.selection[side]
      .map((id) => s.project.sides[side].objectsById[id]!)
      .filter((o) => o?.visible && !o.locked);
  }
  const frame = (o: DesignObject) => controller.getSnapshot().transient[o.id] ?? o.transform;
  function preview() {
    const state = controller.getSnapshot(),
      side = state.activeSide,
      items = selected(side);
    const rect = canvas.getBoundingClientRect();
    const last = projected;
    projected = undefined;
    guide.removeAttribute("d");
    angleTip.hidden = true;
    if (items.length)
      for (const [name, m] of meshes) {
        if (!m.visible || clothSide(name) !== side) continue;
        const chart = name as Chart;
        const matching = items.filter(
          (o) => !o.garmentPart || isHood(o.garmentPart) === (chart === "rim" || chart === "hood"),
        );
        if (!matching.length) continue;
        if (!indices.has(chart)) indices.set(chart, indexChart(m));
        const chartPoint = indices.get(chart)!;
        function project(x: number, y: number): Anchor | undefined {
          const pt = chartPoint(x, y)?.project(cam);
          if (!pt) return;
          return {
            x,
            y,
            chart,
            left: ((1 + pt.x) * rect.width) / 2,
            top: ((1 - pt.y) * rect.height) / 2,
          };
        }
        function visible(a: Anchor) {
          if (
            a.left < 0 ||
            a.top < 0 ||
            a.left > rect.width ||
            a.top > rect.height ||
            !matching.some((o) => allowed(o, a))
          )
            return false;
          const front = hit(a.left + rect.left, a.top + rect.top);
          return !!front && front.chart === chart && Math.hypot(front.x - a.x, front.y - a.y) < 12;
        }
        const box = selectionFrame(matching.map(frame));
        const f = screenFrame(box, project, visible, last?.angle);
        if (!f) continue;
        projected = f;
        outline.style.width = f.width + "px";
        outline.style.height = f.height + "px";
        outline.style.transform =
          "translate(" +
          (f.mid.left - f.width / 2) +
          "px," +
          (f.mid.top - f.height / 2) +
          "px) rotate(" +
          f.angle +
          "rad)";
        const snap = pending?.snapping;
        if (snap) {
          let path = "";
          for (const axis of ["x", "y"] as const) {
            const line = snap.lines[axis];
            if (line === null) continue;
            let connected = false;
            for (let i = -20; i <= 20; i++) {
              const x = axis === "x" ? line : box.centerX + i * 13,
                y = axis === "y" ? line : box.centerY + i * 13;
              const a = project(x, y);
              if (
                !a ||
                material(side, a, chart === "rim" || chart === "hood") !== snap.region ||
                !visible(a)
              ) {
                connected = false;
                continue;
              }
              path += (connected ? "L" : "M") + a.left + " " + a.top;
              connected = true;
            }
          }
          guide.setAttribute("d", path);
        }
        const rotation = state.rotationPreview;
        if (rotation) {
          angleTip.hidden = false;
          angleTip.dataset.snapped = String(rotation.snapped);
          angleTip.textContent = Number(rotation.frame.rotationDeg.toFixed(1)) + "°";
          angleTip.style.left = Math.max(34, Math.min(rect.width - 34, f.rotate.left + 44)) + "px";
          angleTip.style.top = Math.max(15, Math.min(rect.height - 15, f.rotate.top)) + "px";
          if (rotation.snapped)
            guide.setAttribute(
              "d",
              "M" + f.mid.left + " " + f.mid.top + "L" + f.rotate.left + " " + f.rotate.top,
            );
        }
        for (const b of buttons) {
          const a = f[b.dataset.grip as Grip];
          let x = Math.max(22, Math.min(rect.width - 22, a.left));
          const y = Math.max(22, Math.min(rect.height - 22, a.top));
          if (b.dataset.grip !== "move" && Math.hypot(x - f.move.left, y - f.move.top) < 40)
            x = Math.max(22, Math.min(rect.width - 22, x + (x > rect.width / 2 ? -48 : 48)));
          b.style.transform = "translate(" + (x - 22) + "px," + (y - 22) + "px)";
        }
        break;
      }
    controls.hidden = !projected;
  }
  function down(e: PointerEvent, grip?: Grip) {
    if (e.button !== 0 || pending) return;
    const side = controller.getSnapshot().activeSide,
      items = selected(side),
      state = controller.getSnapshot();
    const rect = canvas.getBoundingClientRect();
    const pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const tapped = hit(e.clientX, e.clientY);
    const within = projected?.contains(pointer.x, pointer.y);
    // A press in a selected frame owns a drag even where the rectangle
    // crosses an opening. Keep the unmodified ray for a distinct click.
    const anchor = (grip || (within && !tapped)) && projected?.move;
    const start = anchor || tapped;
    const owned =
      start &&
      charts[start.chart] === side &&
      items.some((o) => allowed(o, start) && (withinFrame(frame(o), start) || within));
    const mode = grip || (owned ? "move" : undefined);
    // Never extend an alpha hit across an opening, seam or interior.
    const samples: Hit[] = [];
    if (tapped) {
      samples.push(tapped);
      const r = e.pointerType === "touch" ? 5 : 2.6;
      for (let i = 0; i < 8; i++) {
        const nearby = hit(
          e.clientX + r * Math.cos((i * Math.PI) / 4),
          e.clientY + r * Math.sin((i * Math.PI) / 4),
        );
        if (
          nearby &&
          nearby.chart === tapped.chart &&
          Math.hypot(nearby.x - tapped.x, nearby.y - tapped.y) < 22
        )
          samples.push(nearby);
      }
    }
    pending = {
      pointer,
      captured: projected,
      samples,
      intent: pressIntent(e, mode ? host : undefined),
      grip: mode,
      start,
      origin: { x: 0, y: 0 },
      previous: { x: e.clientX, y: e.clientY },
      tapped,
      side,
      ids: state.selection[side],
      revision: state.project.revision,
      additive: e.shiftKey || e.ctrlKey || e.metaKey,
    };
    if (anchor)
      pending.origin = {
        x: e.clientX - (rect.left + anchor.left),
        y: e.clientY - (rect.top + anchor.top),
      };
    if (mode) host.dataset.editing = "true";
    return mode;
  }
  function move(e: PointerEvent) {
    const p = pending;
    if (!p || p.intent.pointer !== e.pointerId) return false;
    const moved = p.intent.cross(e.clientX, e.clientY);
    if (!moved) return true;
    if (!p.grip || !p.start) return false;
    p.lastPointer = e;
    const state = controller.getSnapshot();
    if (
      p.ids !== state.selection[p.side] ||
      p.side !== state.activeSide ||
      p.revision !== state.project.revision ||
      p.additive
    )
      return true;
    if (!p.transaction) {
      if (!controller.begin()) return true;
      p.transaction = controller.getGesture()!.id;
    }
    const g = controller.getGesture();
    if (!g || g.id !== p.transaction) return true;
    const box = selectionFrame(Object.values(g.before));
    if (p.captured && p.grip !== "move") {
      const f = p.captured,
        rect = canvas.getBoundingClientRect();
      const current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (p.grip === "resize") {
        const delta = f.toChart(current.x - p.pointer.x, current.y - p.pointer.y);
        controller.preview(resizeSelection(g.before, box, "se", delta), g.id);
      } else {
        const map = (p: UV) => {
          const d = f.toChart(p.x - f.pivot.left, p.y - f.pivot.top);
          return { x: box.centerX + d.x, y: box.centerY + d.y };
        };
        const old = state.rotationPreview;
        const next = rotateSelection(
          g.before,
          box,
          map(p.pointer),
          map(current),
          old?.snapped ? old.frame.rotationDeg : null,
          interaction().guides.rotation && !e.altKey,
        );
        controller.preview(next.transforms, g.id, next.preview);
      }
      return true;
    }
    // Check the intervening cloth too. A single fast event can cross the gap
    // between an arm and the torso even though both endpoints are on Rest.
    const deltaX = e.clientX - p.previous.x,
      deltaY = e.clientY - p.previous.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(deltaX, deltaY) / 10));
    if (steps > 180) return true;
    let cursor = p.valid ?? p.start;
    const targets = selected(p.side);
    for (let i = 1; i <= steps; i++) {
      const next = hit(
        p.previous.x + (deltaX * i) / steps - p.origin.x,
        p.previous.y + (deltaY * i) / steps - p.origin.y,
      );
      if (!next || next.chart !== p.start.chart || !targets.some((o) => allowed(o, next)))
        return true;
      if (Math.hypot(cursor.x - next.x, cursor.y - next.y) > 165) return true;
      cursor = next;
    }
    p.previous = { x: e.clientX, y: e.clientY };
    p.valid = cursor;
    let d = { x: cursor.x - p.start.x, y: cursor.y - p.start.y };
    if (interaction().guides.smart && p.captured) {
      const doc = state.project.sides[p.side];
      p.snapping ??= alignment(
        p.side,
        material(p.side, p.start, p.start.chart === "rim" || p.start.chart === "hood"),
        garmentCenter(p.side, doc.space),
        box,
        doc.layerOrder.filter((id) => !p.ids.includes(id)).map((id) => doc.objectsById[id]!),
        { x: p.captured.scaleX, y: p.captured.scaleY },
      );
      d = p.snapping.move(d, e.altKey);
    }
    controller.preview(
      Object.fromEntries(
        Object.entries(g.before).map(([id, t]) => [
          id,
          { ...t, centerX: t.centerX + d.x, centerY: t.centerY + d.y },
        ]),
      ),
      g.id,
    );
    return true;
  }
  function finish(success = false) {
    const p = pending;
    if (!p) return;
    pending = undefined;
    delete host.dataset.editing;
    const click = p.intent.click;
    p.intent.end();
    const s = controller.getSnapshot();
    if (p.transaction && p.transaction === controller.getGesture()?.id) {
      if (success) controller.finish(p.transaction);
      else controller.cancel();
    } else if (
      success &&
      !p.transaction &&
      click &&
      p.revision === s.project.revision &&
      p.ids === s.selection[p.side] &&
      (!p.grip || p.grip === "move")
    ) {
      pick(p.samples, p.additive);
    }
    invalidate();
  }
  const modifier = (e: KeyboardEvent) => {
    const pointer = pending?.lastPointer;
    if (e.key !== "Alt" || !pointer || !pending?.transaction) return;
    move(
      new PointerEvent("pointermove", {
        clientX: pointer.clientX,
        clientY: pointer.clientY,
        pointerId: pointer.pointerId,
        altKey: e.altKey,
      }),
    );
  };
  window.addEventListener("keydown", modifier, { signal });
  window.addEventListener("keyup", modifier, { signal });
  signal.addEventListener("abort", () => finish(), { once: true });
  return {
    down,
    move,
    finish,
    preview,
    get frozen() {
      return !!pending && (!!pending.grip || (!!pending.tapped && pending.intent.click));
    },
    get stale() {
      return !!pending?.transaction && controller.getGesture()?.id !== pending.transaction;
    },
  };
}
