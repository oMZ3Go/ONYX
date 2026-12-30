/* global self, importScripts, ort, fetch, crypto */
// One short-lived worker per request. Termination cancels fetch and synchronous
// WASM inference. Only the pinned static resources below may be fetched.
const base = "/studio-models/";
const models = {
  modnet: ["92e49898c3e05a6d7a944fc67a8cb87c4aad754ffb6ebd949528c7d1105fee3a", 6632188, 512],
  u2netp: ["309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8", 4574861, 320],
};
self.onmessage = async ({ data: { name, guide } }) => {
  let session, input, outputs;
  try {
    if (!Object.hasOwn(models, name)) throw Error("model");
    const [digest, bytes, size] = models[name];
    const response = await fetch(
      name === "u2netp" ? "/api/studio-local/object" : base + name + ".onnx",
      { mode: "same-origin", redirect: "error" },
    );
    if (!response.ok || Number(response.headers.get("content-length") || bytes) !== bytes)
      throw Error("size");
    const model = await response.arrayBuffer();
    if (
      model.byteLength !== bytes ||
      Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", model)), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("") !== digest
    )
      throw Error("integrity");
    importScripts(base + "ort.wasm.min.js");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = self.location.origin + base;
    session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    const n = size * size,
      normalized = new Float32Array(3 * n);
    const mean = name === "modnet" ? [0.5, 0.5, 0.5] : [0.485, 0.456, 0.406],
      std = name === "modnet" ? [0.5, 0.5, 0.5] : [0.229, 0.224, 0.225];
    let max = 255;
    if (name === "u2netp") {
      max = 1;
      for (let i = 0; i < guide.length; i += 4)
        max = Math.max(max, guide[i], guide[i + 1], guide[i + 2]);
    }
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++)
        normalized[c * n + i] = (guide[i * 4 + c] / max - mean[c]) / std[c];
    input = new ort.Tensor("float32", normalized, [1, 3, size, size]);
    outputs = await session.run({ [session.inputNames[0]]: input });
    const values = outputs[session.outputNames[0]].data.slice();
    let min = 1,
      high = 0;
    if (values.length !== n) throw Error("shape");
    for (const a of values) {
      min = Math.min(a, min);
      high = Math.max(a, high);
    }
    if (!Number.isFinite(high - min) || high - min < 0.08) throw Error("confidence");
    if (name === "u2netp") for (let i = 0; i < n; i++) values[i] = (values[i] - min) / (high - min);
    self.postMessage({ size, values, guide }, [values.buffer, guide.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message === "confidence" ? "confidence" : "model" });
  } finally {
    input?.dispose();
    for (const t of Object.values(outputs ?? {})) t.dispose();
    await session?.release();
  }
};
