import type { BufferGeometry } from "three";
import { inertia } from "./inertia";
import type { Pose, CameraMemory } from "./view-menu";

// Area-weighted normals from the exact pose used by the pick surface.
// Avoid repeated buffer getters for every corner of every animated face.
function normals(g: BufferGeometry) {
  const indices = g.index!.array,
    pos = g.attributes.position!.array,
    normal = g.attributes.normal!,
    n = normal.array;
  n.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i]!,
      b = 3 * indices[i + 1]!,
      c = 3 * indices[i + 2]!;
    const x = pos[b]! - pos[a]!,
      y = pos[b + 1]! - pos[a + 1]!,
      z = pos[b + 2]! - pos[a + 2]!;
    const u = pos[c]! - pos[a]!,
      v = pos[c + 1]! - pos[a + 1]!,
      w = pos[c + 2]! - pos[a + 2]!;
    const nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u;
    for (let k = i; k < i + 3; k++) {
      const j = indices[k]! * 3;
      n[j] = n[j]! + nx;
      n[j + 1] = n[j + 1]! + ny;
      n[j + 2] = n[j + 2]! + nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i]!,
      y = n[i + 1]!,
      z = n[i + 2]!,
      r = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[i] = x * r;
    n[i + 1] = y * r;
    n[i + 2] = z * r;
  }
  normal.needsUpdate = true;
}
// The two print charts keep independent UVs along the shoulder, side and
// sleeve seams. Where the pattern is sewn, share only the lighting normal.
// In ONYX3D05 the corresponding vertices have the same indices up to the
// front pocket. Find the pairs once on the bind mesh, never by posed proximity.
function sewnNormals(parts: Map<string, BufferGeometry>) {
  const front = parts.get("front")!,
    back = parts.get("back")!;
  const a = front.attributes.position!.array,
    b = back.attributes.position!.array;
  const left = front.attributes.normal!.array,
    right = back.attributes.normal!.array;
  const seams: number[] = [];
  for (let j = 0; j < b.length; j += 3)
    if (a[j] === b[j] && a[j + 1] === b[j + 1] && a[j + 2] === b[j + 2]) seams.push(j);
  return () => {
    for (const j of seams) {
      const x = left[j]! + right[j]!,
        y = left[j + 1]! + right[j + 1]!,
        z = left[j + 2]! + right[j + 2]!;
      const length = Math.sqrt(x * x + y * y + z * z);
      if (length < 0.0001) continue;
      left[j] = right[j] = x / length;
      left[j + 1] = right[j + 1] = y / length;
      left[j + 2] = right[j + 2] = z / length;
    }
  };
}
const fixed = { relaxed: 0, spread: 1, held: 2, hanger: 3 };
export function drape(
  parts: Map<string, BufferGeometry>,
  keys: Map<string, Float32Array[]>,
  memory: CameraMemory,
) {
  let current: Pose = "relaxed",
    play = false,
    phase = memory.phase ?? 0,
    progress = 1;
  const weights = new Float32Array(20),
    from = weights.slice();
  weights[0] = 1;
  const cloth = inertia();
  const join = sewnNormals(parts);
  join();
  let dirty = false,
    held = false;
  function pose(key: Pose, playing: boolean) {
    if (key === current && play === playing) return;
    held = key === current && !playing && play;
    if (key !== current) {
      phase = key === "wave" ? (memory.wave ?? 0) : (memory.phase ?? 0);
      from.set(weights);
      progress = 0;
      current = key;
    }
    dirty = true;
    play = playing;
  }
  function apply(dt: number, frozen: boolean, reduced: boolean) {
    if (frozen) return false;
    const walk = (current === "walk" || current === "wave") && play;
    const secondary = cloth.step(dt);
    if ((held || progress === 1) && !dirty && !walk && !secondary) return false;
    dirty = false;
    if (!held) progress = reduced ? 1 : Math.min(1, progress + dt / 360);
    if (walk) {
      const wave = current === "wave";
      phase = (phase + (dt * 8) / (wave ? 4000 : 32000 / 24)) % 8;
      memory[wave ? "wave" : "phase"] = phase;
    }
    const k = progress * progress * (3 - 2 * progress);
    for (let i = 0; i < weights.length; i++) weights[i] = from[i]! * (1 - k);
    if (current !== "walk" && current !== "wave") {
      const i = fixed[current];
      weights[i] = weights[i]! + k;
    } else {
      const j = Math.floor(phase),
        t = phase - j,
        u = t * t,
        v = u * t;
      // Periodic Catmull-Rom interpolation through the baked cloth poses.
      const blend = [
        -0.5 * t + u - 0.5 * v,
        1 - 2.5 * u + 1.5 * v,
        0.5 * t + 2 * u - 1.5 * v,
        -0.5 * u + 0.5 * v,
      ];
      for (let i = 0; i < 4; i++) {
        const n = (current === "wave" ? 12 : 4) + ((j + i + 7) % 8);
        weights[n] = weights[n]! + blend[i]! * k;
      }
    }
    for (const [name, frames] of keys) {
      const g = parts.get(name)!,
        a = g.attributes.position!,
        dst = a.array;
      dst.fill(0);
      for (let i = 0; i < weights.length; i++) {
        const w = weights[i]!;
        if (!w) continue;
        const f = frames[i]!;
        for (let j = 0; j < dst.length; j++) dst[j] = dst[j]! + w * f[j]!;
      }
      if (cloth.active)
        cloth.bend(
          name,
          frames[0]!,
          dst,
          weights[2]! + weights[3]!,
          current === "walk" || current === "wave" ? 1 : 0,
        );
      a.needsUpdate = true;
      normals(g);
    }
    join();
    return (!held && progress < 1) || walk || cloth.active;
  }
  return {
    pose,
    cloth,
    apply,
    weights,
    get phase() {
      return phase;
    },
    get rack() {
      return weights[3]!;
    },
  };
}
