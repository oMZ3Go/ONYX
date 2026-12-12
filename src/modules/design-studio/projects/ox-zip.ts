import { archiveLimits } from "./project-paths";

/** The .ox v1 profile uses ZIP32 stored members. No decompression or filesystem extraction. */
export class OxError extends Error {
  constructor(public readonly code: "corrupt" | "version" | "budget") {
    super("Invalid ONYX package: " + code);
  }
}
const invalid = (): never => {
  throw new OxError("corrupt");
};
const budget = (): never => {
  throw new OxError("budget");
};
const utf8 = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});
function checksum(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]!) & 255]!;
  return (crc ^ 0xffffffff) >>> 0;
}
function validatePaths(paths: string[]) {
  if (!paths.length || paths.length > archiveLimits.entries) budget();
  const files = new Set<string>();
  const directories = new Set<string>();
  for (const path of paths) {
    if (path.length > 1024 || !/^[a-zA-Z0-9._~/-]+$/.test(path)) invalid();
    let prefix = "";
    const parts = path.toLowerCase().split("/");
    for (const [i, part] of parts.entries()) {
      if (
        !/^[a-z0-9][a-z0-9._~-]*$/i.test(part) ||
        part.length > 128 ||
        part.endsWith(".") ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part)
      )
        invalid();
      prefix = prefix ? prefix + "/" + part : part;
      if (files.has(prefix)) invalid();
      if (i === parts.length - 1) {
        if (directories.has(prefix)) invalid();
        files.add(prefix);
      } else directories.add(prefix);
    }
  }
}

export async function writeStoredZip(files: ReadonlyMap<string, Blob>, signal?: AbortSignal) {
  validatePaths([...files.keys()]);
  const local: BlobPart[] = [],
    central: BlobPart[] = [];
  let offset = 0,
    directorySize = 0;
  for (const [path, file] of files) {
    signal?.throwIfAborted();
    const name = utf8.encode(path),
      size = file.size;
    if (size > archiveLimits.entryBytes || offset + size + directorySize > archiveLimits.bytes)
      budget();
    const crc = checksum(new Uint8Array(await file.arrayBuffer()));
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x800, true);
    header.setUint16(12, 33, true); // 1980-01-01; project dates live in the manifest.
    header.setUint32(14, crc, true);
    header.setUint32(18, size, true);
    header.setUint32(22, size, true);
    header.setUint16(26, name.length, true);
    local.push(header.buffer, name, file);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
    entry.setUint32(42, offset, true);
    central.push(entry.buffer, name);
    offset += 30 + name.length + size;
    directorySize += 46 + name.length;
  }
  if (offset + directorySize + 22 > archiveLimits.bytes) budget();
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.size, true);
  end.setUint16(10, files.size, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  signal?.throwIfAborted();
  return new Blob([...local, ...central, end.buffer], { type: "application/vnd.onyx.project+zip" });
}

export async function readStoredZip(source: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (source.size > archiveLimits.bytes) budget();
  if (source.size < 22) invalid();
  const read = async (offset: number, n: number) =>
    new DataView(await source.slice(offset, offset + n).arrayBuffer());
  const end = await read(source.size - 22, 22);
  const count = end.getUint16(10, true),
    start = end.getUint32(16, true),
    size = end.getUint32(12, true);
  if (
    end.getUint32(0, true) !== 0x06054b50 ||
    end.getUint32(4, true) !== 0 ||
    end.getUint16(8, true) !== count ||
    end.getUint16(20, true) !== 0 ||
    start + size !== source.size - 22
  )
    invalid();
  if (count > archiveLimits.entries || size > count * (46 + 1024)) budget();
  const central = await read(start, size);
  const files = new Map<string, Blob>();
  let cursor = 0,
    localOffset = 0;
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted();
    if (cursor + 46 > size || central.getUint32(cursor, true) !== 0x02014b50) invalid();
    const u16 = (n: number) => central.getUint16(cursor + n, true);
    const u32 = (n: number) => central.getUint32(cursor + n, true);
    const length = u32(24),
      nameSize = u16(28),
      next = cursor + 46 + nameSize;
    if (length > archiveLimits.entryBytes) budget();
    if (
      next > size ||
      nameSize > 1024 ||
      ![0, 0x800].includes(u16(8)) ||
      u16(10) !== 0 ||
      u32(20) !== length ||
      u16(30) !== 0 ||
      u16(32) !== 0 ||
      u16(34) !== 0 ||
      u32(38) !== 0 ||
      u32(42) !== localOffset
    )
      invalid();
    const nameBytes = new Uint8Array(central.buffer, cursor + 46, nameSize);
    const path = decoder.decode(nameBytes);
    if (files.has(path)) invalid();
    const dataOffset = localOffset + 30 + nameSize;
    if (dataOffset + length > start) invalid();
    const header = await read(localOffset, 30 + nameSize);
    if (
      header.getUint32(0, true) !== 0x04034b50 ||
      header.getUint16(28, true) !== 0 ||
      !new Uint8Array(header.buffer, 4, 26).every(
        (v, j) => v === central.getUint8(cursor + 6 + j),
      ) ||
      !nameBytes.every((v, j) => v === header.getUint8(30 + j))
    )
      invalid();
    const part = source.slice(dataOffset, dataOffset + length);
    if (checksum(new Uint8Array(await part.arrayBuffer())) !== u32(16)) invalid();
    files.set(path, part);
    cursor = next;
    localOffset = dataOffset + length;
  }
  if (localOffset !== start || cursor !== size) invalid();
  validatePaths([...files.keys()]);
  signal?.throwIfAborted();
  return files;
}
