// Each retained world sample is checked at the same point in both object
// frames. Its grid is offset from integer pixels and triangulation vertices.
const step = 5;
const quad = (x, y, w, h) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
function sourceOwners(groups) {
  const owners = new Map();
  for (const patches of groups.values())
    for (const patch of patches) {
      const owner = [patch.x, patch.y, patch.rotation ?? 0, patch.skewX, patch.skewY].join(",");
      for (const ring of patch.source) {
        const ys = ring.map((p) => p.y);
        const start = Math.ceil((Math.min(...ys) - 0.213) / step) * step;
        for (let row = start; row + 0.213 < Math.max(...ys); row += step) {
          const y = row + 0.213;
          let left = Infinity,
            right = -Infinity;
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i],
              b = ring[(i + 1) % ring.length];
            if (a.y <= y === b.y <= y) continue;
            const x = a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
            left = Math.min(left, x);
            right = Math.max(right, x);
          }
          for (let col = Math.ceil((left - 0.347) / step) * step; col + 0.347 < right; col += step)
            owners.set((row + 2000) * 6000 + col + 2000, owner);
        }
      }
    }
  return owners;
}

export function compareMotion({
  projectRigidEdges,
  projectContinuousEdges,
  rectIntersection,
  bounds,
  profile,
}) {
  const result = { sampleSpacing: step, frame: [260, 230], stepLength: 1, faces: {} };
  for (const side of ["front", "back"]) {
    // Counterfactual unified atlas: reserve every destination before seeing
    // the artwork. It is stable but absent contacts consume available fabric.
    const complete = [...projectRigidEdges(side, quad(-1800, -1800, 6000, 6000)).values()]
      .flat()
      .map((p) => ({ ...p, cells: p.source.map((points) => ({ points, box: bounds(points) })) }));
    const staticAtlas = (_side, frame) =>
      new Map([
        [
          "all",
          complete.map((p) => ({
            ...p,
            source: p.cells
              .map((c) => rectIntersection(frame, bounds(frame), c))
              .filter((r) => r.length),
          })),
        ],
      ]);
    const models = { v3: projectRigidEdges, staticAtlas, v4: projectContinuousEdges };
    const contacts = {};
    for (const [name, , , , , points] of profile[side]) {
      const segment = Math.floor((points.length - 1) / 2),
        a = points[segment],
        b = points[segment + 1];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const normal = { x: (a[1] - b[1]) / length, y: (b[0] - a[0]) / length };
      const center = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
      const counters = Object.fromEntries(
        Object.keys(models).map((k) => [
          k,
          { poses: 0, assigned: 0, rerouted: 0, changed: 0, maximumChanged: 0 },
        ]),
      );
      for (const distance of [-180, -130, -85, -55, -30, -10, 0, 10, 30, 55, 85, 130, 180]) {
        for (let d = distance - 8; d <= distance + 8; d += 2) {
          const x = center.x + d * normal.x - 130,
            y = center.y + d * normal.y - 115;
          const frame = quad(x, y, 260, 230),
            next = quad(x + normal.x, y + normal.y, 260, 230);
          for (const [model, project] of Object.entries(models)) {
            const old = sourceOwners(project(side, frame)),
              moved = sourceOwners(project(side, next));
            const count = counters[model];
            let changed = 0;
            for (const k of new Set([...old.keys(), ...moved.keys()])) {
              const px = (k % 6000) - 2000 + 0.347,
                py = Math.floor(k / 6000) - 2000 + 0.213;
              if (
                ![frame, next].every(
                  (f) =>
                    px > f[0].x + 0.01 &&
                    px < f[1].x - 0.01 &&
                    py > f[0].y + 0.01 &&
                    py < f[2].y - 0.01,
                )
              )
                continue;
              if (old.get(k) !== moved.get(k)) {
                changed++;
                if (old.has(k) && moved.has(k)) count.rerouted++;
              }
            }
            count.poses++;
            count.assigned += old.size;
            count.changed += changed;
            count.maximumChanged = Math.max(count.maximumChanged, changed);
          }
        }
      }
      contacts[name] = counters;
    }
    result.faces[side] = contacts;
  }
  return result;
}
