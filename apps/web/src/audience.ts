import { z } from "zod";
import { seatName, seats, type Room } from "./geometry";
import type { Page } from "./ingest";

const seat = z.strictObject({
  id: z.string().trim().min(1).max(48),
  x: z.number().min(-100).max(100),
  z: z.number().positive().max(200),
  eye: z.number().min(0.2).max(30),
  blocked: z.boolean().optional(),
});
export type Position = z.infer<typeof seat>;
export function parseSeats(input: unknown) {
  const values = z.array(seat).min(1).max(1000).parse(input);
  if (new Set(values.map((p) => p.id)).size !== values.length)
    throw Error("Each seat needs a unique ID.");
  return values;
}
export function positions(room: Room): Position[] {
  return seats(room).map((s) => ({
    id: seatName(s),
    x: s.x,
    z: s.z,
    eye: room.eye,
  }));
}
export type TextPage = Pick<Page, "blocks" | "width" | "height">;
export type Changes = Record<string, number>;
export function projected(page: TextPage, r: Room, changes: Changes = {}) {
  const scale = r.screen / Math.max(page.width, (page.height * 16) / 9);
  return page.blocks.map((block, i) => {
    const size = (block.key && changes[block.key]) || block.em || block.h;
    return {
      id: block.key ?? String(i + 1),
      mm: size * scale * 700,
      x: (block.x + block.w / 2 - page.width / 2) * scale,
      y:
        r.bottom +
        (r.screen * 9) / 32 +
        (page.height / 2 - block.y - block.h / 2) * scale,
      contrast: block.contrast ?? null,
    };
  });
}
type Ray = ReturnType<typeof projected>[number];
export function sightline(p: Position, t: Ray) {
  const dx = p.x - t.x,
    dy = t.y - p.eye,
    h = t.mm / 2000;
  const ground = Math.hypot(dx, p.z);
  return {
    angle:
      (Math.atan2(2 * h * ground, ground * ground + dy * dy - h * h) * 10800) /
      Math.PI,
    distance: Math.hypot(ground, dy),
    offAxis: (Math.atan2(Math.hypot(dx, dy), p.z) * 180) / Math.PI,
  };
}
export function audience(
  pages: TextPage[],
  room: Room,
  input: Position[],
  changes: Changes = {},
) {
  const occupied = parseSeats(input);
  const work = pages.reduce((n, p) => n + p.blocks.length, 0) * occupied.length;
  if (work > 3000000 || pages.length > 80)
    throw Error(
      "Analysis exceeds 3 million seat and text combinations. Split the deck or reduce the occupied area.",
    );
  const bins = [0, 0, 0, 0],
    summary = occupied.map((p) => ({
      id: p.id,
      passed: 0,
      unknown: 0,
      min: null as number | null,
    }));
  let below = 0,
    minimum = Infinity;
  const results = pages.map((page, index) => {
    const elements = projected(page, room, changes);
    let worst = Infinity,
      worstIndex = -1;
    const seats = occupied.map((p, i) => {
      const stats = summary[i];
      if (!elements.length || p.blocked) {
        if (!elements.length && !p.blocked) stats.unknown++;
        return {
          min: null,
          worst: null,
          below: null,
          pass: p.blocked ? false : null,
        };
      }
      let min = Infinity,
        failures = 0,
        which = 0;
      for (let j = 0; j < elements.length; j++) {
        const { angle } = sightline(p, elements[j]);
        if (!(angle > 0 && Number.isFinite(angle)))
          throw Error("Invalid projected text geometry.");
        if (angle < min) {
          min = angle;
          which = j;
        }
        if (angle < room.target) failures++;
        bins[
          angle < room.target * 0.5
            ? 0
            : angle < room.target
              ? 1
              : angle < room.target * 1.5
                ? 2
                : 3
        ]++;
      }
      if (min < worst) {
        worst = min;
        worstIndex = i;
      }
      stats.min = Math.min(stats.min ?? Infinity, min);
      if (!failures) stats.passed++;
      below += failures;
      return { min, worst: which, below: failures, pass: !failures };
    });
    minimum = Math.min(minimum, worst);
    return {
      slide: index + 1,
      seats,
      passed: seats.filter((s) => s.pass).length,
      unknown: seats.filter((s) => s.pass === null).length,
      worstIndex,
      elements,
    };
  });
  return {
    pages: results,
    positions: occupied,
    summary,
    passed: summary.filter((s) => s.passed === pages.length).length,
    below,
    bins,
    minimum: isFinite(minimum) ? minimum : null,
    work,
  };
}
export type Coverage = ReturnType<typeof audience>;
