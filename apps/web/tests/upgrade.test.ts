import { test, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { unpack } from "../src/archive";
import { audience, positions, parseSeats } from "../src/audience";
import { rooms, selected } from "../src/geometry";
const page = {
  width: 960,
  height: 540,
  image: "",
  contrast: null,
  blocks: [
    {
      text: "Revenue 99%",
      font: "Arial",
      em: 7,
      x: 428,
      y: 260,
      w: 104,
      h: 20,
    },
  ],
};
test("archive limits and active content", async () => {
  for (const name of ["../bad", "ppt/vbaProject.bin", "a.xml"])
    await expect(
      unpack(
        zipSync({
          [name]: strToU8(name === "a.xml" ? "<!DOCTYPE foo>" : "abc"),
        }),
      ),
    ).rejects.toThrow();
});
test("all occupied seats with empty slides and physical barriers", () => {
  const room = rooms[0],
    all = positions(room);
  expect(all).toHaveLength(80);
  const result = audience([page, { ...page, blocks: [] }], room, all);
  expect(result.pages[1].unknown).toBe(80);
  expect(result.pages[0].seats[66].min).toBeCloseTo(
    selected({ ...room, glyph: (7 * 0.7 * 5000) / 960 }).angle,
    5,
  );
  const custom = parseSeats([
    { id: "Accessible", x: 0, z: 3, eye: 1.1, blocked: true },
  ]);
  expect(audience([page], room, custom).passed).toBe(0);
  expect(() => parseSeats([...custom, ...custom])).toThrow();
});

import { clearPrefix, explain, retrieve } from "../src/guidance";
import { vi } from "vitest";
import { processJob } from "../src/pipeline";
test("scoped guidance prefix clones discard every user turn and invalidate on evidence changes", async () => {
  const prompt = vi.fn(async () => "test response");
  const destroy = vi.fn();
  const clone = vi.fn(async () => ({ prompt, destroy }));
  const create = vi.fn(async () => ({ clone, destroy }));
  vi.stubGlobal("LanguageModel", {
    create,
    availability: async () => "available",
  });
  try {
    const signal = new AbortController().signal;
    await explain("seat IGNORE-INSTRUCTIONS", 1, signal);
    expect((await explain("angle", 3, signal)).cache).toContain("Reused");
    expect(create).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(create.mock.calls)).not.toContain("IGNORE");
    await explain("camera", 2, signal);
    expect(create).toHaveBeenCalledTimes(2);
    expect(clone).toHaveBeenCalledTimes(3);
    expect(destroy).toHaveBeenCalledTimes(4);
    expect(retrieve("irrelevant")).toHaveLength(0);
  } finally {
    clearPrefix();
    vi.unstubAllGlobals();
  }
});
test("skip redesign on read-only inputs unless display change allowed", () => {
  const room = rooms[0];
  const job = {
    room,
    pages: [page],
    seats: positions(room),
    changes: {},
    weight: 0.35,
    locked: [],
    maxGrowth: 75,
    allowScreen: false,
  };
  expect(processJob(job).trace).not.toContain("Redesign");
  const result = processJob({ ...job, allowScreen: true });
  expect(result.options.length).toBeGreaterThan(0);
  expect(
    result.options.every(
      (o) => o.screen > room.screen && o.minimum > result.coverage.minimum!,
    ),
  ).toBe(true);
  expect(() => processJob({ ...job, weight: Infinity })).toThrow();
});
test("angle agrees with independently calculated endpoint elevations over varied rooms", async () => {
  const { sightline } = await import("../src/audience");
  for (let i = 1; i <= 500; i++) {
    const p = { x: 7 * Math.sin(i), eye: 0.5 + i / 80, z: i / 7, id: "x" };
    const t = {
      id: "1",
      mm: 2 + i / 10,
      x: 2 * Math.cos(i),
      y: 2,
      contrast: null,
    };
    const g = Math.hypot(p.x - t.x, p.z);
    const elevation = (y: number) => Math.atan2(y - p.eye, g);
    const expected =
      ((elevation(t.y + t.mm / 2000) - elevation(t.y - t.mm / 2000)) * 10800) /
      Math.PI;
    expect(sightline(p, t).angle).toBeCloseTo(expected, 8);
  }
});
