import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Sphere, Vector3 } from "three";

// Bounded, same-origin geometry. No imported projects can supply model data.
let pattern: ReturnType<typeof requestPattern> | undefined;
async function loadPattern(signal: AbortSignal) {
  const response = await fetch("/studio-3d/hoodie-v6.bin", { signal });
  if (!response.ok || !response.body) throw Error("Missing pattern");
  return new DataView(
    await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
  );
}

function requestPattern() {
  const job = new AbortController();
  // A bounded network lifetime also allows retry if the first viewer leaves
  // while a request is stalled. Decoding can be reused by an immediate return.
  const timeout = setTimeout(() => job.abort(), 22000);
  const bytes = loadPattern(job.signal)
    .then(unpack)
    .finally(() => clearTimeout(timeout));
  return { bytes };
}
// Share only the immutable cut between Studio, Review and repeat visits.
// Each viewer has its own pose buffers, textures and lifetime.
export async function geometry(signal: AbortSignal) {
  const source = (pattern ??= requestPattern());
  try {
    const data = await source.bytes;
    signal.throwIfAborted();
    // Pose frames and topology are read-only. Only the displayed positions
    // and normals belong to the viewer and change during deformation.
    const parts = new Map<string, BufferGeometry>();
    for (const [name, template] of data.parts) parts.set(name, template.clone());
    return { parts, keys: data.keys };
  } catch (error) {
    if (pattern === source && error !== signal.reason) pattern = undefined;
    throw error;
  }
}
function unpack(data: DataView) {
  const label = (i: number) =>
    new TextDecoder().decode(new Uint8Array(data.buffer, i, 8)).replaceAll("\0", "");
  if (label(0) !== "ONYX3D05") throw Error("Pattern version");
  const result = new Map<string, BufferGeometry>();
  const keys = new Map<string, Float32Array[]>();
  for (let offset = 8; offset < data.byteLength;) {
    const name = label(offset),
      n = data.getUint32(offset + 8, true),
      count = data.getUint32(offset + 12, true);
    offset += 16;
    if (n > 65535 || count > 400000 || offset + n * 16 + count * 2 > data.byteLength)
      throw Error("Invalid cut");
    const pos = new Float32Array(3 * n),
      uv = new Float32Array(2 * n),
      seam = new Float32Array(2 * n),
      detail = new Float32Array(2 * n);
    for (let i = 0; i < n; i++, offset += 16) {
      pos[i * 3] = data.getInt16(offset, true) / 16;
      pos[i * 3 + 1] = 440 - data.getInt16(offset + 2, true) / 16;
      pos[i * 3 + 2] = data.getInt16(offset + 4, true) / 16;
      uv[2 * i] = data.getUint16(offset + 6, true) / 32;
      uv[2 * i + 1] = data.getUint16(offset + 8, true) / 32;
      detail[2 * i] = data.getUint8(offset + 10) / 255;
      detail[2 * i + 1] = data.getUint8(offset + 11) / 255;
      seam[2 * i] = data.getUint16(offset + 12, true) / 16;
      seam[2 * i + 1] = data.getUint16(offset + 14, true) / 16;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setAttribute("detail", new BufferAttribute(detail, 2));
    g.setAttribute("seam", new BufferAttribute(seam, 2));
    g.setIndex(new BufferAttribute(new Uint16Array(data.buffer, offset, count).slice(), 1));
    offset += count * 2;
    g.computeVertexNormals();
    if (name !== "hanger") {
      if (offset + 19 * 6 * n > data.byteLength) throw Error("Incomplete cloth action");
      // Axis-major, differential 1/8 unit offsets relative to the registered base.
      const samples = [pos.slice()];
      for (let k = 0; k < 19; k++) {
        const frame = pos.slice();
        for (let axis = 0; axis < 3; axis++) {
          let d = 0;
          for (let j = axis; j < pos.length; j += 3, offset += 2) {
            d += data.getInt16(offset, true);
            frame[j] = pos[j]! + (axis === 1 ? -d : d) / 8;
          }
        }
        samples.push(frame);
      }
      keys.set(name, samples);
      (g.attributes.position as BufferAttribute).setUsage(DynamicDrawUsage);
      (g.attributes.normal as BufferAttribute).setUsage(DynamicDrawUsage);
      g.boundingSphere = new Sphere(new Vector3(), 1100);
    }
    result.set(name, g);
  }
  if (result.size !== 8) throw Error("Incomplete garment");
  return { parts: result, keys };
}
