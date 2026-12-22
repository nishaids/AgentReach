import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { arc } from "../../../apps/web/src/geometry.ts";
import init, { evaluate } from "../target/wasm-web/agentreach_numerics.js";
const binary = await readFile(
  new URL("../target/wasm-web/agentreach_numerics_bg.wasm", import.meta.url),
);
await init({ module_or_path: binary });
const viaJson = (height_m, distance_m) =>
  JSON.parse(evaluate(JSON.stringify({ op: "angular", height_m, distance_m })))
    .value;
let reference;
for (const fn of [arc, viaJson]) {
  const samples = [];
  for (let j = -5; j < 100; j++) {
    let sum = 0;
    const start = performance.now();
    for (let i = 0; i < 10000; i++) sum += fn(0.03, 3 + (i % 120) / 10);
    if (j >= 0) samples.push(performance.now() - start);
    reference ??= sum;
    assert(Math.abs(reference - sum) < 1e-6);
  }
  samples.sort((a, b) => a - b);
  console.log(
    fn.name,
    "ms per 10000, p50/p95/p99",
    ...[49, 94, 98].map((i) => samples[i].toFixed(4)),
  );
}
