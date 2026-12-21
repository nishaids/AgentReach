import { analyze } from "./analysis";
import type { Room } from "./geometry";
import type { Page } from "./ingest";
import type { Profile } from "../../../packages/contracts/profile";

export type Issue = {
  elementId: string;
  metric: "arcmin" | "ratio";
  observed: number;
  threshold: number;
  reason: string;
  action: string;
  method: string;
};
export function detect(
  page: Page,
  room: Room,
  pageNumber: number,
  profile?: Profile,
) {
  const issues: Issue[] = [];
  for (const run of analyze(page, room, profile)) {
    const elementId = pageNumber + ":" + run.id;
    if (run.small)
      issues.push({
        elementId,
        metric: "arcmin",
        observed: run.angle,
        threshold: room.target,
        reason: "Below selected geometric target",
        action: "Move forward, enlarge screen or increase label size",
        method: "endpoint_070em",
      });
    if (run.low && run.contrast != null)
      issues.push({
        elementId,
        metric: "ratio",
        observed: run.contrast,
        threshold: 3,
        reason: "Narrow digital range",
        action: "Inspect foreground and background colors in source",
        method: "rendered_srgb_extrema",
      });
  }
  return issues;
}
type Item = {
  id: string;
  text: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type Layout = { width: number; height: number; items: Item[] };
// Accept only complete translations and uniform per-element scaling of immutable source content.
export function verifyScene(original: Layout, candidate: Layout) {
  if (
    !candidate ||
    candidate.width !== original.width ||
    candidate.height !== original.height ||
    !candidate.items.length ||
    candidate.items.length !== original.items.length ||
    ![original.width, original.height].every((n) => Number.isFinite(n) && n > 0)
  )
    return false;
  const ids = new Set<string>();
  return candidate.items.every((b, i) => {
    const a = original.items[i];
    if (
      !a.id ||
      ids.has(b.id) ||
      a.id !== b.id ||
      a.text !== b.text ||
      a.kind !== b.kind
    )
      return false;
    ids.add(b.id);
    if (
      ![a.w, a.h, b.w, b.h].every((n) => Number.isFinite(n) && n > 0) ||
      !Number.isFinite(b.x + b.y) ||
      Math.abs(b.w / a.w - b.h / a.h) > 1e-8 ||
      b.x < 0 ||
      b.y < 0 ||
      b.x + b.w > candidate.width ||
      b.y + b.h > candidate.height
    )
      return false;
    return candidate.items
      .slice(0, i)
      .every(
        (c) =>
          b.x >= c.x + c.w ||
          c.x >= b.x + b.w ||
          b.y >= c.y + c.h ||
          c.y >= b.y + b.h,
      );
  });
}
export function redesign(
  original: Layout,
  minScale: number,
  permitted: boolean,
) {
  const empty = { A: null, B: null, C: null };
  if (
    !permitted ||
    !Number.isFinite(minScale) ||
    minScale < 1 ||
    original.items.length > 200 ||
    !verifyScene(original, original)
  )
    return empty;
  const proposals: Layout[] = [];
  // A fixed 5% step set plus the exact request. Try anchors, then shelf reflow in source order.
  for (const scale of new Set([
    minScale,
    ...Array.from({ length: 21 }, (_, i) => 1 + i / 20).filter(
      (s) => s > minScale,
    ),
  ])) {
    const items = original.items.map((b) => ({
      ...b,
      w: b.w * scale,
      h: b.h * scale,
    }));
    const candidate = { ...original, items };
    if (!verifyScene(original, candidate)) {
      let x = 0,
        y = 0,
        h = 0;
      for (const item of items) {
        if (x + item.w > original.width) {
          x = 0;
          y += h + 1;
          h = 0;
        }
        item.x = x;
        item.y = y;
        x += item.w + 1;
        h = Math.max(h, item.h);
      }
    }
    if (verifyScene(original, candidate)) proposals.push(candidate);
  }
  if (!proposals.length) return empty;
  return {
    A: proposals[0],
    B: proposals.at(-1)!,
    C: proposals[Math.floor((proposals.length - 1) / 2)],
  };
}
// Exact minimum distinguishing subsets over explicitly supplied counterfactuals.
export function measurementSets(
  scenarios: { values: Record<string, number>; winner: string }[],
): string[][] | null {
  if (!scenarios.length) return null;
  const keys = Object.keys(scenarios[0].values).sort();
  if (
    keys.length > 12 ||
    scenarios.length > 128 ||
    scenarios.some(
      (x) =>
        Object.keys(x.values).length !== keys.length ||
        keys.some((k) => !Number.isFinite(x.values[k])),
    )
  )
    throw RangeError("Invalid scenario grid");
  const differences = new Set<number>();
  for (const a of scenarios)
    for (const b of scenarios)
      if (a.winner !== b.winner) {
        const mask = keys.reduce(
          (n, k, i) => (a.values[k] === b.values[k] ? n : n | (1 << i)),
          0,
        );
        if (!mask) return null;
        differences.add(mask);
      }
  if (!differences.size) return [];
  let size = Infinity,
    result: string[][] = [];
  for (let m = 1; m < 1 << keys.length; m++) {
    const subset = keys.filter((_, i) => m & (1 << i));
    if (subset.length > size || ![...differences].every((d) => d & m)) continue;
    if (subset.length < size) {
      size = subset.length;
      result = [];
    }
    result.push(subset);
  }
  return result;
}
