import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import console from "node:console";
import ts from "typescript";
import process from "node:process";
import { compareMotion } from "./hoodie-wrap-motion-reference.mjs";

// Run both real geometry implementations in the same Node process. Only
// temporary CommonJS output lives in the ignored build cache.
const editor = resolve("src/modules/design-studio/editor");
const output = resolve(".cache/hoodie-wrap-benchmark");
await mkdir(output, { recursive: true });
for (const name of ["edge-profile", "rigid-edge-profile"]) {
  const source = await readFile(resolve(editor, name + ".ts"), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  await writeFile(resolve(output, name + ".js"), compiled.outputText);
}
for (const name of [
  "black-hoodie-edge-profile.json",
  "black-hoodie-rigid-profile.json",
  "black-hoodie-continuation-atlas.json",
])
  await copyFile(resolve(editor, name), resolve(output, name));
const require = createRequire(import.meta.url);
const { projectEdges } = require(resolve(output, "edge-profile.js"));
const { projectRigidEdges, projectContinuousEdges } = require(
  resolve(output, "rigid-edge-profile.js"),
);
if (process.argv.includes("--motion")) {
  const { bounds, rectIntersection } = require(resolve(output, "edge-profile.js"));
  const profile = require(resolve(output, "black-hoodie-rigid-profile.json"));
  const result = compareMotion({
    projectRigidEdges,
    projectContinuousEdges,
    bounds,
    rectIntersection,
    profile,
  });
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}
const results = {};
for (const [name, cx, cy, width, height, count] of [
  ["flank", 586, 650, 240, 180, 150],
  ["sleeve", 440, 335, 320, 324, 100],
  ["corner", 685, 785, 380, 360, 100],
  ["large", 887, 440, 1450, 1100, 70],
  ["giant", 887, 445, 4960, 3500, 18],
]) {
  results[name] = {};
  for (const [version, project] of [
    ["v2", projectEdges],
    ["v3", projectRigidEdges],
    ["v4", projectContinuousEdges],
  ]) {
    const samples = [];
    let finalPatches = [];
    for (let i = -4; i < count; i++) {
      const x = cx + Math.sin(i) * 9 - width / 2,
        y = cy - height / 2;
      const frame = [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ];
      const start = performance.now();
      finalPatches = [...project("front", frame).values()].flat();
      if (i >= 0) samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    results[name][version] = {
      samples: count,
      p50ms: +samples[Math.floor(count * 0.5)].toFixed(3),
      p95ms: +samples[Math.floor(count * 0.95)].toFixed(3),
      finalPolygons: finalPatches.reduce((n, p) => n + p.target.length, 0),
      finalPaints: finalPatches.length,
    };
  }
}
console.log(JSON.stringify(results, null, 2));
