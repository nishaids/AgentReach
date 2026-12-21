import { PDFDocument, StandardFonts, rgb, type PDFPage } from 'pdf-lib'

function ink(hex: string) {
  const n = parseInt(hex, 16)
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}
const dark = ink('0C292C'),
  mint = ink('57E6C2'),
  white = ink('F3F6F0'),
  teal = ink('006654'),
  coral = ink('ED7750')
const W = 960,
  H = 540

/** A deterministic example. All data are an invented exercise in water accounting. */
export async function sample(): Promise<File> {
  const pdf = await PDFDocument.create({ updateMetadata: false })
  pdf.setTitle('Where rain goes')
  pdf.setAuthor('AgentReach sample project')
  const [regular, bold, mono] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaBold),
    pdf.embedFont(StandardFonts.CourierBold),
  ])
  let page: PDFPage
  function rect(
    x: number,
    y: number,
    width: number,
    height: number,
    color = dark,
  ) {
    page.drawRectangle({ x, y: H - y - height, width, height, color })
  }
  function line(
    x: number,
    y: number,
    x2: number,
    y2: number,
    color = dark,
    thickness = 1,
  ) {
    page.drawLine({
      start: { x, y: H - y },
      end: { x: x2, y: H - y2 },
      color,
      thickness,
    })
  }
  function dot(x: number, y: number, size: number, color = mint) {
    page.drawCircle({ x, y: H - y, size, color })
  }
  function label(
    text: string,
    x: number,
    y: number,
    size: number,
    color = dark,
    font = regular,
  ) {
    page.drawText(text, { x, y: H - y, size, font, color })
  }
  function begin(title: string, section: string, night = false) {
    page = pdf.addPage([W, H])
    const fg = night ? white : dark
    rect(0, 0, W, H, night ? dark : white)
    label('FIELD NOTES   /   ' + section, 46, 44, 15, night ? mint : teal, mono)
    label(
      String(pdf.getPageCount()).padStart(2, '0') + '  /  10',
      830,
      44,
      15,
      fg,
      mono,
    )
    line(46, 63, 914, 63, fg)
    label(title, 46, 132, 44, fg, bold)
  }
  function waves() {
    // Parametric water contours. Keep clear of the left text column.
    for (let i = 0; i < 30; i++) {
      const curve = (x: number) =>
        230 + i * 13 + Math.sin(x / 87 + i / 11) * 32 + Math.sin(x / 52) * 8
      for (let x = 490; x < W; x += 10)
        line(x, curve(x), x + 10, curve(x + 10), mint, 1.7)
    }
    dot(740, 145, 63, coral)
    for (let x = 550; x < 950; x += 38)
      for (let y = 40; y < 198; y += 35) {
        if (Math.hypot(x - 740, y - 145) > 94)
          line(x, y, x - 6, y + 13, white, 2)
      }
  }
  page = pdf.addPage([W, H])
  rect(0, 0, W, H, dark)
  waves()
  label('01   /   URBAN HYDROLOGY', 46, 60, 17, mint, mono)
  label('Where', 46, 212, 92, white, bold)
  label('rain goes', 46, 304, 92, white, bold)
  label('A catchment in one storm', 49, 362, 28, mint)
  label('Sample deck  /  synthetic examples', 49, 497, 17, white)

  begin('Follow a single storm', 'METHOD')
  const rows = [
    'Start with a patch of ground and draw the line that separates it from the next drainage area.',
    'Trace the flow toward a single outlet. Walk the boundary again to find curbs, crossings and',
    'buried drains that might send water outside it. Mark the inlet and outlet of every channel.',
    '',
    'Place a gauge away from overhanging branches and walls. Record the start and end of the',
    'storm. Check that the container is level and no splash enters from nearby paths. Use the',
    'same clock at the outlet so that each reading can be paired with a rainfall interval.',
    '',
    'After the storm, inspect low points where water remains. Photograph each mark with a ruler',
    'in the frame. Revisit the site at a fixed interval and note how far the water has receded.',
    'Keep a separate log for any irrigation or inflow that crossed the boundary during the event.',
    '',
    'Write down what remains unknown. A missing record at the outlet cannot be counted as zero.',
  ]
  rows.forEach((t, i) => label(t, 46, 183 + i * 24, 16))
  rect(797, 165, 117, 320, teal)
  for (let i = 1; i < 31; i++)
    line(797, 165 + i * 10, i % 5 ? 818 : 843, 165 + i * 10, mint, 2)

  const rain = [4, 10, 18, 12, 8, 4]
  function chart(big: boolean) {
    begin('Rainfall in six intervals', big ? 'REVISED CHART' : 'ORIGINAL CHART')
    label('Synthetic example   /   depth per 10 min', 46, 177, 20, teal)
    line(52, 435, 902, 435)
    rain.forEach((v, i) => {
      const x = 62 + i * 142,
        y = 435 - v * 10
      rect(x, y, 112, v * 10, i === 2 ? coral : teal)
      const size = big ? 24 : 9
      label(v + ' mm', x + 6, y - 14, size, dark, bold)
      label(
        '12:' + String(i * 10).padStart(2, '0'),
        x + 6,
        476,
        size,
        dark,
        mono,
      )
    })
  }
  chart(false)
  begin('A shallow pool at dusk', 'OBSERVATION', true)
  const dim = ink('365A58')
  ;[
    'A small depression fills first.',
    'The water reaches the curb.',
    'The outlet stays dry.',
  ].forEach((t, i) => label(t, 46, 240 + 64 * i, 36, dim))
  for (let i = 1; i <= 6; i++)
    page.drawEllipse({
      x: 739,
      y: 220,
      xScale: i * 27,
      yScale: i * 13,
      borderColor: dim,
      borderWidth: 2,
    })
  label('Example field note with deliberately low contrast', 46, 487, 17, mint)

  begin('Convert rainfall to volume', 'CALCULATION')
  label('V = P × A', 45, 263, 82, teal, bold)
  label('V', 46, 326, 21, dark, bold)
  label('Rain volume', 81, 326, 21)
  label('P', 46, 368, 21, dark, bold)
  label('Uniform rain depth', 81, 368, 21)
  label('A', 46, 410, 21, dark, bold)
  label('Horizontal area', 81, 410, 21)
  rect(525, 181, 389, 281, dark)
  label('WORKED EXAMPLE', 555, 228, 17, mint, mono)
  label('0.056 m × 100 m²', 555, 296, 34, white)
  label('= 5.6 m³', 555, 378, 52, mint, bold)
  label('Total rainfall before losses', 555, 430, 20, white)

  begin('Synthetic field log', 'INTERVAL DATA')
  const fields = [
    'Start',
    'End',
    'Depth (mm)',
    'Total (mm)',
    'Volume (L)',
    'Total (L)',
    'Gauge',
    'Area (m²)',
  ]
  rect(46, 176, 868, 33, dark)
  fields.forEach((t, i) => label(t, 54 + 108 * i, 198, 13, white, bold))
  let total = 0
  rain.forEach((v, i) => {
    total += v
    const y = 235 + 39 * i
    const time = (idx: number) =>
      idx === 6 ? '13:00' : '12:' + String(idx * 10).padStart(2, '0')
    ;[time(i), time(i + 1), v, total, v * 100, total * 100, 'A', 100].forEach(
      (t, j) => label(String(t), 54 + 108 * j, y, 12, dark, mono),
    )
    line(46, y + 12, 914, y + 12, ink('99B2AA'))
  })
  label(
    'Assume a uniform depth over a 100 m² horizontal catchment.',
    46,
    493,
    19,
    teal,
  )

  begin('Three ways to track water', 'FIELD KIT')
  ;[
    ['Gauge', 'Measure depth at', 'a fixed point over', 'each interval.'],
    ['Staff', 'Read the water', 'level against a', 'vertical scale.'],
    ['Clock', 'Time each reading', 'from a common', 'starting point.'],
  ].forEach(([title, ...lines], i) => {
    const x = 46 + i * 297
    line(x, 190, x + 263, 190, teal, 3)
    label('0' + (i + 1), x, 238, 20, teal, mono)
    label(title, x, 295, 39, dark, bold)
    lines.forEach((t, j) => label(t, x, 353 + j * 34, 25))
  })

  begin('Routes through the catchment', 'FLOW DIAGRAM', true)
  function node(text: string, x: number, y: number) {
    dot(x, y, 6, coral)
    label(text, x + 15, y + 7, 20, white)
  }
  ;['Surface flow', 'Storage', 'Infiltration'].forEach((t, i) => {
    const y = 220 + i * 106
    line(164, 326, 340, y, mint, 0.45)
    node(t, 340, y)
    line(486, y, 730, y, mint, 0.45)
    node(['Outlet', 'Puddle', 'Soil'][i], 730, y)
  })
  node('Rain', 46, 326)
  chart(true)
  page = pdf.addPage([W, H])
  rect(0, 0, W, H, dark)
  waves()
  label('10   /   SUMMARY', 46, 60, 17, mint, mono)
  label('One storm.', 46, 186, 66, white, bold)
  label('Six intervals.', 46, 262, 66, white, bold)
  label('56 mm over 100 m²', 46, 363, 33, white)
  label('5.6 m³ of rain', 46, 424, 49, mint, bold)
  label('Synthetic example  /  runoff unknown', 46, 496, 17, white)

  const bytes = await pdf.save()
  return new File([new Uint8Array(bytes)], 'Where rain goes.pdf', {
    type: 'application/pdf',
  })
}
