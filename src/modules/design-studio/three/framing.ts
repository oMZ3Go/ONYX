import type { BufferGeometry } from "three";

const scale = Math.tan((14 * Math.PI) / 180);
const slope = scale / 1.58;
const step = 10;

const profiles = new WeakMap<Map<string, Float32Array[]>, ReturnType<typeof buildProfile>>();
export function framing(parts: Map<string, BufferGeometry>, keys: Map<string, Float32Array[]>) {
  let profile = profiles.get(keys);
  if (!profile) {
    profile = buildProfile(parts, keys);
    profiles.set(keys, profile);
  }
  return profile;
}
// Reduce each pose to horizontal rings. One envelope covers the entire stride,
// so turning the camera or swinging an arm never pumps the zoom.
function buildProfile(parts: Map<string, BufferGeometry>, keys: Map<string, Float32Array[]>) {
  const rings = Array.from({ length: 6 }, () => new Map<number, number>());
  function include(k: number, a: ArrayLike<number>) {
    const ring = rings[k]!;
    for (let i = 0; i < a.length; i += 3) {
      const y = Math.floor(a[i + 1]! / step) * step;
      const r2 = a[i]! ** 2 + a[i + 2]! ** 2;
      if (r2 > (ring.get(y) ?? 0)) ring.set(y, r2);
    }
  }
  for (const samples of keys.values())
    samples.forEach((f, i) => include(i >= 12 ? 5 : Math.min(i, 4), f));
  include(3, parts.get("hanger")!.attributes.position!.array);
  const profile = rings.map((rows, i) =>
    Array.from(rows, ([y, r2]) => ({ y: y + 52 - (i === 3 ? 49 : 0), r: Math.sqrt(r2) })),
  );
  const bounds = new Float32Array(profile.length);
  let lastPitch = NaN,
    lastAspect = NaN;
  return (pitch: number, aspect: number, weights: Float32Array) => {
    if (pitch !== lastPitch || aspect !== lastAspect) {
      const c = Math.cos(pitch),
        s = Math.sin(pitch);
      const horizontal = Math.hypot(1 / aspect, slope * c);
      for (const [key, rows] of profile.entries()) {
        let extent = 0;
        for (const row of rows)
          for (const y of [row.y, row.y + step]) {
            const { r } = row;
            // At fixed camera pitch the vertical projection reaches its extrema
            // on the near and far meridians. Include perspective foreshortening.
            extent = Math.max(
              extent,
              r * horizontal + y * s * slope,
              Math.abs(c * y - s * r) + (s * y + c * r) * slope,
              Math.abs(c * y + s * r) + (s * y - c * r) * slope,
            );
          }
        bounds[key] = Math.max(
          463 + 22 * Math.abs(s) + (key === 3 ? 48 : 0),
          extent * (key === 3 ? 1.12 : key >= 4 ? 1.105 : 1.036),
        );
      }
      lastPitch = pitch;
      lastAspect = aspect;
    }
    let radius = 0;
    for (let i = 0; i < weights.length; i++)
      radius += weights[i]! * bounds[i >= 12 ? 5 : Math.min(i, 4)]!;
    return radius / scale;
  };
}
