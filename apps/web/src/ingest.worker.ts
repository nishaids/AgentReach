// PDF.js runs entirely inside this dedicated worker. Importing its message
// handler here uses a local port and avoids a second worker and remote URLs.
import 'pdfjs-dist/build/pdf.worker.mjs'
import {
  AnnotationMode,
  getDocument,
  Util,
  type PDFPageProxy,
} from 'pdfjs-dist'
import type { Page, Reply } from './ingest'

const reply = (data: Reply) => self.postMessage(data)
class ImportError extends Error {}
const maxPixels = 24_000_000
const longSide = 1440
const linear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

function range(
  { data: pixels, width }: ImageData,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  let low = 1,
    high = 0
  for (let row = y0; row < y1; row++)
    for (let i = (row * width + x0) * 4; i < (row * width + x1) * 4; i += 4) {
      const y =
        linear[pixels[i]] * 0.2126 +
        linear[pixels[i + 1]] * 0.7152 +
        linear[pixels[i + 2]] * 0.0722
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
  return (high + 0.05) / (low + 0.05)
}

function surface(width: number, height: number, scale: number) {
  const canvas = new OffscreenCanvas(
    Math.ceil(width * scale),
    Math.ceil(height * scale),
  )
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx)
    throw new ImportError(
      'No preview memory available. Close other tabs and retry.',
    )
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return ctx
}

async function preview(
  ctx: OffscreenCanvasRenderingContext2D,
  blocks: Page['blocks'] = [],
  scale = 1,
) {
  const { width, height } = ctx.canvas
  const pixels = ctx.getImageData(0, 0, width, height)
  const contrast = range(pixels, 0, 0, width, height)
  // A malicious PDF could stack thousands of overlapping text runs.
  // Skip further local measurements after four equivalent full frames.
  let budget = 4 * width * height
  for (const b of blocks) {
    const x0 = Math.floor(b.x * scale),
      y0 = Math.floor(b.y * scale)
    const x1 = Math.min(width, Math.ceil((b.x + b.w) * scale)),
      y1 = Math.min(height, Math.ceil((b.y + b.h) * scale))
    budget -= (x1 - x0) * (y1 - y0)
    if (budget < 0) break
    b.contrast = range(pixels, x0, y0, x1, y1)
  }
  const blob = await ctx.canvas.convertToBlob({
    type: 'image/webp',
    quality: 0.91,
  })
  const reader = new FileReader()
  const image = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return { contrast, image }
}

function imageSize(bytes: Uint8Array, mime: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (mime === 'image/png') return [view.getUint32(16), view.getUint32(20)]
  if (mime === 'image/webp') {
    const type = String.fromCharCode(...bytes.slice(12, 16))
    if (type === 'VP8X')
      return [24, 27].map((i) => 1 + (view.getUint32(i, true) & 0xffffff))
    if (type === 'VP8L') {
      const packed = view.getUint32(21, true)
      return [1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff)]
    }
    if (type === 'VP8 ')
      return [26, 28].map((i) => view.getUint16(i, true) & 0x3fff)
  }
  if (mime === 'image/jpeg') {
    for (let i = 2; i + 9 < bytes.length && bytes[i] === 255;) {
      while (bytes[i] === 255) i++
      const marker = bytes[i++]
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      )
        return [view.getUint16(i + 5), view.getUint16(i + 3)]
      const length = view.getUint16(i)
      if (length < 2 || marker === 0xda) break
      i += length
    }
  }
  throw new ImportError('Unsupported image header. Export a new PNG and retry.')
}

async function raster(
  file: File,
  bytes: Uint8Array,
  type: string,
): Promise<Page> {
  const [w, h] = imageSize(bytes, type)
  if (!(w > 0 && h > 0 && w * h <= maxPixels && Math.max(w, h) <= 32000))
    throw new ImportError(
      'Resize this image to at most 24 megapixels and 32,000 px per side.',
    )
  const bitmap = await createImageBitmap(file)
  const { width, height } = bitmap
  const ctx = surface(
    width,
    height,
    Math.min(1, longSide / Math.max(width, height)),
  )
  ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height)
  bitmap.close()
  return { width, height, blocks: [], ...(await preview(ctx)) }
}

// Normalize the baseline and ascent vectors into a top-left axis-aligned
// em box. Rotated runs are envelopes, never claimed to be ink outlines.
async function extract(page: PDFPageProxy): Promise<Page['blocks']> {
  const vp = page.getViewport({ scale: 1 })
  const { items, styles } = await page.getTextContent()
  if (items.length > 10_000)
    throw new ImportError('Too many text runs. Export a simpler PDF.')
  const blocks: Page['blocks'] = []
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue
    const { fontName, str } = item
    const style = styles[fontName]
    const [a, b, u, v, x, y] = Util.transform(vp.transform, item.transform)
    const len = Math.hypot(a, b)
    const em = Math.hypot(u, v)
    if (!len || !em || !Number.isFinite(em)) continue
    const c = style?.vertical ? (a * em) / len : u
    const d = style?.vertical ? (b * em) / len : v
    const advance = (style?.vertical ? item.height : item.width) * page.userUnit
    const dx = (advance * (style?.vertical ? -b : a)) / len
    const dy = (advance * (style?.vertical ? a : b)) / len
    const ascent = style?.ascent ?? 0.8
    const left = x + c * ascent + Math.min(0, -c) + Math.min(0, dx)
    const top = y + d * ascent + Math.min(0, -d) + Math.min(0, dy)
    const x0 = Math.max(0, left),
      y0 = Math.max(0, top)
    const w = Math.min(vp.width, left + Math.abs(c) + Math.abs(dx)) - x0
    const h = Math.min(vp.height, top + Math.abs(d) + Math.abs(dy)) - y0
    if (w > 0 && h > 0)
      blocks.push({
        text: str,
        x: x0,
        y: y0,
        w,
        h,
        em,
        font: style?.fontFamily || fontName,
      })
  }
  return blocks
}

async function pdfPage(page: PDFPageProxy): Promise<Page> {
  const { width, height } = page.getViewport({ scale: 1 })
  if (!(width > 0 && height > 0 && Math.max(width, height) <= 100000))
    throw new ImportError(
      'Unsupported page dimensions. Export at presentation size.',
    )
  const scale = longSide / Math.max(width, height)
  const ctx = surface(width, height, scale)
  const [blocks] = await Promise.all([
    extract(page),
    page.render({
      canvas: ctx.canvas as unknown as HTMLCanvasElement,
      viewport: page.getViewport({ scale }),
      annotationMode: AnnotationMode.DISABLE,
    }).promise,
  ])
  const data = await preview(ctx, blocks, scale)
  page.cleanup()
  return { width, height, blocks, ...data }
}

async function pdf(data: Uint8Array) {
  const task = getDocument({
    data,
    stopAtErrors: true,
    useWasm: false,
    useWorkerFetch: false,
    maxImageSize: maxPixels,
    canvasMaxAreaInBytes: 64 * 1024 * 1024,
    ownerDocument: {
      fonts: (self as unknown as { fonts: FontFaceSet }).fonts,
      createElement(name: string) {
        if (name === 'canvas') return new OffscreenCanvas(1, 1)
        throw new ImportError(
          'This document uses unsupported rendering features. Export a flattened copy.',
        )
      },
    } as unknown as HTMLDocument,
    verbosity: 0,
  })
  try {
    const doc = await task.promise
    if (doc.numPages > 80)
      throw new ImportError('Split this PDF into files of 80 pages or fewer.')
    const pages: Page[] = []
    let size = 0
    // Bound in-flight canvases. Retain the compressed preview only.
    for (let i = 1; i <= doc.numPages; i++) {
      reply({ progress: 'Reading page ' + i + ' of ' + doc.numPages })
      const page = await pdfPage(await doc.getPage(i))
      size += page.image.length + JSON.stringify(page.blocks).length
      if (size > 48 * 1024 * 1024)
        throw new ImportError(
          'Preview limit reached. Split the original into smaller PDFs.',
        )
      pages.push(page)
    }
    return pages
  } finally {
    await task.destroy()
  }
}

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const head = String.fromCharCode(...bytes.subarray(0, 12))
    const type = head.startsWith('%PDF-')
      ? 'application/pdf'
      : head.startsWith('\x89PNG\r\n\x1a\n')
        ? 'image/png'
        : head.startsWith('\xff\xd8\xff')
          ? 'image/jpeg'
          : head.startsWith('RIFF') && head.endsWith('WEBP')
            ? 'image/webp'
            : ''
    if (
      !type ||
      (file.type &&
        file.type !== type &&
        file.type !== 'application/octet-stream')
    )
      throw new ImportError(
        'Choose a matching PDF, JPEG, PNG or WebP. Export slides as PDF first.',
      )
    const pages =
      type === 'application/pdf'
        ? await pdf(bytes)
        : [await raster(file, bytes, type)]
    reply({ pages })
  } catch (error) {
    reply({
      error:
        error instanceof ImportError
          ? error.message
          : error instanceof Error && error.name === 'PasswordException'
            ? 'Password-protected PDF. If authorized, export an unlocked copy and retry.'
            : 'Unable to read this file. Your original is unchanged. Export a new PDF or image and retry.',
    })
  }
}
