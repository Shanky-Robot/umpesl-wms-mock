// Page → PDF file, with no library (Shanky 18-12-2026: "make the dashboard exportable to pdf file"; TP-50 header on every page).
// The page is read block by block (dashboard cards, report sections, sheets): its title, SVG charts (drawn to a JPEG with the
// computed colours), bar lists (drawn as PDF bars), tables (as text rows) and remaining text. Output: A4 landscape, Helvetica,
// title, scope, period / data time, generated time in IST and "Page x of y" on every page. Works offline and in every browser.

// Page size is set per export: A4 landscape (dashboards, default) or A4 portrait (report documents, analytics prompt v1.7 §7).
let PW = 842, PH = 595; const M = 32, GAP = 14; let COLW = (PW - 2 * M - GAP) / 2
function setPage(o: 'portrait' | 'landscape') { PW = o === 'portrait' ? 595 : 842; PH = o === 'portrait' ? 842 : 595; COLW = (PW - 2 * M - GAP) / 2 }
type Rgb = [number, number, number]
type Op = { k: 'text'; x: number; y: number; s: number; t: string; b?: boolean; c?: Rgb } | { k: 'rect'; x: number; y: number; w: number; h: number; c: Rgb; stroke?: boolean }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; c: Rgb; w?: number } | { k: 'img'; x: number; y: number; w: number; h: number; id: number }
interface Img { id: number; w: number; h: number; bytes: Uint8Array }
interface Block { full: boolean; h: number; draw: (x: number, y: number, w: number, ops: Op[]) => void }
export interface PdfMeta { title: string; scope?: string; period?: string; by?: string; file: string
  /** v1.7 analytics §7: A4 portrait by default for report documents; landscape for dashboards and wide tables. */
  orientation?: 'portrait' | 'landscape'
  /** "Data to DD-MM-YYYY" printed on every page. */
  dataTo?: string
  /** Masking note on every page, e.g. "Personal data masked for this role". */
  mask?: string
  /** Cover strip on page 1 with the scope logo (CA-15). */
  cover?: boolean }

// ── text helpers (WinAnsi; anything else is replaced) ───────────────────────────────────────────────────────────────────────
const WIN: Record<string, number> = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 }
const SUB: Record<string, string> = { '₹': 'Rs ', '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '▲': '^', '▼': 'v', '⚠': '!', 'Δ': 'D', '✓': 'OK', '✕': 'x', '×': 'x', '−': '-', '\u00a0': ' ', '\u202f': ' ' }
function enc(t: string) { t = t.replace(/₹\s*/g, '₹'); let o = ''; for (const ch of t) { const c = ch.codePointAt(0)!; if (SUB[ch] !== undefined) o += SUB[ch]; else if (WIN[ch]) o += String.fromCharCode(WIN[ch]); else if (c < 256) o += ch; else o += '?' } return o.replace(/[\\()]/g, m => '\\' + m) }
const tw = (t: string, s: number, b?: boolean) => t.length * s * (b ? 0.56 : 0.52)
function fit(t: string, s: number, w: number, b?: boolean) { t = t.replace(/\s+/g, ' ').trim(); if (tw(t, s, b) <= w) return t; let n = Math.max(1, Math.floor(w / (s * (b ? 0.56 : 0.52))) - 1); return t.slice(0, n) + '…' }
function wrap(t: string, s: number, w: number, max = 3) { const words = t.replace(/\s+/g, ' ').trim().split(' '); const out: string[] = []; let line = ''
  for (const wd of words) { const nx = line ? line + ' ' + wd : wd; if (tw(nx, s) > w && line) { out.push(line); line = wd; if (out.length === max) break } else line = nx }
  if (out.length < max && line) out.push(line); return out.map(l => fit(l, s, w)) }

// ── colours from the design tokens (no fixed colours in components) ────────────────────────────────────────────────────────
function rgbOf(css: string, fb: Rgb): Rgb { const m = css.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/); if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255]; const h = css.trim().match(/^#([0-9a-f]{6})$/i); return h ? [parseInt(h[1].slice(0, 2), 16) / 255, parseInt(h[1].slice(2, 4), 16) / 255, parseInt(h[1].slice(4, 6), 16) / 255] : fb }
function token(name: string, fb: Rgb): Rgb { const el = document.createElement('span'); el.style.color = `var(${name})`; document.body.appendChild(el); const c = getComputedStyle(el).color; el.remove(); return rgbOf(c, fb) }

// ── SVG chart → JPEG (computed styles copied onto a clone, so classes and tokens survive) ──────────────────────────────────
const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'visibility', 'display']
async function svgToJpeg(svg: SVGSVGElement): Promise<{ w: number; h: number; bytes: Uint8Array } | null> {
  const r = svg.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return null
  const clone = svg.cloneNode(true) as SVGSVGElement; const src = [svg, ...Array.from(svg.querySelectorAll('*'))]; const dst = [clone, ...Array.from(clone.querySelectorAll('*'))]
  src.forEach((el, i) => { const cs = getComputedStyle(el); (dst[i] as SVGElement).setAttribute('style', PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(';') + ';font-family:Helvetica,Arial,sans-serif') })
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); clone.setAttribute('width', String(r.width)); clone.setAttribute('height', String(r.height))
  if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`)
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone))
  const img = new Image(); await new Promise<void>(res => { img.onload = () => res(); img.onerror = () => res(); img.src = url })
  if (!img.width && !img.naturalWidth) return null
  return toJpeg(img, r.width, r.height)
}
function toJpeg(src: CanvasImageSource, w: number, h: number) {
  try { const k = 2; const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height)
    const b64 = c.toDataURL('image/jpeg', 0.9).split(',')[1]; const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return { w, h, bytes } } catch { return null }
}

// ── reading the page ──────────────────────────────────────────────────────────────────────────────────────────────────────
const visible = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 }
const clean = (t: string | null | undefined) => (t || '').replace(/\s+/g, ' ').trim()
/** Text with a space at element edges, so "42.6<u>ML/d</u>" reads "42.6 ML/d". */
const spaced = (n: Node | null | undefined): string => !n ? '' : n.nodeType === 3 ? n.textContent || '' : Array.from(n.childNodes).map(spaced).join(' ')
type Part = { img?: { id: number; ratio: number }; cap?: string; h?: number; draw?: (x: number, y: number, w: number, ops: Op[]) => void; kpi?: { l: string; v: string; s: string }; leg?: { n: string; c: Rgb; d: boolean }[] }
const MAX_IMG_H = 230
const partH = (p: Part, w: number) => p.img ? (p.cap || p.leg ? 12 : 0) + Math.min(w * p.img.ratio, MAX_IMG_H) : p.h || 0
type Pal = { ink: Rgb; mute: Rgb; line: Rgb; bar: Rgb; over: Rgb; head: Rgb }
/** A long table in a [data-pdf-split] block: every row, split over pages, header repeated on each part (v1.7 §7). */
function splitTable(el: HTMLElement, C: Pal, room: number): Block[] {
  const tb = el.querySelector('table'); if (!tb) return []
  const title = clean(el.getAttribute('data-pdf-title') || el.querySelector('.an-pt, h2, h3, b')?.textContent)
  const head = Array.from(tb.querySelectorAll('thead th')).map(th => clean(th.textContent)); const rows = Array.from(tb.querySelectorAll('tbody tr, tfoot tr')).map(tr => Array.from(tr.children).map(td => clean((td as HTMLElement).innerText)))
  const n = Math.max(head.length, ...rows.map(r => r.length), 1); const per = Math.max(5, Math.floor((room - 40) / 12)); const out: Block[] = []
  for (let i = 0; i < Math.max(rows.length, 1); i += per) { const part = rows.slice(i, i + per); const cont = i > 0; const h = 20 + 13 + part.length * 12 + 8
    out.push({ full: true, h, draw: (x, y, w, ops) => { ops.push({ k: 'rect', x, y, w, h, c: C.line, stroke: true })
      ops.push({ k: 'text', x: x + 8, y: y + 15, s: 9.5, b: true, t: fit(title + (cont ? ' (continued)' : '') + (rows.length > per ? `  ·  rows ${i + 1}–${i + part.length} of ${rows.length}` : ''), 9.5, w - 16, true), c: C.ink })
      const cw = (w - 16) / n; let yy = y + 20; ops.push({ k: 'rect', x: x + 8, y: yy, w: w - 16, h: 12, c: C.head }); head.forEach((t, j) => ops.push({ k: 'text', x: x + 8 + j * cw + 3, y: yy + 9, s: 7.5, b: true, t: fit(t, 7.5, cw - 5, true), c: C.ink })); yy += 13
      for (const r of part) { r.forEach((t, j) => ops.push({ k: 'text', x: x + 8 + j * cw + 3, y: yy + 8.5, s: 7.5, t: fit(t, 7.5, cw - 5), c: C.ink })); ops.push({ k: 'line', x1: x + 8, y1: yy + 11.5, x2: x + w - 8, y2: yy + 11.5, c: C.line, w: 0.4 }); yy += 12 } } }) }
  return out
}
async function readBlock(el: HTMLElement, imgs: Img[], C: Pal): Promise<Block | null> {
  const titleEl = [':scope > .dc-h b', ':scope > header b', ':scope > h2', ':scope > h3', ':scope > .an-h b', ':scope > figcaption span', ':scope > figcaption'].map(q => el.querySelector(q)).find(Boolean) as HTMLElement | null
  const title = clean(el.getAttribute('data-pdf-title') || titleEl?.textContent || el.getAttribute('aria-label'))
  const parts: Part[] = []; const done: Element[] = []
  const ITEM = 'svg, canvas, .bl, table, .kt, .kpi, .sh-k, .an-kpi'
  const items = [...(el.matches(ITEM) ? [el] : []), ...Array.from(el.querySelectorAll(ITEM))].filter(x => visible(x) && !x.closest('.dc-tools, .no-pdf, button.handle'))
  const capOf = (it: Element) => { const c = clean(it.closest('figure')?.querySelector('figcaption span')?.textContent || it.closest('figure')?.querySelector('figcaption')?.textContent); return c && c !== title ? c : undefined }
  const legOf = (it: Element) => { const sp = Array.from(it.closest('figure')?.querySelectorAll('.ch-lg > span') || []); if (sp.length < 2) return undefined
    return sp.map(e => { const i = e.querySelector('i'); const n = /\bc([1-5])\b/.exec(i?.className || '')?.[1] || '1'; return { n: clean(e.textContent), c: token('--ch-' + n, C.bar), d: !!i?.classList.contains('d') } }) }
  for (const it of items) {
    if (done.some(d => d.contains(it))) continue
    if (it instanceof SVGSVGElement) {
      if (it.getBoundingClientRect().width < 60 || it.closest('.bl, .kt, .kpi')) continue
      const j = await svgToJpeg(it); if (!j) continue; done.push(it); const id = imgs.length + 1; imgs.push({ id, ...j }); parts.push({ img: { id, ratio: j.h / j.w }, cap: capOf(it), leg: legOf(it) })
    } else if (it instanceof HTMLCanvasElement) {
      const r = it.getBoundingClientRect(); if (r.width < 60) continue; const j = toJpeg(it, r.width, r.height); if (!j) continue; done.push(it); const id = imgs.length + 1; imgs.push({ id, ...j }); parts.push({ img: { id, ratio: j.h / j.w }, cap: capOf(it) })
    } else if (it.classList.contains('bl')) {
      done.push(it); const cap = capOf(it)
      const rows = Array.from(it.querySelectorAll('.bl-r')).slice(0, 14).map(r => ({ l: clean(r.querySelector('.bl-l')?.textContent), v: clean(r.querySelector('.bl-v')?.textContent), p: parseFloat((r.querySelector('.bl-b') as HTMLElement | null)?.style.width || '0') || 0, over: !!r.querySelector('.bl-b.over') }))
      parts.push({ h: rows.length * 13 + (cap ? 12 : 0), draw: (x, y, w, ops) => { let yy = y; if (cap) { ops.push({ k: 'text', x, y: yy + 9, s: 8, t: fit(cap, 8, w), c: C.mute }); yy += 12 }
        const lw = w * 0.32, vw = w * 0.2, bw = w - lw - vw - 8
        for (const r of rows) { ops.push({ k: 'text', x, y: yy + 9, s: 8, t: fit(r.l, 8, lw - 4), c: C.ink }); ops.push({ k: 'rect', x: x + lw, y: yy + 2, w: bw, h: 8, c: C.line }); ops.push({ k: 'rect', x: x + lw, y: yy + 2, w: Math.max(0, Math.min(1, r.p / 100)) * bw, h: 8, c: r.over ? C.over : C.bar }); ops.push({ k: 'text', x: x + lw + bw + 6, y: yy + 9, s: 8, t: fit(r.v, 8, vw), c: C.ink }); yy += 13 } } })
    } else if (it.tagName === 'TABLE') {
      done.push(it); const head = Array.from(it.querySelectorAll('thead th')).map(th => clean(th.textContent)); const all = Array.from(it.querySelectorAll('tbody tr')).filter(visible)
      const body = all.slice(0, 15).map(tr => Array.from(tr.children).map(td => clean((td as HTMLElement).innerText)))
      const n = Math.max(head.length, ...body.map(r => r.length)); if (!n) continue
      const keep = Array.from({ length: n }, (_, i) => i).filter(i => head[i] || body.some(r => r[i]))
      parts.push({ h: (head.length ? 13 : 0) + body.length * 12 + (all.length > body.length ? 11 : 0), draw: (x, y, w, ops) => { const cw = w / keep.length; let yy = y
        if (head.length) { ops.push({ k: 'rect', x, y: yy, w, h: 12, c: C.head }); keep.forEach((i, j) => ops.push({ k: 'text', x: x + j * cw + 3, y: yy + 9, s: 7.5, b: true, t: fit(head[i] || '', 7.5, cw - 5, true), c: C.ink })); yy += 13 }
        for (const r of body) { keep.forEach((i, j) => ops.push({ k: 'text', x: x + j * cw + 3, y: yy + 8.5, s: 7.5, t: fit(r[i] || '', 7.5, cw - 5), c: C.ink })); ops.push({ k: 'line', x1: x, y1: yy + 11.5, x2: x + w, y2: yy + 11.5, c: C.line, w: 0.4 }); yy += 12 }
        if (all.length > body.length) ops.push({ k: 'text', x, y: yy + 8, s: 7, t: `First ${body.length} of ${all.length} rows. Export the table for every row.`, c: C.mute }) } })
    } else {
      done.push(it); const q = (sel: string) => clean((it.querySelector(sel) as HTMLElement | null)?.innerText)
      const l = q('.kt-l, :scope > small:first-child, .an-kpi-l') || clean((it as HTMLElement).innerText).split(' ').slice(0, 3).join(' ')
      const v = clean(spaced(it.querySelector('.kt-v, .kt-na-t, :scope > b, :scope > .v, .an-kpi-v'))); const sub = q('.kt-s, :scope > .kps, :scope > small:last-child, .an-kpi-s')
      parts.push({ kpi: { l, v: v || '—', s: sub && sub !== l ? sub : '' } })
    }
  }
  const kpis = parts.filter(p => p.kpi).map(p => p.kpi!); const rest = parts.filter(p => !p.kpi)
  if (kpis.length) { const per = 4; rest.unshift({ h: Math.ceil(kpis.length / per) * 40, draw: (x, y, w, ops) => { const cw = (w - (per - 1) * 6) / per
    kpis.forEach((k, i) => { const cx = x + (i % per) * (cw + 6), cy = y + Math.floor(i / per) * 40; ops.push({ k: 'rect', x: cx, y: cy, w: cw, h: 35, c: C.line, stroke: true })
      ops.push({ k: 'text', x: cx + 5, y: cy + 10, s: 7, t: fit(k.l, 7, cw - 10), c: C.mute }); ops.push({ k: 'text', x: cx + 5, y: cy + 23, s: 11, b: true, t: fit(k.v, 11, cw - 10, true), c: C.ink })
      if (k.s) ops.push({ k: 'text', x: cx + 5, y: cy + 32, s: 6.5, t: fit(k.s, 6.5, cw - 10), c: C.mute }) }) } }) }
  if (!rest.length) { const t = clean(el.innerText).replace(title, '').trim(); if (!t) return null
    rest.push({ h: Math.min(6, wrap(t, 8, COLW - 16, 6).length) * 11, draw: (x, y, w, ops) => wrap(t, 8, w, 6).forEach((l, i) => ops.push({ k: 'text', x, y: y + 9 + i * 11, s: 8, t: l, c: C.ink })) }) }
  const full = el.getAttribute('data-size') === 'F' || el.hasAttribute('data-pdf-full') || el.getBoundingClientRect().width > (el.parentElement?.getBoundingClientRect().width || 1) * 0.7
  const inner = (full ? PW - 2 * M : COLW) - 16
  const h = (title ? 20 : 6) + rest.reduce((a, p) => a + partH(p, inner) + 6, 0) + 4
  return { full, h, draw: (x, y, w, ops) => {
    ops.push({ k: 'rect', x, y, w, h, c: C.line, stroke: true }); let yy = y + 6
    if (title) { ops.push({ k: 'text', x: x + 8, y: yy + 9, s: 9.5, b: true, t: fit(title, 9.5, w - 16, true), c: C.ink }); yy += 14 }
    for (const p of rest) {
      if (p.img) { let yi = yy; if (p.cap || p.leg) { const ct = p.cap ? fit(p.cap, 8, (w - 16) * (p.leg ? 0.55 : 1)) : ''; if (ct) ops.push({ k: 'text', x: x + 8, y: yi + 9, s: 8, t: ct, c: C.mute })
          let lx = x + 8 + (ct ? tw(ct, 8) + 12 : 0); for (const l of p.leg || []) { const lt = fit(l.n, 7.5, 90); if (lx + 14 + tw(lt, 7.5) > x + w - 8) break; if (l.d) { ops.push({ k: 'rect', x: lx, y: yi + 5, w: 4, h: 2.2, c: l.c }); ops.push({ k: 'rect', x: lx + 6, y: yi + 5, w: 4, h: 2.2, c: l.c }) } else ops.push({ k: 'rect', x: lx, y: yi + 5, w: 10, h: 2.2, c: l.c })
            ops.push({ k: 'text', x: lx + 13, y: yi + 8.5, s: 7.5, t: lt, c: C.ink }); lx += 13 + tw(lt, 7.5) + 10 } yi += 12 }
        let iw = w - 16, ih = iw * p.img.ratio; if (ih > MAX_IMG_H) { ih = MAX_IMG_H; iw = ih / p.img.ratio } ops.push({ k: 'img', x: x + 8, y: yi, w: iw, h: ih, id: p.img.id }) }
      else p.draw!(x + 8, yy, w - 16, ops)
      yy += partH(p, w - 16) + 6 } } }
}

// ── layout and writing ────────────────────────────────────────────────────────────────────────────────────────────────────
export async function pagePdf(root: HTMLElement, blockSel: string, meta: PdfMeta): Promise<Blob> {
  setPage(meta.orientation || 'landscape')
  const wasDark = document.documentElement.classList.contains('dark'); if (wasDark) { document.documentElement.classList.remove('dark'); await new Promise(r => setTimeout(r, 60)) }
  try {
    const C = { ink: token('--fg-base', [0.1, 0.1, 0.12]), mute: token('--fg-subtle', [0.4, 0.4, 0.45]), line: token('--border-base', [0.88, 0.88, 0.9]), bar: token('--ch-1', [0.13, 0.5, 0.85]), over: token('--ch-5', [0.69, 0.19, 0.31]), head: token('--bg-subtle', [0.96, 0.96, 0.97]) }
    const imgs: Img[] = []; const els = Array.from(root.querySelectorAll<HTMLElement>(blockSel)).filter(e => visible(e) && !e.parentElement?.closest(blockSel))
    const top = M + 46, bottom = PH - M - 16; const coverH = meta.cover ? 44 : 0; const logo = meta.cover ? await scopeLogo(imgs) : null
    const blocks = (await Promise.all(els.map(e => e.hasAttribute('data-pdf-split') ? Promise.resolve(splitTable(e, C, bottom - top)) : readBlock(e, imgs, C)))).flat().filter((b): b is Block => !!b)
    const pages: Op[][] = []; let ops: Op[] = []; let col = [top, top]
    const newPage = () => { ops = []; pages.push(ops); col = pages.length === 1 ? [top + coverH, top + coverH] : [top, top] }; newPage()
    for (const b of blocks) {
      const h = Math.min(b.h, bottom - top)
      if (b.full) { let y = Math.max(col[0], col[1]); if (y + h > bottom && y > top) { newPage(); y = top } b.draw(M, y, PW - 2 * M, ops); col = [y + h + GAP, y + h + GAP] }
      else { let c = col[0] <= col[1] ? 0 : 1; if (col[c] + h > bottom) { const o = 1 - c; if (col[o] + h <= bottom) c = o; else { newPage(); c = 0 } } b.draw(M + c * (COLW + GAP), col[c], COLW, ops); col[c] += h + GAP }
    }
    const gen = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\//g, '-').replace(',', '')
    const foot = ['UMPESL WMS · Demo build', meta.dataTo ? `Data to ${meta.dataTo}` : '', meta.mask || '', 'figures marked * include estimates'].filter(Boolean).join(' · ')
    if (meta.cover) pages[0].unshift({ k: 'rect', x: M, y: top - 4, w: PW - 2 * M, h: coverH - 8, c: C.head },
      ...(logo ? [{ k: 'img', x: M + 8, y: top + 2, w: logo.w, h: logo.h, id: logo.id } as Op] : [{ k: 'rect', x: M + 8, y: top + 2, w: 24, h: 24, c: C.bar } as Op]),
      { k: 'text', x: M + 8 + (logo ? logo.w : 24) + 10, y: top + 13, s: 11, b: true, t: fit(meta.title, 11, PW - 2 * M - 120, true), c: C.ink },
      { k: 'text', x: M + 8 + (logo ? logo.w : 24) + 10, y: top + 25, s: 8, t: fit([meta.scope, meta.period, meta.dataTo ? `data to ${meta.dataTo}` : ''].filter(Boolean).join(' · '), 8, PW - 2 * M - 120), c: C.mute })
    pages.forEach((p, i) => { p.unshift({ k: 'text', x: M, y: M + 12, s: 14, b: true, t: fit(meta.title, 14, PW - 2 * M, true), c: C.ink },
      { k: 'text', x: M, y: M + 27, s: 8, t: fit([meta.scope, meta.period, `Generated ${gen} IST`, meta.by].filter(Boolean).join(' · '), 8, PW - 2 * M), c: C.mute },
      { k: 'line', x1: M, y1: M + 34, x2: PW - M, y2: M + 34, c: C.line, w: 0.8 },
      { k: 'text', x: M, y: PH - M + 4, s: 7, t: fit(foot, 7, PW - 2 * M - 70), c: C.mute }, { k: 'text', x: PW - M - 60, y: PH - M + 4, s: 7, t: `Page ${i + 1} of ${pages.length}`, c: C.mute }) })
    return write(pages, imgs)
  } finally { if (wasDark) document.documentElement.classList.add('dark') }
}

/** The scope logo shown in the shell (CA-15), drawn into the cover strip; null when there is none or it cannot be read. */
async function scopeLogo(imgs: Img[]): Promise<{ id: number; w: number; h: number } | null> {
  const el = document.querySelector<HTMLElement>('.sb-logo img, .sb-logo svg, [data-scope-logo] img'); if (!el) return null
  const h = 26; let j: { w: number; h: number; bytes: Uint8Array } | null = null
  if (el instanceof SVGSVGElement) j = await svgToJpeg(el)
  else { const im = el as HTMLImageElement; if (!im.complete || !im.naturalWidth) return null; j = toJpeg(im, h * im.naturalWidth / im.naturalHeight, h) }
  if (!j) return null; const id = imgs.length + 1; imgs.push({ id, ...j }); return { id, w: Math.min(80, h * j.w / j.h), h }
}
function write(pages: Op[][], imgs: Img[]): Blob {
  const chunks: (string | Uint8Array)[] = []; let len = 0; const offs: number[] = []
  const put = (x: string | Uint8Array) => { chunks.push(x); len += typeof x === 'string' ? x.length : x.length }
  const obj = (n: number, body: string | (string | Uint8Array)[]) => { offs[n] = len; put(`${n} 0 obj\n`); (Array.isArray(body) ? body : [body]).forEach(put); put('\nendobj\n') }
  const f = (v: number) => (Math.round(v * 100) / 100).toString(); const col = (c: Rgb) => c.map(f).join(' ')
  put('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n')
  // 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, 5.. images, then page/content pairs
  const imgBase = 5; const pageBase = imgBase + imgs.length
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageBase + i * 2} 0 R`).join(' ')}] >>`)
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  imgs.forEach((im, i) => obj(imgBase + i, [`<< /Type /XObject /Subtype /Image /Width ${Math.round(im.w * 2)} /Height ${Math.round(im.h * 2)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`, im.bytes, '\nendstream']))
  const xo = imgs.map((im, i) => `/Im${im.id} ${imgBase + i} 0 R`).join(' ')
  pages.forEach((ops, i) => {
    const Y = (y: number) => f(PH - y); let s = ''
    for (const o of ops) {
      if (o.k === 'text') s += `BT /${o.b ? 'F2' : 'F1'} ${f(o.s)} Tf ${col(o.c || [0, 0, 0])} rg ${f(o.x)} ${Y(o.y)} Td (${enc(o.t)}) Tj ET\n`
      else if (o.k === 'rect') s += o.stroke ? `${col(o.c)} RG 0.6 w ${f(o.x)} ${Y(o.y + o.h)} ${f(o.w)} ${f(o.h)} re S\n` : `${col(o.c)} rg ${f(o.x)} ${Y(o.y + o.h)} ${f(o.w)} ${f(o.h)} re f\n`
      else if (o.k === 'line') s += `${col(o.c)} RG ${f(o.w || 0.5)} w ${f(o.x1)} ${Y(o.y1)} m ${f(o.x2)} ${Y(o.y2)} l S\n`
      else s += `q ${f(o.w)} 0 0 ${f(o.h)} ${f(o.x)} ${Y(o.y + o.h)} cm /Im${o.id} Do Q\n`
    }
    obj(pageBase + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xo} >> >> /Contents ${pageBase + i * 2 + 1} 0 R >>`)
    obj(pageBase + i * 2 + 1, `<< /Length ${s.length} >>\nstream\n${s}endstream`)
  })
  const n = pageBase + pages.length * 2; const xref = len
  put(`xref\n0 ${n}\n0000000000 65535 f \n` + Array.from({ length: n - 1 }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(len); let p = 0
  for (const c of chunks) { if (typeof c === 'string') { for (let i = 0; i < c.length; i++) out[p++] = c.charCodeAt(i) & 255 } else { out.set(c, p); p += c.length } }
  return new Blob([out], { type: 'application/pdf' })
}

export function saveBlob(name: string, blob: Blob) {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000); return true } catch { return false }
}
