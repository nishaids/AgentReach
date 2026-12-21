// From apps/web run node tests/ingest.browser.mjs.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'

const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 0 },
  plugins: [
    {
      name: 'test-document-import',
      resolveId(id) {
        if (id === '/test-fixture.js') return id
      },
      load(id) {
        if (id === '/test-fixture.js')
          return "export {PDFDocument, degrees} from 'pdf-lib'"
      },
      configureServer(instance) {
        instance.middlewares.use('/_check', (_req, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><html lang="en"><title>Import test</title><body></body></html>',
          )
        })
      },
    },
  ],
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 1700 },
  })
  page.on('pageerror', console.error)
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) console.error(msg.text())
  })
  await page.goto(server.resolvedUrls.local[0] + '_check')
  const result = await page.evaluate(async () => {
    const { ingest } = await import('/src/ingest.ts')
    const { sample } = await import('/src/sample.ts')
    const start = performance.now()
    const file = await sample()
    const progress = []
    const pages = await ingest(file, (msg) => progress.push(msg))
    const duration = performance.now() - start
    for (const p of pages) {
      const img = document.createElement('img')
      img.src = p.image
      img.style.width = '49%'
      img.style.margin = '0.5%'
      document.body.appendChild(img)
      await img.decode()
    }
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 300, 150)
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, 150, 150)
    const rasters = []
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      const blob = await new Promise((done) => canvas.toBlob(done, type))
      const [r] = await ingest(new File([blob], 'image', { type }), () => {})
      rasters.push([r.width, r.height, r.blocks.length, r.contrast])
    }
    const { PDFDocument, degrees } = await import('/test-fixture.js')
    const doc = await PDFDocument.create()
    const front = doc.addPage([300, 150])
    const photo = await doc.embedJpg(canvas.toDataURL('image/jpeg'))
    front.drawImage(photo, { x: 0, y: 0, width: 300, height: 150 })
    front.setRotation(degrees(90))
    const readPdf = async () =>
      new File([await doc.save()], 'test.pdf', { type: 'application/pdf' })
    const [rotated] = await ingest(await readPdf(), () => {})
    for (let i = 0; i < 80; i++) doc.addPage([300, 150])
    const invalid = []
    for (const f of [
      new File(['test'], 'x.pdf', { type: 'application/pdf' }),
      new File([file], 'x.png', { type: 'image/png' }),
      new File(['%PDF-broken'], 'x.pdf', { type: 'application/pdf' }),
      new File([new Uint8Array(32 * 1024 * 1024)], 'x.pdf', {
        type: 'application/pdf',
      }),
      new File(['pptx'], 'x.pptx'),
      await readPdf(),
    ]) {
      try {
        await ingest(f, () => {})
        invalid.push(null)
      } catch (error) {
        invalid.push(error.message)
      }
    }
    return {
      pages: pages.map((p) => [
        p.width,
        p.height,
        p.blocks.length,
        p.contrast,
        p.image.length,
        p.blocks.every(
          (b) =>
            b.text &&
            b.w > 0 &&
            b.h > 0 &&
            b.y >= 0 &&
            b.x >= 0 &&
            b.y + b.h <= p.height &&
            b.x + b.w <= p.width,
        ),
      ]),
      progress,
      duration,
      invalid,
      rasters,
      rotated: [
        rotated.width,
        rotated.height,
        rotated.blocks.length,
        rotated.contrast,
      ],
      dim: pages[3].blocks.find((b) => b.text.includes('depression'))?.contrast,
    }
  })
  console.log(JSON.stringify(result, null, 2))
  if (process.env.AGENTREACH_DECK_SCREENSHOT)
    await page.screenshot({
      path: process.env.AGENTREACH_DECK_SCREENSHOT,
      fullPage: true,
    })
  assert.equal(result.pages.length, 10)
  assert.ok(result.progress.length >= 10)
  for (const [w, h, count, contrast, len, ok] of result.pages) {
    assert.equal(w / h, 16 / 9)
    assert.ok(count > 1 && contrast > 1 && contrast <= 21 && len > 1000 && ok)
  }
  for (const [w, h, count, contrast] of result.rasters) {
    assert.deepEqual([w, h, count], [300, 150, 0])
    assert.ok(contrast > 20)
  }
  assert.ok(
    result.invalid.every((msg) => typeof msg === 'string' && msg.length > 10),
  )
  assert.match(result.invalid.at(-1), /80 pages/)
  assert.deepEqual(result.rotated, [150, 300, 0, 21])
  assert.ok(result.dim > 1 && result.dim < 3)
} finally {
  await browser.close()
  await server.close()
}
