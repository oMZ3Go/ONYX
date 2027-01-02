import {
  Box3,
  Matrix4,
  Ray,
  Triangle,
  Vector3,
  type Mesh,
  type BufferGeometry,
  type BufferAttribute,
} from "three";

// Consecutive triangles in the export follow the garment panels. Refit the
// bounds once per evaluated shape, then share them across pointers and grips.
function patches(g: BufferGeometry) {
  const { index } = g,
    position = g.attributes.position as BufferAttribute;
  const groups: { start: number; end: number; bounds: Box3; vertices: Uint16Array }[] = [];
  for (let i = 0; i < index!.count; i += 288) {
    const end = Math.min(i + 288, index!.count),
      ids = new Set<number>();
    for (let j = i; j < end; j++) ids.add(index!.getX(j));
    groups.push({ start: i, end, bounds: new Box3(), vertices: Uint16Array.from(ids) });
  }
  let seen = -1;
  const point = new Vector3();
  return () => {
    if (position.version !== seen) {
      for (const { vertices, bounds } of groups) {
        bounds.makeEmpty();
        for (const id of vertices) bounds.expandByPoint(point.fromBufferAttribute(position, id));
      }
      seen = position.version;
    }
    return groups;
  };
}
export function clothRay(meshes: ReadonlyMap<string, Mesh>) {
  const table = new Map<BufferGeometry, ReturnType<typeof patches>>();
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    at = new Vector3(),
    bary = new Vector3();
  const normal = new Vector3();
  const ray = new Ray(),
    inverse = new Matrix4();
  return (world: Ray) => {
    let result: { name: string; x: number; y: number } | undefined,
      nearest = Infinity;
    for (const [name, m] of meshes) {
      if (!m.visible) continue;
      const g = m.geometry,
        {
          index,
          attributes: { position, uv },
        } = g;
      if (!table.has(g)) table.set(g, patches(g));
      ray.copy(world).applyMatrix4(inverse.copy(m.matrixWorld).invert());
      for (const { start, end, bounds } of table.get(g)!()) {
        if (!ray.intersectsBox(bounds)) continue;
        for (let i = start; i < end; i += 3) {
          const x = index!.getX(i),
            y = index!.getX(i + 1),
            z = index!.getX(i + 2);
          a.fromBufferAttribute(position!, x);
          b.fromBufferAttribute(position!, y);
          c.fromBufferAttribute(position!, z);
          if (!ray.intersectTriangle(a, b, c, false, at)) continue;
          if (!Triangle.getBarycoord(at, a, b, c, bary)) continue;
          const distance = at.applyMatrix4(m.matrixWorld).distanceToSquared(world.origin);
          if (distance >= nearest) continue;
          nearest = distance;
          result = {
            // The first face still occludes the layers behind it when seen
            // from inside. Its reverse side owns no print coordinates.
            name: Triangle.getNormal(a, b, c, normal).dot(ray.direction) < 0 ? name : "inside",
            x: bary.x * uv!.getX(x) + bary.y * uv!.getX(y) + bary.z * uv!.getX(z),
            y: bary.x * uv!.getY(x) + bary.y * uv!.getY(y) + bary.z * uv!.getY(z),
          };
        }
      }
    }
    return result;
  };
}
