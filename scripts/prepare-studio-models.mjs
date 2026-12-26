import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath, URL } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = join(root, "public/studio-models");
await mkdir(dir, { recursive: true });
const sources = [
  ["ort.wasm.min.js", "b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443"],
  [
    "ort-wasm-simd-threaded.wasm",
    "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d",
  ],
  [
    "ort-wasm-simd-threaded.mjs",
    "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3",
  ],
  [
    "modnet.onnx",
    "92e49898c3e05a6d7a944fc67a8cb87c4aad754ffb6ebd949528c7d1105fee3a",
    "https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model_quantized.onnx",
  ],
  [
    "u2netp.onnx",
    "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
    "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
  ],
];
for (const [name, sha, url] of sources) {
  const matches = (bytes) => createHash("sha256").update(bytes).digest("hex") === sha;
  const path = join(dir, name);
  if (await readFile(path).then(matches, () => false)) continue;
  let bytes;
  if (!url) bytes = await readFile(join(root, "node_modules/onnxruntime-web/dist", name));
  else {
    bytes = await readFile(join(root, ".cache/studio-image-editing", name)).catch(() => null);
    if (!bytes || !matches(bytes)) {
      const response = await globalThis.fetch(url);
      if (!response.ok) throw Error("Unavailable: " + name);
      bytes = new Uint8Array(await response.arrayBuffer());
    }
  }
  if (!matches(bytes)) throw Error("Unexpected SHA-256: " + name);
  await writeFile(path, bytes);
}

// Keep upstream attribution next to the locally served binaries.
for (const name of ["Apache-2.0.txt", "rembg.txt", "ORT.txt", "NOTICE.txt"]) {
  const license = await readFile(join(root, "docs/phase-03/inference-licenses", name));
  await writeFile(join(dir, name), license);
}
