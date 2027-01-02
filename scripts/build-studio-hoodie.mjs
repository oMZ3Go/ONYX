// Original ONYX cut v1. Units are registered preview pixels, Y down during drafting.
// U increases to the observer's right on each flat face. Only the world X changes
// sign between the front and back charts. All joins are drafted before quantization.
import sharp from "sharp";
import { Buffer } from "node:buffer";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { Vector3 } from "three";
import console from "node:console";

const { abs, sin, cos, PI, sqrt, exp, max, min, pow } = Math;
const clamp = (t) => min(1, max(0, t)),
  mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const bell = (x, w) => exp(-((x / w) ** 2));
const panels = new Map();
const front = "front",
  back = "back",
  hood = "hood",
  rim = "rim",
  inside = "inside",
  shell = "shell";
const point = (x, y, z, u = 0, v = 0, ao = 1, rib = 0) => [x, y, z, u, v, ao, rib];
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
function grid(name, n, m, sample, flip = false) {
  if (!panels.has(name)) panels.set(name, { points: [], indices: [] });
  const { points, indices } = panels.get(name),
    base = points.length;
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const p = sample(i / n, j / m);
      if (!p.every(Number.isFinite)) throw Error(name + " invalid sample " + i + "," + j);
      points.push(p);
      if (i * j) {
        const d = base + j * (n + 1) + i,
          a = d - n - 2,
          b = a + 1,
          c = d - 1;
        if (flip) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
}
// Raised piping follows the same artwork chart as the panel it is sewn to.
function cord(name, count, sample, radius = 1.6, shade = 0.72) {
  const curve = Array.from({ length: count + 1 }, (_, i) => sample(i / count));
  const pos = (i) => new Vector3(...curve[min(count, max(0, i))].slice(0, 3));
  let normal = new Vector3(0, 0, 1);
  const basis = curve.map((_, i) => {
    const tangent = pos(i + 1)
      .sub(pos(i - 1))
      .normalize();
    if (abs(tangent.dot(normal)) > 0.98) normal = new Vector3(1, 0, 0);
    const cross = tangent.clone().cross(normal).normalize();
    normal = cross.clone().cross(tangent).normalize();
    return [normal, cross];
  });
  grid(name, 6, count, (u, v) => {
    const i = Math.round(v * count),
      [a, b] = basis[i],
      p = curve[i],
      ang = 2 * PI * u;
    const d = a
      .clone()
      .multiplyScalar(cos(ang) * radius)
      .addScaledVector(b, sin(ang) * radius);
    return point(p[0] + d.x, p[1] + d.y, p[2] + d.z, p[3], p[4], shade);
  });
}
// Measure the immutable vector boundaries in independent horizontal and
// vertical cross-sections. Resolve the old shoulder and cuff asymmetries here,
// before bending the physical sleeve. No camera-space registration.
const source = async (name) =>
  JSON.parse(await readFile("src/modules/design-studio/editor/" + name + ".json", "utf8"));
const flat = await source("vector-hoodie-geometry"),
  cuts = await source("hood-body"),
  regions = await source("hoodie-regions");
async function profile(path) {
  const scale = 3,
    width = 1774 * scale,
    height = 887 * scale;
  const img = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        width +
        '" height="' +
        height +
        '" viewBox="0 0 1774 887"><path d="' +
        path +
        '"/></svg>',
    ),
  )
    .extractChannel("alpha")
    .raw()
    .toBuffer();
  const l = new Float32Array(height).fill(Infinity),
    r = new Float32Array(height).fill(-Infinity),
    top = new Float32Array(width).fill(Infinity),
    bottom = new Float32Array(width).fill(-Infinity);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (img[y * width + x] >= 128) {
        l[y] = min(l[y], x / scale);
        r[y] = max(r[y], (x + 1) / scale);
        top[x] = min(top[x], y / scale);
        bottom[x] = max(bottom[x], (y + 1) / scale);
      }
  const read = (a) => (x, fallback) => {
    const v = a[Math.floor(x * scale)];
    return Number.isFinite(v) ? v : fallback;
  };
  return { left: read(l), right: read(r), top: read(top), bottom: read(bottom) };
}
const templates = {};
const frontCuts = flat.front.parts;
const hoodTop = await profile(frontCuts["hood-crown"]);
const facings = {
  1: await profile(frontCuts["hood-wearer-left"]),
  "-1": await profile(frontCuts["hood-wearer-right"]),
};
for (const [f, parts] of [
  [1, flat.front.parts],
  [-1, flat.back.parts],
]) {
  templates[f] = {
    torso: await profile(f === 1 ? parts.torso.split("ZM")[0] + "Z" : cuts.torso),
    sleeve: await profile(parts["sleeve-wearer-right"] + parts["sleeve-wearer-left"]),
    cuff: await profile(parts["cuff-wearer-right"] + parts["cuff-wearer-left"]),
    belt: await profile(parts.waistband),
    hood: await profile(regions[f === 1 ? "front" : "back"].hood.path),
  };
}
const joint = 0.48;
// Horizontal rays near an armhole can also hit the torso below the armpit.
// Pin each corner in the registered cut before interpolating the adjacent rows.
const frontShoulder = { 1: [1180.757, 205.733], "-1": [592.026, 205.531] };
const rearShoulder = { 1: [1192.06, 215.414], "-1": [581.619, 215.195] };
const armhole = { 1: [1199.14, 485.569], "-1": [575.283, 486.194] };
const rearArmhole = { 1: [1195.507, 498.883], "-1": [577.716, 497.7] };
function torso(f, r, t) {
  const a = abs(r),
    h = 1 - a;
  const neck = smooth((0.5 - a) / 0.33);
  const neckY = f > 0 ? 225 - 69 * (a / 0.52) ** 2 : 136 + 17 * (a / 0.52) ** 2;
  const top = mix(156 + 68 * clamp((a - 0.5) * 2) ** 1.35, neckY, smooth((0.56 - a) * 10));
  const sign = f * Math.sign(r),
    pattern = templates[f].torso;
  const side = sign || 1;
  const [sx, sy] = (f > 0 ? frontShoulder : rearShoulder)[side];
  const [axUV, ayUV] = (f > 0 ? armhole : rearArmhole)[side];
  const start = abs(sx - 887);
  const topUV = a === 1 ? sy : pattern.top(887 + f * r * start, sy);
  const edge = sin(PI * clamp(t / joint));
  const under = smooth((t - 0.35) / 0.2);
  const ax = 291 - 24 * edge + 14 * under - 23 * smooth((t - 0.85) / 0.15);
  const w = ax + 3 * sin(16 * t) * sin(t * PI) + 4 * bell(t - 0.95, 0.043);
  const x = w * r;
  const y =
    mix(top, 798, t) +
    sin(PI * t) * (4 * sin(6 * r + t * 2) + 2 * sin(12 * r - 3 * t)) * h +
    4 * sin(5 * r + 1) * t ** 4;
  const depth = (144 + 14 * bell(t - 0.43, 0.26) - 12 * t) * (f > 0 ? 1 : 0.94);
  const round = pow(max(0, 1 - a ** 3), 0.46);
  const edgeZ = 101 * edge ** 0.55;
  const shoulder = (1 - (1 - clamp(t / 0.23)) ** 3) ** 0.56;
  const neckZ = neck * 70 + 36 * clamp((0.55 - a) * 8);
  const zbase = mix(neckZ, depth * round, shoulder);
  const armpit = bell(t - joint, 0.13) * smooth((a - 0.53) / 0.41);
  const tension = a - 0.83 + 0.33 * (t - 0.46) + 0.026 * sin(17 * t + f);
  const fold =
    (10 * bell(tension, 0.045) - 11 * bell(tension - 0.067, 0.05)) * bell(t - 0.59, 0.29);
  const drape =
    (4 * sin(11 * r + 1.3 * t + f) +
      2.4 * sin(20 * r - 3 * t + f) +
      1.4 * sin(31 * r + sin(7 * t))) *
    smooth(t / 0.4);
  const drag =
    bell(t - 0.31, 0.19) *
    (9 * bell(a - 0.7 + 0.83 * (t - 0.32), 0.077) -
      7 * bell(a - 0.76 + 0.82 * (t - 0.32), 0.042) +
      6 * bell(a - 0.77 + 0.55 * (t - 0.29), 0.04)) *
    smooth(a * 3);
  const waist = t - 0.79 + 0.14 * r + 0.022 * sin(5 * r - 2 * f);
  const sag = bell(r - 0.48, 0.6) * (7 * bell(waist, 0.047) - 6 * bell(waist - 0.041, 0.022));
  const bunch =
    bell(t - 0.89, 0.11) *
    (5 * sin(48 * t + 5 * r + 1.6 * sin(6 * r)) + 2 * sin(86 * t - 11 * r)) *
    (0.12 + a);
  const crease = 7 * bell(t - 0.965 + 0.017 * sin(7 * r + f), 0.018) - 5 * bell(t - 0.995, 0.012);
  const z =
    f *
    (sqrt(zbase * zbase + (edgeZ * a ** 5) ** 2) +
      (fold + drag + sag + drape + bunch + crease - 12 * armpit) * smooth(h * 8) * smooth(t * 14));
  const end = sign > 0 ? (f > 0 ? 1177.919 : 1177.835) : f > 0 ? 595.067 : 595.456;
  const hemX = mix(887, end, a);
  const bottom = templates[f].belt.top(hemX, f > 0 ? 806.4 : 807.25);
  const v =
    mix(topUV, bottom, t) +
    a ** 4 * (ayUV - mix(sy, bottom, joint)) * (t < joint ? t / joint : (1 - t) / (1 - joint));
  const edgeX =
    t === joint && a === 1
      ? axUV
      : sign > 0
        ? pattern.right(min(v, 803), sx)
        : pattern.left(min(v, 803), sx);
  const influence =
    smooth((a - 0.22) / 0.78) * smooth(t / 0.085) * (1 - smooth((t - 0.976) / 0.024));
  const u = mix(887, mix(mix(sx, end, t), edgeX, influence), a);
  return point(
    x,
    y,
    z,
    u,
    v,
    1 - 0.34 * armpit - 0.23 * edge * a ** 5 - 0.17 * bell(t - 0.998, 0.01),
  );
}
function band(f, r, t) {
  const p = torso(f, r, 1),
    flute = 1.8 * sin(r * 47 + 1) * sin(PI * t);
  const belt = templates[f].belt;
  const edgeR = f * r > 0;
  const hemX = edgeR ? 1160 : 613;
  const bottomY = belt.bottom(mix(887, hemX, abs(r)), f > 0 ? 880 : 873);
  const v = mix(p[4], bottomY, t);
  const edgeU = edgeR ? belt.right(v, hemX) : belt.left(v, hemX);
  const u = mix(p[3], mix(887, hemX, abs(r)), t);
  const draft = mix(
    u,
    mix(887, edgeU, abs(r)),
    smooth((abs(r) - 0.74) / 0.26) * smooth(t / 0.1) * (1 - smooth((t - 0.95) / 0.05)),
  );
  return point(
    p[0] * (1 - 0.057 * t),
    p[1] + 67 * t,
    p[2] * (1 - 0.09 * t) + f * (flute + 2 * sin(PI * t)),
    draft,
    v,
    0.91 - 0.17 * bell(t, 0.04),
    1,
  );
}
function sleeve(f, d, u, t) {
  // u runs from the outer seam to the underarm. d = +1 on wearer left.
  const p = torso(f, d, u * joint);
  const q = cos(PI * u),
    s = sin(PI * u);
  const a = smooth(t / 0.58);
  const bend = sin(PI * t);
  const rad = 111 - 54 * t + 7 * bend + 10 * bell(t - 0.91, 0.085) - 5 * bell(t - 0.996, 0.024);
  const ridge = t - 0.54 + 0.082 * q + 0.03 * d + 0.033 * f * s;
  const elbow =
    (7 * bell(ridge, 0.029) - 8 * bell(ridge - 0.045, 0.024) + 4 * bell(ridge - 0.084, 0.042)) *
    (0.36 + 0.64 * s);
  const gather = t - 0.84 - 0.055 * q - 0.025 * d * s + 0.026 * q * q;
  const folds =
    elbow +
    (-7 * bell(gather, 0.018) + 6 * bell(gather + 0.032, 0.03)) * s +
    (3.4 * sin(44 * t + 4.4 * q + f * s + 2 * d) + 2.8 * sin(75 * t - 6 * q)) *
      bell(t - 0.87, 0.16) *
      (0.35 + 0.65 * s) +
    (4 * sin(12 * u + 4 * t) + 3.8 * sin(PI * 6 * u - 5 * t)) * bend +
    6 * bell(t - 0.73 + 0.15 * q, 0.045) * s;
  const shoulderPull =
    (4 * bell(t - 0.31 + 0.18 * q, 0.075) - 5 * bell(t - 0.34 + 0.18 * q, 0.044)) * s;
  const radius = rad + folds + shoulderPull;
  const x = 289 + 139 * t + 55 * bend + q * radius * 0.97;
  const y = 350 + 456 * t - 31 * bend - q * radius * (0.37 - 0.27 * t);
  const z = f * s * (radius * 0.92 + 5 * sin(8 * t)) + 86 * t - 43 * bend + d * 9 * t;
  const right = f * d > 0;
  const [b, bEnd, end, aEnd] =
    f > 0
      ? right
        ? [747.496, 630.243, 804.112, 535.495]
        : [747.496, 629.939, 804.619, 535.782]
      : right
        ? [739.505, 686.099, 804.281, 599.477]
        : [740.366, 684.646, 805.278, 598.396];
  const frac = mix(1 - u, 0.5 + 0.5 * q, 0.48);
  const endX = mix(b, end, frac) - (f === 1 ? 0.7 : 2.4) * s * s,
    endY = mix(bEnd, aEnd, frac);
  const uu = mix(abs(p[3] - 887), endX, t) + 10 * s * bend;
  const upper = torso(f, d, 0),
    lower = torso(f, d, joint);
  const outline = templates[f].sleeve;
  const up = mix(upper[4], aEnd, t),
    down = mix(lower[4], bEnd, t);
  const topY = outline.top(mix(upper[3], 887 + f * d * end, t), up);
  const bottomY = outline.bottom(mix(lower[3], 887 + f * d * b, t), down);
  const vv =
    mix(p[4], endY, t) +
    mix(bottomY - down, topY - up, frac) * smooth(t / 0.025) * smooth((1 - t) / 0.025);
  return point(
    d * mix(abs(p[0]) + t * (303 + 177 * q + 50 * s), x, a),
    mix(p[1] + t * (290 + 62 * q - 124 * q * q), y, a),
    mix(p[2] + f * 10 * s * bend, z, a),
    887 + f * d * uu,
    vv,
    (1 - 0.37 * smooth((u - 0.56) / 0.42) * bell(t - 0.27, 0.34) - 0.18 * bell(t - 1, 0.022)) *
      (1 - 0.13 * bell(t, 0.028)),
  );
}

function cuff(f, d, u, t) {
  const p = sleeve(f, d, u, 1),
    q = cos(PI * u),
    s = sin(PI * u);
  const edge = f > 0 ? (f * d > 0 ? 837 : 837.5) + 22.3 * q : (f * d > 0 ? 827.5 : 829) + 25 * q;
  const tx = mix(p[3], 887 + d * f * edge, t);
  const draft = templates[f].cuff;
  const y0 = draft.top(
    mix(887 + f * d * 804, 887 + f * d * (f > 0 ? 859 : 853), t),
    f > 0 ? 535.6 + 53 * t : 599 + 53 * t,
  );
  const y1 = draft.bottom(
    mix(887 + f * d * (f > 0 ? 748 : 741), 887 + f * d * (f > 0 ? 814 : 802), t),
    f > 0 ? 630 + 27 * t : 685 + 30 * t,
  );
  const ty = mix(p[4], f > 0 ? 622 - 34 * q : 683 - 32 * q, t);
  const adjustment = mix(
    y1 - (f > 0 ? 630 + 26 * t : 685 + 30 * t),
    y0 - (f > 0 ? 535.6 + 52.4 * t : 599 + 52 * t),
    0.5 + 0.5 * q,
  );
  return point(
    p[0] + d * t * (7 - 7 * q),
    p[1] + t * 67,
    p[2] + t * (13 - 7 * s * f),
    tx,
    ty + adjustment * smooth(t / 0.21) * (1 - smooth((t - 0.85) / 0.15)),
    0.9 - 0.18 * bell(t, 0.045),
    1,
  );
}
for (const f of [1, -1]) {
  const name = f > 0 ? front : back;
  grid(name, 96, 100, (u, v) => torso(f, 2 * u - 1, v), f > 0);
  grid(name, 96, 8, (u, v) => band(f, 2 * u - 1, v), f > 0);
  for (const d of [1, -1]) {
    grid(name, 48, 76, (u, t) => sleeve(f, d, u, t), f * d < 0);
    grid(name, 48, 8, (u, t) => cuff(f, d, u, t), f * d < 0);
    cord(name, 48, (u) => sleeve(f, d, u, 0), 2, 0.68);
    cord(name, 48, (u) => cuff(f, d, u, 0), 1.9, 0.65);
    cord(name, 48, (u) => cuff(f, d, u, 1), 2.6, 0.74);
    grid(inside, 48, 3, (u, v) => {
      const a = cuff(f, d, u, 1),
        b = cuff(f, d, u, 0);
      const p = blend(a, b, v * 0.89);
      p[0] -= d * 4 * cos(PI * u);
      p[2] -= f * 5 * sin(PI * u);
      p[5] = 0.5 - v * 0.4;
      return p;
    });
  }
  cord(name, 96, (u) => band(f, 2 * u - 1, 0), 2, 0.69);
  cord(name, 96, (u) => band(f, 2 * u - 1, 1), 2.2, 0.73);
  cord(shell, 52, (u) => torso(f, (u - 0.5) * 1.12, 0), 4, 0.72);
  grid(inside, 96, 6, (u, v) => {
    const p = band(f, 2 * u - 1, 1 - v);
    p[0] *= 0.975;
    p[2] *= 0.95;
    p[5] = 0.47 - 0.35 * v;
    return p;
  });
}
// Kangaroo pocket, with turned openings, eased lower corners and a twin topstitch.
function pocket(u, v) {
  const w = v < 0.625 ? 144 + 72 * (v / 0.625) ** 1.15 : 216 - (21 * (v - 0.625)) / 0.375;
  const px = (u * 2 - 1) * w,
    py = 568 + 234 * v;
  let r = px / 290,
    t = 0.8;
  for (let i = 0; i < 5; i++) {
    const p = torso(1, r, t);
    r += (887 + px - p[3]) / 290;
    t += (py - p[4]) / 600;
  }
  const p = torso(1, r, t);
  const lip = bell(min(u, 1 - u), 0.045) * bell(v - 0.34, 0.32);
  p[2] += 4 + 6 * lip + 6 * sin(PI * u) * sin(PI * v) + 3 * sin(9 * u + 3 * v) * sin(PI * v);
  p[5] = 0.98 - 0.19 * lip;
  return p;
}
grid(front, 56, 40, pocket, true);
for (const s of [0, 1]) {
  for (const i of [0, 0.013]) {
    cord(front, 48, (v) => pocket(s ? 1 - i : i, v), i ? 1 : 2.6, i ? 0.88 : 0.68);
    cord(front, 56, (u) => pocket(u, s ? 1 - i : i), i ? 1 : 2, i ? 0.9 : 0.7);
  }
  grid(front, 48, 2, (u, v) => {
    const p = pocket(s, u);
    p[2] -= v * 14;
    p[5] = 0.6 - v * 0.44;
    return p;
  });
}
// Resting hood. A separate lined shell with a rounded crown, centre seam,
// and two overlapping front facings. Its shadow is controlled at runtime.
function crown(r, v) {
  const a = abs(r),
    fullness = sin(v * PI),
    h = 1 - a * a;
  const width = 149 + 42 * v + 13 * fullness;
  const x = r * width,
    y =
      mix(34 + 24 * a ** 2 + 5 * sin(r * 4), 317 - 158 * a ** 1.68, v) +
      fullness * 5 * sin(6 * r + 1);
  const z = -(
    (68 + 113 * v + 65 * fullness) * sqrt(h) +
    12 * sin(10 * r + 2 * v) * fullness * h +
    6 * sin(18 * r - 5 * v) * fullness * h +
    6 * bell(r, 0.19) * fullness -
    4 * bell(r, 0.023) * h * fullness
  );
  const path = templates[-1].hood;
  const from = path.top(887 - r * 159, 37),
    to = path.bottom(887 - r * 195, 152);
  const seamY = mix(37, 152, v);
  const extent = r > 0 ? 887 - path.left(seamY, 690) : path.right(seamY, 1084) - 887;
  const uvX = mix(159 + 36 * v, extent, smooth((a - 0.4) / 0.6));
  return point(x, y, z, 887 - r * uvX, mix(from, to, v), 1 - 0.17 * bell(r, 0.025) - 0.1 * v);
}
grid(hood, 88, 48, (u, v) => crown(2 * u - 1, v));
cord(hood, 48, (v) => crown(0, v), 2.5, 0.69);
cord(hood, 80, (u) => crown(2 * u - 1, 1), 4.3, 0.73);
function facing(d, u, v) {
  const tip = (1 - v) ** 0.88,
    open = (1 - v) ** 1.05;
  const innerX = mix(-d * 9, 149, 1 - open),
    innerY = mix(58 + 5 * sin(4 * d), 234, tip ** 0.86) + sin(PI * v) * (11 + 4 * d),
    innerZ = (134 + 5 * d) * tip ** 0.87 + sin(PI * v) * (23 + 5 * d);
  const side = crown(d, 1 - v);
  const p = blend(
    point(d * innerX, innerY, innerZ, 887 + d * (163 - 171 * open), 38 + 191 * tip ** 0.72),
    side,
    u,
  );
  p[0] += d * tip * (22 * sin(PI * u) + 5 * sin(2 * PI * u));
  p[1] += 9 * sin(PI * u) * tip - 6 * sin(PI * v) * sin(PI * u);
  p[2] +=
    tip *
    (28 * sin(PI * u) +
      7 * sin(5 * PI * u) * bell(u, 0.38) +
      5 * sin(3 * PI * v + 9 * u) * sin(PI * u));
  p[1] += 9 * bell(u - 0.26, 0.19) * sin(2 * PI * v) * tip;
  p[2] += 6 * bell(u - 0.36, 0.16) * sin(2 * PI * v) * tip;
  const border = facings[d];
  // Trace both edges of the two lower flaps, including the off-centre overlap.
  const lipY = mix(52, 206.5, clamp((0.93 - v) / 0.83));
  const lipX = d > 0 ? border.left(lipY, 885) : border.right(lipY, 885);
  const nearX =
    v > 0.93 ? mix(lipX, 887 + d * 162, (v - 0.93) / 0.07) : mix(861, lipX, clamp(v / 0.1));
  const nearY = v > 0.93 ? mix(52, 34, (v - 0.93) / 0.07) : mix(226.5, lipY, clamp(v / 0.1));
  const farY = mix(d > 0 ? 162.25 : 159.2, 34.4, v);
  const farX = d > 0 ? border.right(farY, 1094) : border.left(farY, 680);
  const x = mix(nearX, farX, u);
  const seamX = mix(861, d > 0 ? 1094.47 : 678.18, u);
  const arc = border.bottom(seamX, 226.5) - mix(226.5, d > 0 ? 162.25 : 159.2, u);
  p[3] = x;
  p[4] = mix(nearY, farY, u) + arc * tip;
  p[5] = 0.98 - 0.25 * bell(u - 0.12, 0.04);
  return p;
}
for (const d of [-1, 1]) {
  grid(rim, 40, 44, (u, v) => facing(d, u, v), d < 0);
  cord(rim, 46, (v) => facing(d, 0, v), 4.4, 0.86);
  cord(rim, 46, (v) => facing(d, 0.055, v), 1.25, 0.7);
  cord(rim, 42, (u) => facing(d, u, 0), 3, 0.77);
  grid("lining", 48, 36, (u, v) => {
    const p = facing(d, 0, 1 - v);
    const mid = point(0, 48 + 186 * v, -61 + 136 * v - 67 * sin(PI * v));
    const q = blend(mid, p, u);
    q[2] -= sin(PI * u) * 29 + 8 * bell(u - 0.9, 0.073) * sin(PI * v);
    q[5] = 0.76 - 0.38 * sin(v * PI) - 0.23 * v + 0.08 * u;
    return q;
  });
}
grid(
  rim,
  64,
  5,
  (u, v) => {
    const p = crown(2 * u - 1, 0);
    p[1] += 16 * v * sin(PI * u);
    p[2] += 9 * sin(PI * v) + 7 * v;
    p[3] = 887 + (2 * u - 1) * 161.5;
    p[4] = mix(hoodTop.top(p[3], 32), hoodTop.bottom(p[3], 50), v);
    return p;
  },
  true,
);
// Roll the lower allowance back into the neck, leaving no daylight at side joins.
grid("lining", 80, 9, (u, t) => {
  const p = crown(2 * u - 1, 1);
  return blend(p, point(p[0] * 0.78, p[1] - 5, -24, 0, 0, 0.4), t);
});
for (const d of [-1, 1])
  grid("lining", 44, 10, (u, t) => {
    const p = facing(d, u, 0);
    return blend(p, point(p[0] * 0.88, p[1] + 12, 0, 0, 0, 0.4), t);
  });
// Finished neckline and upper back remain when the separate hood is hidden.
for (const f of [1, -1])
  grid(inside, 56, 12, (u, v) => {
    const p = torso(f, (2 * u - 1) * 0.56, 0);
    p[1] += v * 112;
    p[2] *= 1 - 0.28 * v;
    p[5] = 0.59 - 0.44 * v;
    return p;
  });

// Closed-panel contact shading, baked from 64 orthographic directions. Do not
// occlude the base with the detachable hood. The live shader fades that shadow.
function bake(names) {
  const size = 448,
    buffer = new Float32Array(size * size);
  const samples = names.flatMap((id) => panels.get(id).points);
  const visible = new Float32Array(samples.length);
  const uv = new Int32Array(samples.length),
    depth = new Float32Array(samples.length);
  for (let i = 0; i < 64; i++) {
    const y = 1 - (2 * (i + 0.5)) / 64,
      a = 2.39996323 * i,
      h = sqrt(1 - y * y),
      c = cos(a),
      s = sin(a);
    buffer.fill(-Infinity);
    for (let j = 0; j < samples.length; j++) {
      const [x, t, z] = samples[j],
        b = t - 440;
      const px = (c * x - s * z) * 0.3 + 224,
        py = (b * h - y * (s * x + c * z)) * 0.3 + 224;
      const k = (uv[j] = Math.floor(px) + size * Math.floor(py)),
        v = (depth[j] = h * (s * x + c * z) + y * b);
      for (let o = -size; o <= size; o += size)
        for (let q = k + o - 1; q <= k + o + 1; q++) buffer[q] = max(buffer[q], v);
    }
    for (let j = 0; j < samples.length; j++) {
      const dist = buffer[uv[j]] - depth[j];
      visible[j] += smooth((dist - 6) / 16) * (1 - 0.55 * smooth((dist - 35) / 100));
    }
  }
  for (let i = 0; i < samples.length; i++)
    samples[i][5] *= 1 - 0.56 * clamp((visible[i] - 10) / 43);
}
bake([front, back, shell, inside]);
bake([hood, rim, "lining"]);
// Compact indexed packet, one draw per cloth chart. X/Y/Z signed sixteenths,
// U/V unsigned thirty-seconds of a preview pixel, then AO and rib weight.
const chunks = [Buffer.from("ONYX3D01")];
for (const [id, { points, indices }] of panels) {
  if (points.length >= 65536) throw Error(id + " over budget");
  const data = Buffer.alloc(16 + 12 * points.length + indices.length * 2);
  data.write(id, 0);
  data.writeUInt32LE(points.length, 8);
  data.writeUInt32LE(indices.length, 12);
  let off = 16;
  for (const p of points) {
    for (let i = 0; i < 3; i++) data.writeInt16LE(Math.round(p[i] * 16), off + 2 * i);
    data.writeUInt16LE(Math.round(p[3] * 32), off + 6);
    data.writeUInt16LE(Math.round(p[4] * 32), off + 8);
    data[off + 10] = Math.round(255 * clamp(p[5]));
    data[off + 11] = p[6] * 255;
    off += 12;
  }
  for (const i of indices) {
    data.writeUInt16LE(i, off);
    off += 2;
  }
  console.log(id, points.length, "vertices", indices.length / 3, "triangles");
  chunks.push(data);
}
const file = gzipSync(Buffer.concat(chunks), { level: 9 });
await mkdir("public/studio-3d", { recursive: true });
await writeFile("public/studio-3d/hoodie-v1.bin", file);
console.log(file.length, "bytes");
