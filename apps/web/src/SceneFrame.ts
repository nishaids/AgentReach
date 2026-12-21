import { Vector3 } from 'three'

type Envelope = { width: number; depth: number; bottom: number; screen: number }
export const wallHeight = (r: Envelope) => Math.max(3.2, r.bottom + (r.screen * 9) / 16 + 0.77)
export const overviewFov = 24

export function limits(r: Envelope) {
  return [-1, 1].flatMap((sign) => {
    const x = sign * (r.width / 2 + 0.14)
    return [
      new Vector3(x, wallHeight(r), -0.27),
      new Vector3(x, -0.22, -0.27),
      new Vector3(x, 0.42, r.depth),
      new Vector3(x, -0.22, r.depth),
    ]
  })
}

// For each support point, expand its required distance by its depth towards the
// camera. The tightest opposing edges determine both the fit and lens shift.
export function overview(r: Envelope, aspect: number, top: boolean) {
  const back = (top ? new Vector3(0, 1, 0.015) : new Vector3(-0.68, 0.69, 1)).normalize()
  const right = new Vector3(back.z, 0, -back.x).normalize()
  const up = new Vector3().crossVectors(back, right)
  const bounds = limits(r)
  const slope = Math.tan((overviewFov * Math.PI) / 360) * 0.925
  function fit(axis: Vector3, k: number) {
    const hi = Math.max(...bounds.map((p) => p.dot(axis) + k * p.dot(back)))
    const lo = Math.min(...bounds.map((p) => p.dot(axis) - k * p.dot(back)))
    return { offset: (hi + lo) / 2, distance: (hi - lo) / (2 * k) }
  }
  const x = fit(right, slope * aspect)
  const y = fit(up, slope)
  const shift = right.multiplyScalar(x.offset).addScaledVector(up, y.offset)
  const target = shift.clone().addScaledVector(back, back.z * r.depth * 0.5)
  const position = shift.addScaledVector(back, Math.max(x.distance, y.distance))
  return { position, target }
}
export function eyePose(
  r: { bottom: number; eye: number; screen: number },
  p: { x: number; z: number },
  aspect: number,
) {
  const position = new Vector3(p.x, r.eye, p.z)
  // Bisect the apparent angular bounds so every corner stays in front of
  // the optical axis, even from a seat near a large screen's outer edge.
  const corners = [-r.screen / 2, r.screen / 2].flatMap((x) =>
    [r.bottom, r.bottom + (r.screen * 9) / 16].map((y) => new Vector3(x, y, 0).sub(position)),
  )
  const center = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2
  const yaw = center(corners.map((c) => Math.atan2(c.x, -c.z)))
  const horizontal = new Vector3(Math.sin(yaw), 0, -Math.cos(yaw))
  const pitch = center(corners.map((c) => Math.atan2(c.y, c.dot(horizontal))))
  const right = new Vector3(Math.cos(yaw), 0, Math.sin(yaw))
  const forward = horizontal.multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch))
  const up = new Vector3().crossVectors(right, forward)
  const target = position.clone().addScaledVector(forward, -p.z / forward.z)
  // Widen the field of view only if needed to keep the entire slide framed.
  const slope = Math.max(
    0.5,
    0.65 / aspect,
    ...corners.map(
      (ray) =>
        (1.1 * Math.max(Math.abs(ray.dot(right)) / aspect, Math.abs(ray.dot(up)))) / ray.dot(forward),
    ),
  )
  const fov = (Math.atan(slope) * 360) / Math.PI
  return { position, target, fov }
}
