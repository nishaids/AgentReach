import type { Page } from "./ingest";
import { type Room, selected, observation, feasible } from "./geometry";
import type { Profile } from "../../../packages/contracts/profile";
export function analyze(page: Page, r: Room, p?: Profile) {
  const screen = p?.screenWidthM ?? r.screen;
  const scale = Math.min(screen / page.width, (screen * 9) / 16 / page.height);
  const pos = selected(r);
  return page.blocks
    .map((b, id) => {
      const mm = (b.em ?? b.h) * 0.7 * scale * 1000;
      const dx = (b.x + b.w / 2 - page.width / 2) * scale,
        dy = (page.height / 2 - b.y - b.h / 2) * scale;
      const geo = observation(
        { ...r, screen },
        p?.offsetM ?? pos.x,
        p?.distanceM ?? pos.z,
        mm,
        dx,
        dy,
      );
      return {
        ...b,
        id,
        mm,
        dx,
        dy,
        seatX: geo.x,
        seatZ: geo.z,
        distance: geo.distance,
        angle: geo.angle,
        oblique: geo.oblique,
        small: geo.angle < r.target,
        low: b.contrast !== undefined && b.contrast < 3,
      };
    })
    .sort((a, b) => a.angle - b.angle);
}
export function frontier<T extends { cost: number; angle: number }>(a: T[]) {
  return a.filter(
    (v) =>
      !a.some(
        (w) =>
          (w.cost < v.cost && w.angle >= v.angle) ||
          (w.cost <= v.cost && w.angle > v.angle),
      ),
  );
}
export type Proposal = {
  space: Room;
  angle: number;
  cost: number;
  score: number;
  state: string;
  range: number[];
  move: number;
  grow: number;
};
function verify(page: Page, r: Room, cap: number) {
  if (
    r.screen + 1 > r.width ||
    r.row < 0 ||
    r.row >= r.rows ||
    !page.blocks.length
  )
    return false;
  const { x, z } = selected(r),
    k = r.screen / Math.max(page.width, (page.height * 16) / 9);
  return page.blocks.every((b) => {
    const run = Math.hypot(x - (b.x + b.w / 2 - page.width / 2) * k, z);
    const y =
      r.bottom +
      (r.screen * 9) / 32 +
      (page.height / 2 - b.y - b.h / 2) * k -
      r.eye;
    const h = (k * cap * (b.em ?? b.h)) / 2;
    return (
      ((Math.atan2(y + h, run) - Math.atan2(y - h, run)) * 10800) / Math.PI >=
      r.target - 1e-8
    );
  });
}
// Limit the search to unchanged documents, declared front rows and larger displays.
export function solve(
  page: Page,
  r: Room,
  maxMove = 3,
  maxGrowth = 30,
  uncertainty = 0,
  weight = 0.7,
) {
  if (
    !Number.isInteger(maxMove) ||
    maxMove < 0 ||
    maxMove > 3 ||
    !Number.isFinite(maxGrowth) ||
    maxGrowth < 0 ||
    maxGrowth > 30 ||
    ![weight, uncertainty].every((n) => n >= 0 && n <= 1) ||
    uncertainty >= 0.7
  )
    throw RangeError("Unsupported search bounds");
  const all: Proposal[] = [];
  const cap = 0.7 - uncertainty;
  if (page.blocks.length && cap > 0)
    for (let move = 0; move <= Math.min(r.row, maxMove); move++) {
      for (let grow = 0; grow <= maxGrowth; grow += 10) {
        const space = {
          ...r,
          row: r.row - move,
          screen: +(r.screen * (1 + grow / 100)).toFixed(4),
        };
        if (space.screen > Math.min(r.width - 1, 12)) continue;
        const runs = analyze(page, space);
        const angle = runs[0].angle;
        const range = [-1, 1].map((sign) =>
          runs.reduce(
            (min, b) =>
              Math.min(
                min,
                observation(
                  space,
                  b.seatX,
                  b.seatZ,
                  b.mm * (1 + (sign * uncertainty) / 0.7),
                  b.dx,
                  b.dy,
                ).angle,
              ),
            Infinity,
          ),
        );
        const state = feasible(range, r.target);
        if (state === "SATISFIED" && !verify(page, space, cap)) continue;
        const cost = (move / 3 + grow / 30) / 2;
        const score =
          weight * cost + ((1 - weight) * r.target) / (r.target + angle);
        all.push({ space, move, grow, angle, cost, range, state, score });
      }
    }
  const options = frontier(all.filter((c) => c.state === "SATISFIED")).sort(
    (a, b) => a.score - b.score,
  );
  const best = options.at(0);
  const possible = all.filter((c) => c.state === "UNKNOWN");
  const ask = possible.some((c) => !best || c.score < best.score);
  return {
    all,
    options,
    best,
    ask,
    status: best
      ? "EXACT_WITHIN_DECLARED_CANDIDATES"
      : !all.length || possible.length
        ? "INSUFFICIENT_INFORMATION"
        : "NO_FEASIBLE_CORRECTION",
  };
}
export function checkPair(
  a: Profile,
  b: Profile,
  confirmed: boolean,
  threshold = 0.02,
) {
  if (
    !a.capture ||
    !b.capture ||
    a.revisionId === b.revisionId ||
    !confirmed ||
    !(threshold > 0)
  )
    return "INCONCLUSIVE";
  if (
    a.name !== b.name ||
    a.capture.session !== b.capture.session ||
    a.capture.device !== b.capture.device ||
    a.screenWidthM !== b.screenWidthM ||
    a.offsetM !== b.offsetM ||
    a.distanceM !== b.distanceM ||
    Date.parse(a.createdAt) >= Date.parse(b.createdAt)
  )
    return "CONDITIONS_NOT_COMPARABLE";
  const delta = [
    b.capture.contrast - a.capture.contrast,
    b.capture.detail - a.capture.detail,
  ];
  const gain = delta.some((v) => v > threshold),
    loss = delta.some((v) => v < -threshold);
  return gain && loss
    ? "INCONCLUSIVE"
    : gain
      ? "IMPROVED"
      : loss
        ? "DEGRADED"
        : "NO_MEASURABLE_IMPROVEMENT";
}
