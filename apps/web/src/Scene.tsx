import { useEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { type Room, selected } from './geometry'
import { eyePose, overview, overviewFov } from './SceneFrame'
import { auditorium, disposeScene } from './SceneModel'
import { projection } from './SceneSurfaces'

type Input = {
  room: Room
  view: 'overview' | 'seat' | 'top' | 'front' | 'back'
  onSeat: (row: number, col: number) => void
  heat: boolean
  guides: boolean
  reset: number
  image?: string
  onFail: () => void
}

function cameraPose({ view, room: r }: Input, aspect: number) {
  if (view === 'overview' || view === 'top') {
    return { ...overview(r, aspect, view === 'top'), fov: overviewFov }
  }
  const row = view === 'seat' ? r.row : view === 'front' ? 0 : r.rows - 1
  const p = selected({ ...r, row })
  return eyePose(r, p, aspect)
}

type Pose = ReturnType<typeof cameraPose>

function viewer(canvas: HTMLCanvasElement, renderer: T.WebGLRenderer) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(overviewFov, 1, 0.26, 1200)
  const controls = new OrbitControls(camera, canvas)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  controls.screenSpacePanning = false
  controls.minDistance = 0.25
  controls.zoomSpeed = 1.08
  controls.maxPolarAngle = Math.PI * 0.49
  const ray = new T.Raycaster()
  const cursor = new T.Vector2()
  let model: ReturnType<typeof auditorium>
  let overlay: ReturnType<typeof model.paint>
  let current: Input
  let frame = 0
  let visible = true
  let live = true
  let moving: { start: number; from: Pose; to: Pose } | undefined
  let slide: HTMLImageElement | null = null

  function render(now: number) {
    frame = 0
    if (!live || !visible || document.hidden || !current || !canvas.clientWidth || !canvas.clientHeight)
      return
    if (moving) {
      const { start, from, to } = moving
      const t = T.MathUtils.smoothstep(now - start, 0, 440)
      camera.position.lerpVectors(from.position, to.position, t)
      camera.fov = T.MathUtils.lerp(from.fov, to.fov, t)
      controls.target.lerpVectors(from.target, to.target, t)
      camera.updateProjectionMatrix()
      controls.update()
      if (t >= 1) moving = undefined
      else invalidate()
    }
    camera.updateMatrixWorld()
    const local = new T.Vector3()
    for (const tag of overlay.tags) {
      const z = -local.copy(tag.position).applyMatrix4(camera.matrixWorldInverse).z
      const height = (z * 2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight
      const px = canvas.clientWidth < 460 ? 17 : 21
      const seatCode = tag.name === 'Seat code'
      const width = seatCode ? 2.5 : 4
      tag.scale.set(width * px * height, px * height, 1)
      tag.center.y = seatCode && current.view === 'top' ? -0.35 : 0.5
      tag.visible = z > 0
    }
    renderer.render(scene, camera)
    if (import.meta.env.DEV) {
      canvas.dataset.draws = String(renderer.info.render.calls)
      canvas.dataset.triangles = String(renderer.info.render.triangles)
    }
  }
  function invalidate() {
    if (!frame && visible && live && !document.hidden) frame = requestAnimationFrame(render)
  }
  function stop() {
    moving = undefined
  }
  function pose(animate: boolean) {
    const to = cameraPose(current, camera.aspect)
    const exterior = ['overview', 'top'].includes(current.view)
    camera.near = exterior ? 0.6 : 0.045
    controls.enabled = exterior
    controls.maxDistance = Math.max(100, to.position.distanceTo(to.target) * 2.4)
    controls.maxPolarAngle = exterior ? Math.PI * 0.49 : Math.PI
    controls.maxTargetRadius = exterior
      ? Math.max(current.room.width, current.room.depth) * 0.46
      : Infinity
    controls.cursor.copy(to.target)
    if (animate && !reduce.matches) {
      moving = {
        start: performance.now(),
        to,
        from: { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov },
      }
    } else {
      stop()
      controls.target.copy(to.target)
      camera.position.copy(to.position)
      camera.fov = to.fov
      controls.update()
      camera.updateProjectionMatrix()
    }
    invalidate()
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const cap = navigator.hardwareConcurrency <= 4 ? 1 : Math.min(2, Math.sqrt(2400000 / (w * h)))
    renderer.setPixelRatio(Math.min(devicePixelRatio, cap))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    if (current) pose(false)
  }
  function contextLost(e: Event) {
    e.preventDefault()
    if (live) current?.onFail()
  }
  const resize = new ResizeObserver(size)
  const seen = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting
    invalidate()
  })
  controls.addEventListener('change', invalidate)
  controls.addEventListener('start', stop)
  canvas.addEventListener('webglcontextlost', contextLost)
  resize.observe(canvas)
  seen.observe(canvas)
  document.addEventListener('visibilitychange', invalidate)
  size()

  // Marker drag snaps only to seats in the geometry model. Empty space orbits.
  function pick(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    cursor.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    )
    ray.setFromCamera(cursor, camera)
    const id = ray.intersectObject(model.pick, false)[0]?.instanceId
    return id === undefined ? undefined : model.positions[id]
  }
  function choose(e: PointerEvent) {
    const chair = pick(e)
    const r = current.room
    if (chair && (chair.row !== r.row || chair.col !== r.col)) current.onSeat(chair.row, chair.col)
  }
  let down: { x: number; y: number; id: number; marker: boolean } | undefined
  function press(e: PointerEvent) {
    if (!overlay.handle || e.button !== 0 || !e.isPrimary) return
    const seat = pick(e)
    const marker =
      !!ray.intersectObject(overlay.handle, false).length ||
      (seat?.row === current.room.row && seat?.col === current.room.col)
    if (marker) {
      controls.enabled = false
      canvas.setPointerCapture(e.pointerId)
      stop()
    }
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, marker }
  }
  function move(e: PointerEvent) {
    if (!overlay.handle) return
    if (down?.marker && down.id === e.pointerId) choose(e)
    else if (!e.buttons) canvas.style.cursor = pick(e) ? 'pointer' : 'grab'
  }
  function release(e: PointerEvent) {
    if (!down || down.id !== e.pointerId) return
    if (e.type === 'pointerup' && Math.hypot(down.x - e.clientX, down.y - e.clientY) < 5) choose(e)
    if (down.marker) controls.enabled = !!overlay.handle
    down = undefined
  }
  canvas.addEventListener('pointerdown', press, true)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  function setSlide(image: HTMLImageElement | null) {
    const material = model.display.material
    material.map?.dispose()
    material.map = projection(image)
    invalidate()
  }
  function update(next: Input) {
    const old = current
    const r = next.room
    current = next
    const rebuild =
      !old ||
      (['width', 'depth', 'rows', 'cols', 'screen', 'bottom'] as const).some((k) => old.room[k] !== r[k])
    if (rebuild) {
      if (model) {
        scene.remove(model.root)
        disposeScene(model.root)
      }
      model = auditorium(r)
      scene.add(model.root)
    }
    if (rebuild || old.image !== next.image) {
      if (slide) slide.onload = null
      slide = null
      if (!rebuild) setSlide(null)
      if (next.image && /^(?:data:image\/(?:png|jpeg|webp);base64,|blob:)/.test(next.image)) {
        const bitmap = new Image()
        slide = bitmap
        bitmap.onload = () => {
          if (live && bitmap === slide) setSlide(bitmap)
        }
        bitmap.src = next.image
      }
    }
    const exterior = ['overview', 'top'].includes(next.view)
    if (
      rebuild ||
      old.room !== r ||
      old.view !== next.view ||
      old.heat !== next.heat ||
      old.guides !== next.guides
    ) {
      overlay = model.paint(r, next.heat, exterior, next.guides)
      invalidate()
    }
    if (rebuild || old.view !== next.view || next.reset !== old.reset || (!exterior && r !== old.room)) {
      pose(!rebuild)
    }
  }
  function destroy() {
    live = false
    if (slide) slide.onload = null
    resize.disconnect()
    seen.disconnect()
    document.removeEventListener('visibilitychange', invalidate)
    canvas.removeEventListener('webglcontextlost', contextLost)
    canvas.removeEventListener('pointerdown', press, true)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', release)
    canvas.removeEventListener('pointercancel', release)
    cancelAnimationFrame(frame)
    controls.dispose()
    disposeScene(scene)
    renderer.dispose()
  }
  return { update, destroy }
}

export default function Scene(input: Input) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const instance = useRef<ReturnType<typeof viewer> | null>(null)
  useEffect(() => {
    const element = canvas.current!
    const context = element.getContext('webgl2', { alpha: true, antialias: true })
    if (!context) return
    try {
      const renderer = new T.WebGLRenderer({ canvas: element, context, alpha: true, antialias: true })
      instance.current = viewer(element, renderer)
    } catch {
      return
    }
    return () => {
      instance.current?.destroy()
      instance.current = null
    }
  }, [])
  useEffect(() => {
    if (!instance.current) {
      input.onFail()
      return
    }
    instance.current.update(input)
  }, [input])
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label="Interactive 3D auditorium. Select a seat or drag the highlighted chair. Drag empty space to orbit."
      style={{ display: 'block', width: '100%', height: '100%', cursor: 'grab' }}
    />
  )
}
