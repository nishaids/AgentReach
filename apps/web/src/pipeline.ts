import {
  audience,
  projected,
  sightline,
  type Changes,
  type Position,
} from "./audience";
import type { Room } from "./geometry";
import type { Page } from "./ingest";
import { fits, isolated, verifyInk, verifyTransition } from "./verify";
import { canvasFont } from "./presentation";

export type Job = {
  pages: Page[];
  room: Room;
  seats: Position[];
  locked: string[];
  maxGrowth: number;
  weight: number;
  allowScreen: boolean;
  changes: Changes;
};
export type Strategy = {
  name: string;
  changes: Changes;
  screen: number;
  minimum: number;
  below: number;
  passed: number;
  effort: number;
  score: number;
};
function propose(
  { pages, seats, locked, maxGrowth, changes }: Job,
  room: Room,
  extra: number,
) {
  const edits = { ...changes };
  const targets = pages.map((page) => {
    const dims = projected(page, room);
    const shapes = new Map(page.scene?.items.map((s) => [s.id, s]));
    const blocks = page.blocks.map((b, j) => {
      const s = b.key && shapes.get(b.key);
      if (!s || locked.includes(s.id) || !isolated(page, s)) return b;
      const ray = dims[j];
      let worst = Infinity;
      for (const seat of seats)
        if (!seat.blocked) worst = Math.min(worst, sightline(seat, ray).angle);
      if (worst >= room.target) return b;
      const current = b.em ?? s.size;
      let size = Math.min(
        180,
        Math.floor(s.size * (1 + maxGrowth / 100) * 2) / 2,
        Math.ceil(
          (current + ((current * room.target) / worst - current) * extra) * 2,
        ) / 2,
        extra < 1
          ? Math.ceil(
              (current + (s.size * (1 + maxGrowth / 100) - current) * extra) *
                2,
            ) / 2
          : 180,
      );
      while (size > current && !fits(s, size)) size -= 0.5;
      if (!(size > current)) return b;
      try {
        verifyInk(s, size);
      } catch {
        return b;
      }
      const ctx = new OffscreenCanvas(1, 1).getContext("2d")!;
      ctx.font = canvasFont(s, size);
      const w = ctx.measureText(s.text).width;
      const x =
        s.align === "ctr"
          ? s.x + (s.w - w) / 2
          : s.align === "r"
            ? s.x + s.w - s.mx - w
            : s.x + s.mx;
      const y =
        s.anchor === "ctr"
          ? s.y + (s.h - size) / 2
          : s.anchor === "b"
            ? s.y + s.h - s.my - size * 1.1
            : s.y + s.my + size * 0.1;
      edits[s.id] = size;
      return { ...b, x, y, w, h: size, em: size };
    });
    return { ...page, blocks };
  });
  return { edits, targets };
}
export function processJob(job: Job) {
  const started = performance.now();
  const { pages, room, seats, weight } = job;
  if (
    !Number.isFinite(weight) ||
    weight < 0 ||
    weight > 1 ||
    !Number.isInteger(job.maxGrowth) ||
    job.maxGrowth < 0 ||
    job.maxGrowth > 100 ||
    !(room.screen > 0 && room.screen <= room.width && room.target > 0) ||
    !pages.length ||
    pages.some((p) => !(p.width > 0 && p.height > 0))
  )
    throw Error("Invalid analysis constraints.");
  const trace = [
    "Validated constraints",
    pages.length + " slides",
    seats.length + " seats",
  ];
  const coverage = audience(pages, room, seats);
  const geometryMs = performance.now() - started;
  trace.push(coverage.below + " below target");
  const choices: Strategy[] = [];
  const editable = pages.some((p) =>
    p.scene?.items.some((i) => i.editable && !job.locked.includes(i.id)),
  );
  const visible = seats.some((s) => !s.blocked);
  if (visible && coverage.below && (editable || job.allowScreen)) {
    trace.push("Redesign");
    const seen = new Set<string>();
    for (const growth of job.allowScreen ? [0, 10, 20, 30] : [0]) {
      const screen = Number((room.screen * (1 + growth / 100)).toFixed(4));
      if (screen > Math.min(room.width - 1, 12)) continue;
      const venue = { ...room, screen };
      for (const extra of editable
        ? growth
          ? [0, 0.5, 1, 1.5]
          : [0.5, 1, 1.5]
        : [0]) {
        const { edits, targets } =
          editable && extra > 0
            ? propose(job, venue, extra)
            : { edits: job.changes, targets: pages };
        const key = JSON.stringify([screen, edits]);
        if (seen.has(key)) continue;
        seen.add(key);
        const changeCount = Object.keys(edits).filter(
          (id) => edits[id] !== job.changes[id],
        ).length;
        if (!changeCount && !growth) continue;
        try {
          verifyTransition(pages, targets, room, venue, seats);
        } catch {
          continue;
        }
        const next = audience(targets, venue, seats);
        if (
          next.minimum === null ||
          next.minimum < (coverage.minimum ?? 0) - 1e-6 ||
          next.below > coverage.below
        )
          continue;
        const effort =
          changeCount /
            Math.max(
              1,
              pages.reduce((a, p) => a + p.blocks.length, 0),
            ) +
          growth / 30 +
          Object.values(edits).reduce((n, v) => n + v, 0) /
            Math.max(1, 180 * pages.reduce((a, p) => a + p.blocks.length, 0));
        const score =
          weight * effort +
          (1 - weight) *
            (next.below / Math.max(1, coverage.below) +
              room.target / (room.target + next.minimum));
        choices.push({
          name: [
            changeCount
              ? changeCount + (changeCount === 1 ? " font edit" : " font edits")
              : "",
            growth ? "Screen +" + growth + "%" : "",
          ]
            .filter(Boolean)
            .join(" · "),
          changes: edits,
          screen,
          minimum: next.minimum,
          below: next.below,
          passed: next.passed,
          effort,
          score,
        });
      }
    }
    if (editable) trace.push("Rendered fit");
    trace.push("Pareto ranking");
  }
  const options = choices
    .filter(
      (a) =>
        !choices.some(
          (b) =>
            b !== a &&
            b.effort <= a.effort &&
            b.minimum >= a.minimum &&
            b.below <= a.below &&
            b.passed >= a.passed &&
            (b.effort < a.effort ||
              b.minimum > a.minimum ||
              b.below < a.below ||
              b.passed > a.passed),
        ),
    )
    .sort((a, b) => a.score - b.score);
  trace.push("Evidence report");
  return {
    coverage,
    options,
    considered: choices.length,
    trace,
    geometryMs,
    ms: performance.now() - started,
  };
}
export type Outcome = ReturnType<typeof processJob>;
