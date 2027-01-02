import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { clothRay } from "./cloth-ray";
import { clothSide } from "./mapping";
import { Box3, Vector3, Mesh, Ray } from "three";
import { geometry } from "./geometry";
import { framing } from "./framing";
import { drape } from "./deform";

async function readPattern() {
  const bytes = readFileSync("public/studio-3d/hoodie-v6.bin");
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
  try {
    return await geometry(new AbortController().signal);
  } finally {
    vi.unstubAllGlobals();
  }
}

it("preserves the registered cuts through the authored poses, freezing and three walk loops", async () => {
  const { parts, keys } = await readPattern();
  const motion = drape(parts, keys, {});
  const fit = framing(parts, keys);
  const inFrame = () => {
    for (const pitch of [-1.5, -0.82, 0.045, 0.86, 1.5]) {
      const c = Math.cos(pitch),
        s = Math.sin(pitch),
        tan = Math.tan((14 * Math.PI) / 180) / 1.58;
      const aspect = pitch === 0.045 ? 0.44 : 1.55;
      const radius = fit(pitch, aspect, motion.weights) * 1.58;
      let nearest = Infinity;
      for (const g of parts.values()) {
        if (g === parts.get("hanger") && motion.rack === 0) continue;
        const a = g.attributes.position!.array;
        for (let j = 0; j < a.length; j += 3) {
          const y = a[j + 1]! + 52 - 49 * motion.rack,
            r = Math.hypot(a[j]!, a[j + 2]!);
          nearest = Math.min(
            nearest,
            (radius - y * s) * tan - r * Math.hypot(1 / aspect, c * tan),
            (radius - y * s - r * c) * tan - Math.abs(y * c - s * r),
            (radius - y * s + r * c) * tan - Math.abs(y * c + s * r),
          );
        }
      }
      expect(nearest).toBeGreaterThan(0);
    }
  };
  const back = parts.get("back")!;
  const chart = back.attributes.uv!.array.slice();
  const positions = () => back.attributes.position!.array;
  const extents = () => new Box3().setFromArray(positions()).getSize(new Vector3());
  const start = extents();
  motion.pose("spread", false);
  motion.apply(0, false, true);
  expect(extents().x / start.x).toBeGreaterThan(1.56);
  expect(extents().x / start.x).toBeLessThan(1.72);
  inFrame();
  motion.pose("hanger", false);
  motion.apply(0, false, true);
  expect(motion.rack).toBe(1);
  expect(keys.has("hanger")).toBe(false);
  motion.pose("held", false);
  motion.apply(0, false, true);
  expect(extents().y / start.y).toBeGreaterThan(0.94);
  expect(extents().y / start.y).toBeLessThan(1.07);
  inFrame();
  motion.pose("walk", true);
  motion.apply(0, false, true);
  const first = positions().slice();
  const walkingDistance = fit(0.045, 0.44, motion.weights);
  for (let loop = 0; loop < 3; loop++) {
    for (let i = 1; i <= 16; i++) {
      motion.apply(2000 / 24, false, true);
      expect(fit(0.045, 0.44, motion.weights)).toBeCloseTo(walkingDistance, 3);
      if (loop === 0 && i % 4 === 0) inFrame();
      if (i === 4) {
        const sample = positions().slice();
        expect(Math.abs(sample[14450 * 3 + 2]! - first[14450 * 3 + 2]!)).toBeGreaterThan(100);
        expect(motion.apply(100, true, false)).toBe(false);
        expect(positions().every((n, j) => n === sample[j])).toBe(true);
      }
    }
    expect(positions().every((n, j) => Math.abs(n - first[j]!) < 0.0002)).toBe(true);
  }
  expect(back.attributes.uv!.array.every((n, i) => n === chart[i])).toBe(true);

  motion.pose("wave", true);
  motion.apply(0, false, true);
  const wave = positions().slice();
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 40; j++) {
      motion.apply(100, false, true);
      if (i === 0 && j % 10 === 4) inFrame();
      if (j === 18) expect(positions().some((v, k) => Math.abs(v - wave[k]!) > 6)).toBe(true);
    }
    expect(positions().every((v, k) => Math.abs(v - wave[k]!) < 0.001)).toBe(true);
  }

  for (const g of parts.values()) g.dispose();
});

it("occludes interior ink, freezes the live surface and returns to the authored cut after reversals", async () => {
  const { parts, keys } = await readPattern();
  const motion = drape(parts, keys, {});
  const positions = () => parts.get("back")!.attributes.position!.array;
  const meshes = new Map(Array.from(parts, ([name, g]) => [name, new Mesh(g)] as const));
  meshes.get("hanger")!.visible = false;
  const cast = clothRay(meshes);
  const ray = (from: Vector3, to: Vector3) => cast(new Ray(from, to.clone().sub(from).normalize()));
  const fromInside = () => {
    // Shoot through the open hem toward both printed panels.
    for (const x of [-55, 0, 55])
      for (const side of [-1, 1]) {
        const face = ray(new Vector3(x, -570, 0), new Vector3(x, 0, side * 190));
        expect(face?.name).toBe("inside");
      }
    for (const s of [-1, 1]) {
      expect(ray(new Vector3(0, 0, s * 800), new Vector3())?.name).toBe(s === 1 ? "front" : "back");
      // Template vertices on the two longitudinal edges of each cuff.
      const first = 10670 + (s === 1 ? 0 : 4214) + 3773 + 4 * 49;
      const pos = parts.get("front")!.attributes.position!;
      const centre = new Vector3()
        .fromBufferAttribute(pos, first)
        .lerp(new Vector3().fromBufferAttribute(pos, first + 48), 0.5);
      for (const z of [-100, 100]) {
        const hit = ray(centre, centre.clone().add(new Vector3(0, 0, z)));
        expect(hit).toBeDefined();
        expect(clothSide(hit!.name)).toBeFalsy();
      }
    }
  };
  fromInside();
  for (const name of ["hood", "rim", "lining"]) meshes.get(name)!.visible = false;
  fromInside();
  for (const name of ["hood", "rim", "lining"]) meshes.get(name)!.visible = true;
  const bind = positions().slice();
  motion.cloth.turn(1, 0.5);
  expect(motion.apply(50, false, false)).toBe(false);
  motion.cloth.enable(true);
  motion.cloth.turn(2, 0.7);
  expect(motion.apply(16, false, false)).toBe(true);
  const affected = positions().slice();
  expect(affected.some((v, i) => Math.abs(v - bind[i]!) > 10)).toBe(true);
  expect(motion.apply(32, true, false)).toBe(false);
  expect(positions().every((v, i) => v === affected[i])).toBe(true);
  motion.cloth.turn(-4, -0.9);
  motion.apply(9000, false, false);
  fromInside();
  motion.cloth.enable(false);
  expect(motion.apply(16, false, false)).toBe(true);
  for (let i = 0; i < 80 && motion.cloth.active; i++) motion.apply(24, false, false);
  expect(motion.cloth.active).toBe(false);
  expect(positions().every((v, i) => v === bind[i])).toBe(true);
  for (const m of meshes.values()) if (!Array.isArray(m.material)) m.material.dispose();
  for (const g of parts.values()) g.dispose();
});

it("translates in the garment frame, preserving sewn vertices and settling to the exact bind pose", async () => {
  const { parts, keys } = await readPattern();
  const shape = drape(parts, keys, {});
  const back = parts.get("back")!,
    rest = keys.get("back")![0]!;
  const positions = () => back.attributes.position!.array;
  const sleeve = [16, 40, 82].map((row) => (10670 + 49 * row + 24) * 3);
  const probes = [...sleeve, 3 * (9797 + 6 * 97 + 48)];
  const uv = back.attributes.uv!.array.slice();
  const channel = back.attributes.seam!;
  expect(channel.getX(10670 + 24)).toBe(0);
  expect(channel.getX(10670 + 24 + 49 * 40)).toBeGreaterThan(35);
  const turn = shape.cloth;
  turn.translate(0.08, 0.02, 0, 0, 16);
  expect(shape.apply(16, false, false)).toBe(false);
  turn.enable(true);
  for (const [x, y, yaw, axis, sign] of [
    [0.035, 0, 0, 0, -1],
    [0, 0.03, 0, 1, 1],
    [0.03, 0, Math.PI / 2, 2, 1],
    [-0.03, 0.02, Math.PI, 0, -1],
  ] as const) {
    for (let i = 0; i < 5; i++) {
      turn.translate(x, y, yaw, 0, 16);
      expect(shape.apply(16, false, false)).toBe(true);
    }
    const before = positions().slice();
    const displacement = probes.map((j) => (before[j + axis]! - rest[j + axis]!) * sign);
    expect(Math.min(...displacement)).toBeGreaterThan(2);
    expect(displacement[2]).toBeGreaterThan(displacement[0]!);
    const hood = parts.get("hood")!.attributes.position!.array;
    const h = 3 * (89 * 19 + 44) + axis;
    expect((hood[h]! - keys.get("hood")![0]![h]!) * sign).toBeGreaterThan(2);
    const f = parts.get("front")!.attributes.position!.array;
    for (const row of [0, 14, 39, 74, 85]) {
      const j = (10670 + 49 * row) * 3;
      expect(f.slice(j, j + 3)).toEqual(before.slice(j, j + 3));
    }
    expect(shape.apply(30, true, false)).toBe(false);
    expect(positions().every((n, i) => n === before[i])).toBe(true);
    turn.translate(-x, -y, yaw, 0, 16);
    turn.release();
    expect(shape.apply(25, false, false)).toBe(true);
    for (let i = 0; i < 140 && turn.active; i++) shape.apply(16, false, false);
    expect(turn.active).toBe(false);
    expect(positions().every((n, i) => n === rest[i])).toBe(true);
    expect(shape.apply(1000, false, false)).toBe(false);
  }
  expect(back.attributes.uv!.array.every((n, i) => n === uv[i])).toBe(true);
  for (const g of parts.values()) g.dispose();
});
