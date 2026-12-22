import type { Shape } from "./presentation";
import { canvasFont } from "./presentation";
import type { Position, TextPage, Changes } from "./audience";
import type { Room } from "./geometry";
import type { Page } from "./ingest";

export function fits(s: Shape, size: number) {
  if (!s.editable || size < s.size || size > 180 || !Number.isFinite(size))
    return false;
  const available = s.w - 2 * s.mx,
    high = s.h - 2 * s.my;
  if (available <= 0 || high <= 0 || size * 1.35 > high) return false;
  const ctx = new OffscreenCanvas(1, 1).getContext("2d")!;
  ctx.font = canvasFont(s, size);
  const m = ctx.measureText(s.text);
  return (
    Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight) *
      1.08 <=
    available
  );
}
// A glyph's side bearing can extend into a margin. Paint at the actual insets
// and veto ink outside the shape. fits() separately checks the line advance.
export function verifyInk(s: Shape, size: number) {
  if (!fits(s, size))
    throw Error("The selected text no longer fits its shape.");
  const scale = Math.min(3, 2048 / s.w, 1024 / s.h),
    pad = 8;
  const w = Math.floor(s.w * scale),
    h = Math.floor(s.h * scale),
    insetX = s.mx * scale,
    insetY = s.my * scale;
  const canvas = new OffscreenCanvas(w + 2 * pad, h + 2 * pad);
  const ctx = canvas.getContext("2d")!;
  ctx.font = canvasFont(s, size * scale);
  ctx.textBaseline = "middle";
  const y =
    s.anchor === "ctr"
      ? h / 2
      : s.anchor === "b"
        ? h - insetY - 0.6 * scale * size
        : insetY + 0.6 * scale * size;
  ctx.textAlign =
    s.align === "ctr" ? "center" : s.align === "r" ? "right" : "left";
  ctx.fillText(
    s.text,
    pad + (s.align === "ctr" ? w / 2 : s.align === "r" ? w - insetX : insetX),
    pad + y,
  );
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let ink = 0;
  for (let i = 3; i < pixels.length; i += 4)
    if (pixels[i]) {
      const x = (i >> 2) % canvas.width,
        y = Math.floor((i >> 2) / canvas.width);
      if (x < pad || x >= pad + w || y < pad || y >= pad + h)
        throw Error("Rendered text crossed the shape bounds.");
      ink++;
    }
  if (!ink) throw Error("Unable to verify the rendered text.");
}
function elevation(
  page: TextPage,
  b: Page["blocks"][number],
  r: Room,
  p: Position,
) {
  const scale = Math.min(
    r.screen / page.width,
    (r.screen * 9) / 16 / page.height,
  );
  const dx = (b.x + b.w / 2 - page.width / 2) * scale;
  const mid =
    r.bottom +
    (r.screen * 9) / 32 +
    (page.height / 2 - b.y - b.h / 2) * scale -
    p.eye;
  const delta = (b.em ?? b.h) * 0.35 * scale;
  const distance = Math.hypot(p.x - dx, p.z);
  return (
    ((Math.atan2(mid + delta, distance) - Math.atan2(mid - delta, distance)) *
      10800) /
    Math.PI
  );
}
export function verifyCorrection(
  source: Page[],
  candidate: Page[],
  changes: Changes,
  locks: string[],
  r: Room,
  seats: Position[],
) {
  if (source.length !== candidate.length || !seats.some((p) => !p.blocked))
    throw Error("Cannot verify the audience or slide count.");
  const pending = new Set(Object.keys(changes));
  for (const [i, page] of source.entries()) {
    const other = candidate[i];
    if (
      page.width !== other.width ||
      page.height !== other.height ||
      page.blocks.length !== other.blocks.length
    )
      throw Error("Slide geometry changed.");
    const shapes = new Map(page.scene?.items.map((s) => [s.id, s]));
    for (const [j, b] of page.blocks.entries()) {
      const after = other.blocks[j];
      if (b.key !== after.key || b.text !== after.text)
        throw Error("Text or reading order changed.");
      if (!b.key || !pending.has(b.key)) {
        if (b.em !== after.em) throw Error("Unexpected font edit.");
        continue;
      }
      const s = shapes.get(b.key);
      if (
        !s ||
        locks.includes(s.id) ||
        after.em !== changes[b.key] ||
        after.em <= s.size ||
        !isolated(page, s)
      )
        throw Error("Unverified or locked element.");
      verifyInk(s, after.em);
      for (const seat of seats)
        if (
          !seat.blocked &&
          !(elevation(other, after, r, seat) > elevation(page, b, r, seat))
        )
          throw Error("A seat lost angular height.");
      pending.delete(b.key);
    }
  }
  if (pending.size) throw Error("Missing source element.");
}
export function isolated(page: TextPage & Pick<Page, "scene">, s: Shape) {
  return (
    s.x >= 0 &&
    s.y >= 0 &&
    s.w > 0 &&
    s.h > 0 &&
    s.x + s.w <= page.width &&
    s.y + s.h <= page.height &&
    page.scene!.items.every(
      (t) =>
        t.id === s.id ||
        (!t.rotation &&
          t.w > 0 &&
          t.h > 0 &&
          (s.x >= t.x + t.w ||
            s.y >= t.y + t.h ||
            t.x >= s.x + s.w ||
            t.y >= s.y + s.h)),
    )
  );
}

// Independent angle check, including display-only decisions and already edited runs.
export function verifyTransition(
  before: Page[],
  after: Page[],
  oldRoom: Room,
  newRoom: Room,
  seats: Position[],
) {
  let improved = false;
  if (before.length !== after.length) throw Error("Slide count changed.");
  for (const [i, p] of before.entries()) {
    const q = after[i];
    if (p.blocks.length !== q.blocks.length) throw Error("Missing text.");
    for (const [j, b] of p.blocks.entries()) {
      const next = q.blocks[j];
      if (next.key !== b.key || next.text !== b.text)
        throw Error("Source mismatch.");
      if (
        oldRoom.screen === newRoom.screen &&
        b.em === next.em &&
        b.x === next.x &&
        b.y === next.y &&
        b.w === next.w &&
        b.h === next.h
      )
        continue;
      for (const seat of seats) {
        if (seat.blocked) continue;
        const change =
          elevation(q, next, newRoom, seat) - elevation(p, b, oldRoom, seat);
        if (!Number.isFinite(change) || change < -1e-7)
          throw Error("A seat would lose angular height.");
        if (change > 1e-7) improved = true;
      }
    }
  }
  if (!improved) throw Error("No verified improvement.");
}
