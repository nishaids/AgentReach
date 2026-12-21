import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { type Room, seats, selected, seatName } from './geometry'
import { wallHeight } from './SceneFrame'
import { backdrop, carpet, panels, projection, tag } from './SceneSurfaces'

type Vec = [number, number, number]
type Chair = ReturnType<typeof selected>
const mint = '#56dcc2'
const white = '#d3efff'
const solid = (color: string) => new T.MeshBasicMaterial({ color })
const matte = (color: string) => new T.MeshStandardMaterial({ color, roughness: 0.73 })

function add<M extends T.Object3D>(parent: T.Object3D, name: string, obj: M, pos: Vec = [0, 0, 0]) {
  obj.name = name
  obj.position.set(...pos)
  parent.add(obj)
  return obj
}

function box(root: T.Group, name: string, dims: Vec, center: Vec, material: T.Material) {
  return add(root, name, new T.Mesh(new T.BoxGeometry(...dims), material), center)
}

function line(root: T.Group, name: string, coords: Vec[], color: string, opacity = 1) {
  const path = new T.BufferGeometry().setFromPoints(coords.map((v) => new T.Vector3(...v)))
  return add(
    root,
    name,
    new T.Line(path, new T.LineBasicMaterial({ color, transparent: true, opacity })),
  )
}

function label(root: T.Group, name: string, pos: Vec, text: string, color: string) {
  const texture = tag(text, color)
  const label = add(
    root,
    name,
    new T.Sprite(new T.SpriteMaterial({ map: texture, depthTest: false })),
    pos,
  )
  label.renderOrder = 10
  return label
}

function frustum(
  root: T.Group,
  name: string,
  from: Vec,
  corners: Vec[],
  opacity: number,
  color: string,
) {
  const cone = new T.BufferGeometry()
  cone.setAttribute('position', new T.Float32BufferAttribute([from, ...corners].flat(), 3))
  cone.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1])
  const light = new T.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  })
  light.forceSinglePass = true
  add(root, name, new T.Mesh(cone, light))
}

function screenCorners(r: Room): Vec[] {
  const half = r.screen / 2,
    upper = r.bottom + (9 * r.screen) / 16
  return [
    [-half, upper, 0],
    [half, upper, 0],
    [half, r.bottom, 0],
    [-half, r.bottom, 0],
  ]
}

export function auditorium(r: Room) {
  const root = new T.Group()
  root.name = 'Lecture theatre'
  const { width: w, depth: d, screen: s, bottom: b } = r
  const high = wallHeight(r),
    height = (s * 9) / 16
  const positions = seats(r)
  const graphite = matte('#223040')
  const aluminium = matte('#788b9d')
  add(root, 'Reflected house light', new T.HemisphereLight('#bbdaff', '#4f6485', 1.35))
  add(root, 'Screen bounce', new T.DirectionalLight('#c4fffb', 2.05), [0, 4, -3])
  add(root, 'Aisle lighting', new T.DirectionalLight('#faf2e6', 1.05), [-3, 4, 2])
  box(root, 'Floor plinth', [w, 0.2, d], [0, -0.108, d / 2], graphite).userData.xr = { walkable: true }
  const floor = new T.Mesh(
    new T.PlaneGeometry(w, d),
    new T.MeshBasicMaterial({ map: carpet(r, positions) }),
  )
  add(root, 'Carpet', floor, [0, 0.001, d / 2]).rotation.x = -Math.PI / 2
  box(root, 'Stage wall', [w, high, 0.15], [0, high / 2, -0.262], graphite)
  const wall = new T.Mesh(new T.PlaneGeometry(w, high), new T.MeshBasicMaterial({ map: backdrop(r) }))
  add(root, 'Acoustic battens', wall, [0, high / 2, -0.178])
  box(
    root,
    'Projection surround',
    [s + 0.17, height + 0.17, 0.164],
    [0, b + height / 2, -0.096],
    matte('#0d131c'),
  )
  const display = new T.Mesh(
    new T.PlaneGeometry(s, height),
    new T.MeshBasicMaterial({ map: projection(null) }),
  )
  add(root, 'Projection', display, [0, b + height / 2, 0])
  const enclosure = add(root, 'Audience interior', new T.Group())
  const ceiling = new T.Mesh(
    new T.PlaneGeometry(w, d + 0.18),
    new T.MeshBasicMaterial({ map: panels(w, d, true) }),
  )
  add(enclosure, 'Ceiling', ceiling, [0, high, d / 2 - 0.09]).rotation.x = Math.PI / 2
  const sides = new T.MeshBasicMaterial({ map: panels(d, high, false) })
  const strip = solid('#98c6d7')
  for (const edge of [-1, 1]) {
    const side = edge === -1 ? 'West' : 'East'
    add(enclosure, side + ' baffles', new T.Mesh(new T.PlaneGeometry(d + 0.18, high), sides), [
      (edge * w) / 2,
      high / 2,
      d / 2 - 0.09,
    ]).rotation.y = (-edge * Math.PI) / 2
    box(root, side + ' aisle', [0.078, 0.12, d], [edge * (w / 2 - 0.039), 0.06, d / 2], graphite)
    box(root, side + ' aisle strip', [0.026, 0.006, d], [edge * (w / 2 - 0.039), 0.123, d / 2], strip)
    if (s < w * 0.8)
      box(
        root,
        side + ' wash',
        [0.043, high * 0.65, 0.013],
        [edge * w * 0.425, high * 0.52, -0.17],
        strip,
      )
  }
  const throwZ = Math.min(d * 0.59, s * 1.45)
  const lens: Vec = [0, high - 0.54, throwZ]
  box(root, 'Projector mount', [0.09, 0.38, 0.09], [0, high - 0.19, throwZ + 0.32], aluminium)
  box(root, 'Projector head', [0.64, 0.32, 0.52], [0, lens[1], throwZ + 0.32], graphite)
  box(root, 'Lens', [0.18, 0.16, 0.06], [0, lens[1], throwZ + 0.03], solid(white))
  frustum(root, 'Projection beam', lens, screenCorners(r), 0.048, white)

  const scale = Math.min(1, (w * 0.75) / r.cols / 0.77, (d * 0.7) / (r.rows - 1) / 0.78)
  const covers: T.InstancedMesh[] = []
  function row(name: string, size: Vec, center: Vec, material: T.Material, round = 0) {
    const part = round ? new RoundedBoxGeometry(...size, 1, round) : new T.BoxGeometry(...size)
    const mesh = new T.InstancedMesh(part, material, positions.length)
    const [x, y, z] = center
    positions.forEach((p, i) => {
      mesh.setMatrixAt(
        i,
        new T.Matrix4().makeScale(scale, 1, scale).setPosition(p.x + x * scale, y, p.z + z * scale),
      )
    })
    return add(root, name, mesh)
  }
  row('Pedestals', [0.28, 0.36, 0.17], [0, 0.18, 0], graphite)
  row('Floor anchors', [0.4, 0.04, 0.35], [0, 0.02, 0], graphite)
  const cloth = matte('#ffffff')
  covers.push(row('Cushions', [0.6, 0.12, 0.5], [0, 0.42, -0.045], cloth, 0.05))
  covers.push(row('Seat backs', [0.6, 0.69, 0.17], [0, 0.655, 0.29], cloth, 0.08))
  row('Rear trim', [0.36, 0.016, 0.008], [0, 0.89, 0.379], aluminium)
  for (const side of [-1, 1]) {
    row('Arm ' + side, [0.065, 0.34, 0.45], [side * 0.33, 0.437, 0.02], graphite)
    row('Armrest ' + side, [0.067, 0.038, 0.47], [side * 0.33, 0.626, 0.01], aluminium)
  }
  const pick = row(
    'Selectable seating',
    [0.73, 1.02, 0.68],
    [0, 0.51, 0.017],
    new T.MeshBasicMaterial({ visible: false }),
  )
  pick.userData.interactivity = { action: 'selectSeat', seats: positions.map(seatName) }
  const icons = new T.Group()
  const bars = new T.BoxGeometry(0.32, 0.015, 0.042)
  const signs = new T.InstancedMesh(bars, solid('#ffffff'), positions.length * 2)
  add(icons, 'Heatmap symbols', signs)
  add(root, 'Heatmap', icons)
  const selection = add(root, 'Current position', new T.Group())
  function paint(r: Room, heat: boolean, external: boolean, guides: boolean) {
    enclosure.visible = !external
    const current = selected(r)
    let count = 0
    seats(r).forEach((p, i) => {
      const chosen = p.row === r.row && p.col === r.col
      const above = p.angle >= r.target
      const textile = new T.Color(heat ? (above ? '#3bc5b0' : '#faaf4c') : chosen ? mint : '#475c73')
      if (!chosen && !heat)
        textile.multiplyScalar(0.66 + 0.31 * (1 - p.row / r.rows) + 0.064 * Math.cos(i * 2))
      covers.forEach((mesh) => mesh.setColorAt(i, textile))
      if (heat) {
        signs.setMatrixAt(
          count++,
          new T.Matrix4().makeScale(scale, 1, scale).setPosition(p.x, 0.49, p.z),
        )
        if (above)
          signs.setMatrixAt(
            count++,
            new T.Matrix4()
              .makeRotationY(Math.PI / 2)
              .scale(new T.Vector3(scale, 1, scale))
              .setPosition(p.x, 0.491, p.z),
          )
      }
    })
    signs.count = count
    signs.instanceMatrix.needsUpdate = true
    signs.computeBoundingSphere()
    covers.forEach((mesh) => {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    })
    disposeScene(selection)
    selection.clear()
    icons.visible = external && heat
    if (external) return mark(selection, current, r, guides)
    return { tags: [], handle: null }
  }
  return { root, pick, positions, paint, display }
}

function mark(root: T.Group, seat: Chair, r: Room, guides: boolean) {
  const { x, z, distance } = seat
  const origin: Vec = [x, r.eye, z]
  const end: Vec = [0, r.bottom + (r.screen * 9) / 32, 0]
  const handle = add(
    root,
    'Viewer eye',
    new T.Mesh(new T.SphereGeometry(0.12, 16, 12), solid(mint)),
    origin,
  )
  const ring = add(
    root,
    'Selected chair',
    new T.Mesh(new T.TorusGeometry(0.44, 0.03, 6, 48), solid(mint)),
    [x, 0.7, z],
  )
  ring.rotation.x = -Math.PI / 2
  const tags = [label(root, 'Seat code', [x, r.eye + 0.86, z], seatName(seat), mint)]
  line(root, 'Eye marker', [origin, [x, r.eye + 0.72, z]], mint)
  if (guides) {
    const corners = screenCorners(r)
    frustum(root, 'Field of view', origin, corners, 0.094, mint)
    line(root, 'Horizontal span', [corners[0], origin, corners[1]], mint, 0.8)
    line(root, 'Sightline', [origin, end], white)
    const bound = r.bottom + (r.screen * 9) / 16 + 0.38
    const a = r.screen / 2
    line(
      root,
      'Width',
      [
        [-a, bound, 0],
        [a, bound, 0],
      ],
      white,
    )
    for (const side of [-1, 1]) {
      line(
        root,
        'Width tick ' + side,
        [
          [side * a, bound - 0.095, 0],
          [side * a, bound + 0.095, 0],
        ],
        white,
      )
    }
    tags.push(label(root, 'Screen width', [0, bound, 0], r.screen.toFixed(2) + ' m', white))
    tags.push(
      label(
        root,
        'Viewing distance',
        [x * 0.57, r.eye * 0.57 + end[1] * 0.43, z * 0.57],
        distance.toFixed(2) + ' m',
        mint,
      ),
    )
  }
  return { tags, handle }
}

export function disposeScene(root: T.Object3D) {
  const materials = new Set<T.Material>()
  root.traverse((node) => {
    if (node instanceof T.InstancedMesh) node.dispose()
    if (node instanceof T.Mesh || node instanceof T.Line || node instanceof T.Sprite) {
      if (!(node instanceof T.Sprite)) node.geometry.dispose()
      materials.add(node.material)
    }
  })
  materials.forEach((m) => {
    if ('map' in m && m.map instanceof T.Texture) m.map.dispose()
    m.dispose()
  })
}
