import { test, expect } from "vitest";
import fixtures from "../../../packages/fixtures/golden.json";
import {
  arc,
  span,
  metres,
  michelson,
  feasible,
  seats,
  rooms,
  selected,
} from "../src/geometry";
import { Profile, profileFor } from "../../../packages/contracts/profile";
for (const x of fixtures.frontal_angular_height)
  test(x.id, () =>
    expect(
      arc(metres(x.letter_height), metres(x.viewing_distance)),
    ).toBeCloseTo(x.expected_arcmin, 4),
  );
for (const x of fixtures.off_axis_vector_angle)
  test(x.id, () =>
    expect(span(x.eye_m, x.p1_m, x.p2_m)).toBeCloseTo(x.expected_arcmin, 4),
  );
for (const x of fixtures.interval_feasibility)
  test(x.id, () =>
    expect(feasible(x.interval_arcmin, x.min_threshold_arcmin)).toBe(
      x.expected,
    ),
  );
for (const x of fixtures.michelson_contrast)
  test(x.id, () => expect(michelson(x.i_max, x.i_min)).toBeCloseTo(x.expected));
test("guard invalid dimensions and intensities", () => {
  for (const x of [0, -1, NaN, Infinity]) {
    expect(() => arc(x, 1)).toThrow();
    expect(() => arc(1, x)).toThrow();
  }
  expect(() => michelson(0, 0)).toThrow();
  expect(() => michelson(0.1, 0.2)).toThrow();
  expect(() => span([0, 0, 0], [0, 0, 0], [0, 1, 0])).toThrow();
});
test("back rows and profile bounds", () => {
  for (const r of rooms) {
    expect(seats(r)).toHaveLength(r.rows * r.cols);
    expect(selected({ ...r, row: 0 }).angle).toBeGreaterThan(
      selected({ ...r, row: r.rows - 1 }).angle,
    );
    const p = profileFor(r, true);
    expect(Profile.parse(p)).toEqual(p);
    for (const bad of [
      { distanceM: null },
      { screenWidthM: 0 },
      { capture: {} },
      { schemaVersion: 2 },
      { hidden: 1 },
    ])
      expect(Profile.safeParse({ ...p, ...bad }).success).toBe(false);
  }
});
import { solve, frontier, checkPair, analyze } from "../src/analysis";
const sheet = {
  width: 1000,
  height: 500,
  image: "",
  contrast: 12,
  blocks: [{ x: 500, y: 250, w: 100, h: 10, font: "Test", text: "8.5" }],
};
test("fit page to active width, cap-height assumption and image-only", () => {
  expect(analyze(sheet, rooms[0])[0].mm).toBeCloseTo(35);
  expect(analyze({ ...sheet, blocks: [] }, rooms[0])).toEqual([]);
});
test("dominance agrees with exhaustive oracle on all subsets including ties", () => {
  const set = [
    [1, 1],
    [1, 1],
    [1, 2],
    [2, 1],
    [0, 3],
    [3, 0],
    [3, 3],
  ];
  for (let mask = 1; mask < 128; mask++) {
    const a = set
      .filter((_, i) => mask & (1 << i))
      .map(([cost, angle]) => ({ cost, angle }));
    expect(frontier(a)).toEqual(
      a.filter(
        (x) =>
          !a.some(
            (y) =>
              y.cost <= x.cost &&
              y.angle >= x.angle &&
              (y.cost !== x.cost || y.angle !== x.angle),
          ),
      ),
    );
  }
});
test("solver refuses unknowns, respects limits, suggests actual interventions", () => {
  const r = { ...rooms[0], target: 15 };
  expect(solve({ ...sheet, blocks: [] }, r).status).toBe(
    "INSUFFICIENT_INFORMATION",
  );
  expect(solve({ ...sheet, blocks: [] }, r).best).toBeUndefined();
  expect(solve(sheet, r, 0, 0, 0).status).toBe("NO_FEASIBLE_CORRECTION");
  expect(solve(sheet, r).best?.angle).toBeGreaterThanOrEqual(r.target);
  expect(solve(sheet, { ...r, target: 120 }).best).toBeUndefined();
  expect(solve(sheet, { ...r, target: 1 }).best?.cost).toBe(0);
});
test("rejects comparisons without controlled evidence", () => {
  const p = profileFor(rooms[0], true);
  expect(checkPair(p, p, true)).toBe("INCONCLUSIVE");
});
import { Measurement, manifest } from "../../../packages/contracts/evidence";
import android from "../../../packages/fixtures/android.json";
import { readQr, makeQr } from "../src/exchange";
import { PNG } from "pngjs";
test("Android profile survives QR and pixel decode", async () => {
  const png = PNG.sync.read(
    Buffer.from((await makeQr(Profile.parse(android))).split(",")[1], "base64"),
  );
  expect(
    readQr(new Uint8ClampedArray(png.data), png.width, png.height),
  ).toEqual(android);
  expect(() => readQr(new Uint8ClampedArray(4), 1, 1)).toThrow();
});
test("unknown is not zero and AR1 has four markers", () => {
  const record = {
    schemaVersion: 1,
    measurementId: "a",
    metric: "contrast",
    unit: "ratio",
    value: null,
    method: "patch",
    evidenceType: "unknown",
    measurementQuality: "unsupported",
    uncertainty: null,
    limitations: ["no sample"],
    sourceInputs: [],
    createdAt: android.createdAt,
  };
  expect(Measurement.parse(record)).toEqual(record);
  for (const bad of [
    { value: 0 },
    { measurementQuality: "valid" },
    { evidenceType: "measured" },
    { uncertainty: { low: 1, high: 0 } },
  ])
    expect(Measurement.safeParse({ ...record, ...bad }).success).toBe(false);
  expect(manifest("A1234DEF").markerCenters).toHaveLength(4);
  expect(() => manifest("BAD")).toThrow();
});
import { records } from "../../../packages/contracts/records";
test("entity records enforce version and explicit fields", () => {
  expect(Object.keys(records).length).toBe(25);
  const d = {
    schemaVersion: 1,
    id: "room",
    name: "Lab",
    displayId: "A",
    isDemo: true,
  };
  expect(records.Venue.parse(d)).toEqual(d);
  expect(records.Venue.safeParse({ ...d, schemaVersion: 2 }).success).toBe(
    false,
  );
});
import { angularInterval } from "../src/geometry";
test("interval limits monotone, missing and inverted", () => {
  expect(angularInterval([0.03, 0.03], [9, 11])).toEqual([
    arc(0.03, 11),
    arc(0.03, 9),
  ]);
  expect(angularInterval(null, [2, 3])).toBeNull();
  expect(() => angularInterval([1, 0], [2, 3])).toThrow();
  expect(feasible([1], 1)).toBe("UNKNOWN");
});
test("camera comparisons require matching conditions", () => {
  const a = Profile.parse(android);
  const b = {
    ...a,
    revisionId: "second",
    createdAt: "2026-12-20T01:00:00Z",
    capture: { ...a.capture!, contrast: 0.85 },
  };
  expect(checkPair(a, b, true)).toBe("IMPROVED");
  expect(
    checkPair(a, { ...b, capture: { ...b.capture, detail: 0.2 } }, true),
  ).toBe("INCONCLUSIVE");
  expect(checkPair(a, { ...b, offsetM: 1 }, true)).toBe(
    "CONDITIONS_NOT_COMPARABLE",
  );
  expect(
    checkPair(a, { ...b, capture: { ...b.capture, contrast: 0.3 } }, true),
  ).toBe("DEGRADED");
  expect(checkPair(a, { ...b, capture: a.capture }, true)).toBe(
    "NO_MEASURABLE_IMPROVEMENT",
  );
  expect(checkPair(a, b, false)).toBe("INCONCLUSIVE");
});
test("slide box retains page coordinates at off-center seat", () => {
  const run = analyze(sheet, rooms[0])[0];
  expect(run.x).toBe(500);
  expect(run.seatX).not.toBe(500);
});
import {
  detect,
  redesign,
  verifyScene,
  measurementSets,
} from "../src/corrections";
const scene = {
  width: 100,
  height: 60,
  items: [
    { id: "eq", text: "x=43", kind: "equation", x: 2, y: 4, w: 30, h: 10 },
    { id: "t", text: "Y", kind: "text", x: 45, y: 4, w: 10, h: 10 },
  ],
};
test("independent verifier rejects loss, overflow, overlap and geometry tampering", () => {
  for (const patch of [
    { text: "x=44" },
    { x: 99 },
    { x: 44 },
    { w: NaN },
    { w: 50 },
    { id: "t" },
    { kind: "text" },
  ]) {
    const edited = structuredClone(scene);
    Object.assign(edited.items[0], patch);
    expect(verifyScene(scene, edited)).toBe(false);
  }
  const variants = redesign(scene, 1.1, true);
  for (const key of ["A", "B", "C"] as const)
    expect(verifyScene(scene, variants[key]!)).toBe(true);
  expect(variants.B!.items[0].h).toBeGreaterThan(variants.A!.items[0].h);
  expect(redesign(scene, 1.1, false).A).toBeNull();
  expect(redesign(scene, 20, true).B).toBeNull();
});
test("minimum measurement sets eliminate ambiguity across scenarios", () => {
  expect(
    measurementSets([
      { values: { cap: 1, eye: 1 }, winner: "a" },
      { values: { cap: 1, eye: 2 }, winner: "a" },
      { values: { cap: 2, eye: 1 }, winner: "b" },
    ]),
  ).toEqual([["cap"]]);
  expect(
    measurementSets([
      { values: { cap: 1 }, winner: "a" },
      { values: { cap: 2 }, winner: "a" },
    ]),
  ).toEqual([]);
});
test("issues have real element references and source evidence", () => {
  const x = detect(sheet, { ...rooms[0], target: 50 }, 1);
  expect(x[0].elementId).toBe("1:0");
  expect(x[0].metric).toBe("arcmin");
  expect(solve(sheet, { ...rooms[0], target: 10 }, 0, 0, 0.2).ask).toBe(true);
  expect(() => solve(sheet, rooms[0], 3, Infinity)).toThrow();
});
import { Registry, cacheRun, orchestrate } from "../src/coordination";
test("bounded evidence pipeline caches revisioned pure inputs only", () => {
  const registry = new Registry();
  registry.add({
    id: "local",
    title: "AR1",
    claim: "screen reference",
    publisher: "AgentReach",
    version: "1",
    url: "local:pattern",
    retrievedAt: android.createdAt,
    invalidation: "pattern changed",
  });
  expect(registry.search("screen reference").length).toBe(1);
  registry.revoke("local");
  expect(registry.search("screen")).toEqual([]);
  const cache = cacheRun(2);
  const query = {
    documentHash: "abc",
    page: 1,
    room: rooms[0],
    revisionId: "one",
    method: "v1",
  };
  expect(cache(query, () => 10)).toBe(10);
  expect(cache(query, () => 20)).toBe(10);
  expect(cache({ ...query, revisionId: "two" }, () => 20)).toBe(20);
  const out = orchestrate(sheet, rooms[0], 1);
  expect(out.stages.at(-1)).toBe("PRESENTED");
  expect(out.stages.length).toBeLessThan(16);
  expect(out.recognition).toBeNull();
  expect(orchestrate({ ...sheet, blocks: [] }, rooms[0], 1).stages.at(-1)).toBe(
    "INSUFFICIENT_INFORMATION",
  );
});
import { relay } from "../src/relay";
test("no relay request without consent, secrets stay off URLs and guest links stay on origin", async () => {
  const calls: { url: string; opts: RequestInit }[] = [];
  const client = relay("https://relay.example", async (url, opts) => {
    calls.push({ url, opts });
    return Response.json(
      url.includes("/share/")
        ? { isDemo: false, distanceM: 8, offsetM: 0, screenWidthM: 4 }
        : { revisionId: "fixture" },
    );
  });
  const token = "x".repeat(43);
  await expect(
    client.sync(
      "hall",
      Profile.parse(android),
      null,
      "operation-1",
      token,
      false,
    ),
  ).rejects.toThrow();
  await expect(
    client.guest("https://other.example/share/1#" + token),
  ).rejects.toThrow();
  expect(calls).toHaveLength(0);
  await client.sync(
    "hall",
    Profile.parse(android),
    null,
    "operation-1",
    token,
    true,
  );
  expect(calls[0].url).toBe("https://relay.example/v1/profiles/hall");
  await client.guest("/share/example#" + token);
  expect(calls[1].url).toBe("https://relay.example/share/example");
  expect(new Headers(calls[1].opts.headers).get("Authorization")).toBe(
    "Bearer " + token,
  );
  expect(() => relay("http://relay.example")).toThrow();
});
