import { z } from "zod";
const label = z.string().min(1).max(256);
export const EvidenceType = z.enum([
  "measured",
  "calculated",
  "user_provided",
  "model_estimated",
  "simulated",
  "unknown",
]);
export const Quality = z.enum([
  "valid",
  "valid_with_limitations",
  "insufficient",
  "recapture_required",
  "unsupported",
]);
export const Interval = z.strictObject({ low: z.number(), high: z.number() });
export const Measurement = z
  .strictObject({
    schemaVersion: z.literal(1),
    measurementId: label,
    metric: label,
    value: z.number().nullable(),
    unit: z.enum(["m", "mm", "deg", "arcmin", "ratio", "px"]),
    method: label,
    evidenceType: EvidenceType,
    measurementQuality: Quality,
    sourceInputs: z.array(label),
    uncertainty: Interval.nullable(),
    limitations: z.array(label),
    createdAt: z.iso.datetime(),
  })
  .refine((m) =>
    m.value === null
      ? m.evidenceType === "unknown" &&
        !m.uncertainty &&
        !m.measurementQuality.startsWith("valid")
      : m.evidenceType !== "unknown" &&
        (!m.uncertainty ||
          (m.uncertainty.low <= m.value && m.uncertainty.high >= m.value)),
  );
export function manifest(session: string) {
  z.string()
    .regex(/^[A-F0-9]{8}$/)
    .parse(session);
  return {
    schemaVersion: 1,
    pattern: "AR1",
    session,
    width: 1600,
    height: 900,
    markerCenters: [
      [80, 80],
      [1520, 80],
      [1520, 820],
      [80, 820],
    ],
    markerSize: 80,
    patchesXYWH: [
      [300, 300, 200, 200],
      [550, 300, 200, 200],
      [800, 300, 256, 200],
    ],
    barWidth: 8,
    sessionBits: parseInt(session, 16).toString(2).padStart(32, "0"),
    bitOrigin: [960, 70],
    bitCell: [10, 48],
    edge: [
      [1120, 300],
      [1220, 300],
      [1238, 500],
      [1120, 500],
    ],
  };
}
