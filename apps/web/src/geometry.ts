const toMinutes = 10800 / Math.PI;
function positive(n: number) {
  if (!Number.isFinite(n) || n <= 0)
    throw RangeError("Expected a finite positive length");
  return n;
}
export function metres({ unit, value }: { unit: string; value: number }) {
  const scale = (
    { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 } as Record<
      string,
      number
    >
  )[unit];
  return positive(value * scale);
}
export function arc(heightM: number, distanceM: number) {
  return 2 * Math.atan(positive(heightM) / positive(distanceM) / 2) * toMinutes;
}
export function span(eye: number[], top: number[], bottom: number[]) {
  function direction(p: number[]) {
    if (eye.length !== 3 || p.length !== 3)
      throw RangeError("Three coordinates required");
    const v = p.map((x, i) => x - eye[i]),
      norm = positive(Math.hypot(...v));
    return v.map((x) => x / norm);
  }
  const [a, b, c] = direction(top),
    [x, y, z] = direction(bottom);
  return (
    Math.atan2(
      Math.hypot(b * z - c * y, c * x - a * z, a * y - b * x),
      a * x + b * y + c * z,
    ) * toMinutes
  );
}
export function michelson(high: number, low: number) {
  if (!(high <= 1 && high >= low && low >= 0 && high + low > 1e-10))
    throw RangeError("Invalid patch levels");
  return (high - low) / (high + low);
}
export function feasible(interval: number[] | null, min: number) {
  if (
    !interval ||
    interval.length !== 2 ||
    interval[0] < 0 ||
    min < 0 ||
    interval[0] > interval[1] ||
    !interval.every(Number.isFinite) ||
    !Number.isFinite(min)
  )
    return "UNKNOWN";
  return interval[0] >= min
    ? "SATISFIED"
    : interval[1] < min
      ? "VIOLATED"
      : "UNKNOWN";
}
export const rooms = [
  {
    name: "Lecture hall",
    width: 11,
    depth: 14,
    screen: 5,
    bottom: 1.2,
    eye: 1.15,
    rows: 8,
    cols: 10,
    row: 6,
    col: 6,
    glyph: 36,
    target: 12,
  },
  {
    name: "Small classroom",
    width: 7,
    depth: 9,
    screen: 3,
    bottom: 1,
    eye: 1.15,
    rows: 5,
    cols: 6,
    row: 4,
    col: 2,
    glyph: 30,
    target: 12,
  },
  {
    name: "Auditorium",
    width: 19,
    depth: 25,
    screen: 8,
    bottom: 1.5,
    eye: 1.15,
    rows: 14,
    cols: 18,
    row: 11,
    col: 8,
    glyph: 50,
    target: 12,
  },
];
export type Room = (typeof rooms)[number];
export function seatName(r: { row: number; col: number }) {
  return String.fromCharCode(65 + r.row) + String(r.col + 1).padStart(2, "0");
}
export function observation(
  r: Room,
  x: number,
  z: number,
  heightMm = r.glyph,
  dxM = 0,
  dyM = 0,
) {
  const y = r.bottom + (r.screen * 9) / 32 + dyM,
    h = positive(heightMm) / 2000;
  const distance = Math.hypot(x - dxM, positive(z), y - r.eye);
  return {
    distance,
    x,
    z,
    angle: span([x, r.eye, z], [dxM, y + h, 0], [dxM, y - h, 0]),
    oblique: (Math.acos(z / distance) * 180) / Math.PI,
  };
}
export function selected(r: Room) {
  const offset = (r.col + 0.5) / r.cols - 0.5;
  const x =
    r.width *
    (r.cols % 2 ? offset * 0.83 : offset * 0.75 + Math.sign(offset) * 0.04);
  const z = r.depth * (0.22 + (0.7 * r.row) / (r.rows - 1));
  return { ...observation(r, x, z), row: r.row, col: r.col };
}
export function seats(r: Room) {
  return Array.from({ length: r.rows * r.cols }, (_, i) =>
    selected({ ...r, row: Math.floor(i / r.cols), col: i % r.cols }),
  );
}

// Heights and distances are closed SI intervals. Missing evidence stays missing.
export function angularInterval(
  heightM: readonly [number, number] | null,
  distanceM: readonly [number, number] | null,
) {
  if (!heightM || !distanceM) return null;
  if (heightM[0] > heightM[1] || distanceM[0] > distanceM[1])
    throw RangeError("Inverted length interval");
  return [arc(heightM[0], distanceM[1]), arc(heightM[1], distanceM[0])] as [
    number,
    number,
  ];
}

