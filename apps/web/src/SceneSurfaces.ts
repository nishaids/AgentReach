import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Room, seats } from './geometry'
import { wallHeight } from './SceneFrame'

type Paint = CanvasRenderingContext2D
export function surface(w: number, h: number, paint: (p: Paint) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const p = canvas.getContext('2d')!
  paint(p)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

function wash(p: Paint, x: number, y: number, w: number, h: number, color: string) {
  p.save()
  p.translate(x, y)
  p.scale(w, h)
  const g = p.createRadialGradient(0, 0, 0.01, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  p.fillStyle = g
  p.fillRect(-1, -1, 2, 2)
  p.restore()
}

// Deterministic, baked carpet grain. Layouts only repaint when the footprint changes.
export function carpet(r: Room, chairs: ReturnType<typeof seats>) {
  return surface(1024, 1024, (p) => {
    p.scale(1024 / r.width, 1024 / r.depth)
    p.translate(r.width / 2, 0)
    p.fillStyle = '#1a222c'
    p.fillRect(-r.width / 2, 0, r.width, r.depth)
    wash(p, 0, 0, r.screen * 1.1, Math.min(r.depth, r.screen * 1.4), '#80ded961')
    for (let i = 0; i < 38000; i++) {
      p.fillStyle = i % 2 ? '#FFFFFF0b' : '#0000001e'
      p.fillRect((((i * 0.618034) % 1) - 0.5) * r.width, ((i * 0.45137) % 1) * r.depth, 0.02, 0.016)
    }
    p.fillStyle = '#c5eeff1a'
    for (let x = Math.ceil(-r.width / 2); x < r.width / 2; x++) p.fillRect(x, 0, 0.013, r.depth)
    for (let z = 1; z < r.depth; z++) p.fillRect(-r.width / 2, z, r.width, 0.013)
    for (const { x, z, col } of chairs) {
      wash(p, x, z + 0.07, 0.59, 0.64, '#010411ed')
      if (col === 0 || col === r.cols - 1) {
        const edge = Math.sign(x || 1) * (r.width / 2 - 0.31)
        wash(p, edge, z, 0.41, 0.59, '#a7d5ee46')
        p.fillStyle = '#cde5ff'
        p.fillRect(edge - 0.022, z - 0.117, 0.044, 0.234)
      }
    }
    p.strokeStyle = '#93bbc685'
    p.lineWidth = 0.024
    p.strokeRect(-r.width / 2 + 0.126, 0.126, r.width - 0.252, r.depth - 0.252)
  })
}

export function backdrop(r: Room) {
  const h = wallHeight(r)
  return surface(1024, 512, (p) => {
    p.scale(1024 / r.width, 512 / h)
    p.translate(r.width / 2, 0)
    p.fillStyle = '#121b24'
    p.fillRect(-r.width / 2, 0, r.width, h)
    wash(p, 0, h - r.bottom - (r.screen * 9) / 32, r.screen * 0.9, r.screen * 0.72, '#8de4dca8')
    for (const s of [-1, 1]) {
      const edge = s * r.width * 0.425
      wash(p, edge, h * 0.85, r.width * 0.15, h * 0.9, '#7c9dc0a2')
      wash(p, edge, 0, r.width * 0.16, h * 0.69, '#6995be9c')
    }
    for (let i = 0; i < r.width; i += 0.17) {
      p.fillStyle = '#01080a99'
      p.fillRect(i - r.width / 2, 0, 0.035, h)
      p.fillStyle = '#ccecff38'
      p.fillRect(i - r.width / 2 + 0.036, 0, 0.012, h)
    }
    p.fillStyle = '#08141d'
    p.fillRect(-r.width / 2, h - 0.11, r.width, 0.11)
  })
}

// Inward faces complete the audience view. The overhead camera sees a cutaway.
export function panels(width: number, height: number, ceiling: boolean) {
  return surface(512, 512, (p) => {
    p.scale(512 / width, 512 / height)
    p.fillStyle = ceiling ? '#131d26' : '#172430'
    p.fillRect(0, 0, width, height)
    for (let z = 0.5; z < (ceiling ? height : width); z += 2.2) {
      if (ceiling) {
        p.fillStyle = '#314154'
        p.fillRect(0, z, width, 0.015)
        for (const x of [0.21, 0.79]) {
          wash(p, x * width, z + 0.34, width * 0.21, 1.7, '#92c7f234')
          p.fillStyle = '#a3c2cb'
          p.fillRect(x * width - 0.28, z + 0.315, 0.56, 0.05)
        }
      } else {
        p.fillStyle = '#435568'
        p.fillRect(z, 0, 0.015, height)
        wash(p, z, height * 0.26, 0.8, height * 0.75, '#6995bd99')
        p.fillStyle = '#ace6ee'
        p.fillRect(z - 0.024, height * 0.18, 0.048, height * 0.29)
      }
    }
  })
}

export function projection(image: HTMLImageElement | null) {
  return surface(1024, 576, (p) => {
    if (image) {
      const scale = Math.min(1024 / image.width, 576 / image.height)
      const w = scale * image.width,
        h = scale * image.height
      p.fillStyle = '#0c151d'
      p.fillRect(0, 0, 1024, 576)
      p.drawImage(image, (1024 - w) / 2, (576 - h) / 2, w, h)
      return
    }
    p.fillStyle = '#eefcfa'
    p.fillRect(0, 0, 1024, 576)
    p.fillStyle = '#0f2a38'
    p.font = 'bold 32px monospace'
    p.fillText('01   /   OPTICS', 58, 78)
    p.font = 'bold 114px Arial, sans-serif'
    p.fillText('Light', 52, 222)
    p.fillText('& form', 52, 330)
    // Linework on the built-in slide is an illustration, never an observed signal.
    for (let i = 0; i < 66; i++) {
      p.beginPath()
      p.moveTo(-2, 422 + i * 5)
      p.bezierCurveTo(585, 695 - i * 3, 536, 23 + i * 8, 742 + i * 2, 73 + i * 5)
      p.bezierCurveTo(895, 68 + i * 4, 949, 260 + i * 5, 1030, 215 + i * 4)
      p.strokeStyle = 'hsl(' + (166 + 0.6 * i) + ' 85% ' + (44 - i * 0.4) + '%)'
      p.lineWidth = 3.2
      p.stroke()
    }
  })
}

export function tag(text: string, color: string) {
  return surface(320, 80, (p) => {
    p.fillStyle = '#09131ef2'
    p.beginPath()
    p.roundRect(2, 2, 316, 76, 12)
    p.fill()
    p.lineWidth = 2
    p.strokeStyle = color
    p.stroke()
    p.fillStyle = color
    p.font = 'bold 46px monospace'
    p.textAlign = 'center'
    p.textBaseline = 'middle'
    p.fillText(text, 160, 42, 302)
  })
}
