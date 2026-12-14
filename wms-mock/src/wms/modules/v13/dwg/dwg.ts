// DWG → SCADA P&ID import (UMPESL WMS M2 design note 07-12-2026 and its mockup). Reads a real AutoCAD drawing in the
// browser with LibreDWG (WebAssembly, GPL-3.0), finds the sheets from their title-block frames, detects tags and
// structures from the text, maps each prefix to a WMS instrument type, matches the tags with the ULB's tag register,
// and builds a draft site P&ID: images at the drawn positions, pipes from the pipe layers, the drawing as an underlay.
// Proposed for Phase 1 Expansion (not in PRD v2.4.1 / SRS v1.3); read-only, no control (SEC-01). DECISIONS D-59.

export type Pt = [number, number]
/** Slim entity: type, layer, points (p, q, centre c, vertices v), text and block insert data. */
export interface Ent { t: string; l: string; text?: string; p?: Pt; q?: Pt; c?: Pt; r?: number; a0?: number; a1?: number; v?: Pt[]; cl?: number; name?: string; th?: number; s?: Pt; rot?: number }
export interface DwgDb { file: string; size: number; sha256: string; version: string; ents: Ent[]; blocks: Record<string, { base: Pt; ents: Ent[] }>; layers: string[]; parseMs: number; pdfLike: boolean; sample?: boolean }
export interface Sheet { i: number; box: [number, number, number, number]; title: string; dwgno: string; rev: string; nTags: number; flags: string[] }
export type Kind = 'signal' | 'passive' | 'structure' | 'panel'
export interface Item { id: string; tag: string; pre: string; code: string; type: string; sig: string; unit: string; range: [number, number] | null; p: Pt; src: string; dup: number; conf: 'High' | 'Medium'; kind: Kind; include: boolean }
export type MatchState = 'Matched' | 'Only in drawing' | 'Only in tag list' | 'Duplicate in list' | 'Panel'
export interface RegRow { tag: string; desc: string; site: string; plc: string; unit: string; range: string; sheet: string }
export interface Match { tag: string; code: string; type: string; state: MatchState; reg?: RegRow; item?: Item; action: string }
export type Medium = 'raw' | 'clear' | 'air' | 'chem' | 'sludge'

// ---------------------------------------------------------------- dictionary: tag prefix → WMS instrument type (image code)
export const TYPES: Record<string, [string, string, string, string, [number, number] | null]> = {
  PIT: ['PIT', 'Pressure transmitter', 'AI', 'bar', [0, 10]], FIT: ['FIT', 'Electromagnetic flow meter', 'AI', 'm³/h', [0, 600]],
  RLT: ['RLT', 'Radar level transmitter', 'AI', 'm', [0, 10]], LIT: ['RLT', 'Level transmitter', 'AI', 'm', [0, 10]], LT: ['RLT', 'Level transmitter', 'AI', 'm', [0, 10]],
  HLT: ['HLT', 'Hydrostatic level transmitter', 'AI', 'm', [0, 20]], RCA: ['RCA', 'Residual chlorine analyser', 'AI', 'mg/L', [0, 2]], PHA: ['PHA', 'pH analyser', 'AI', 'pH', [0, 14]],
  NTU: ['NTU', 'Turbidity analyser', 'AI', 'NTU', [0, 10]], TDS: ['TDS', 'TDS analyser', 'AI', 'mg/L', [0, 2000]], TIT: ['PIT', 'Temperature transmitter', 'AI', '°C', [0, 100]],
  EOV: ['EOV', 'Electrically operated valve', 'DI', '', null], MV: ['EOV', 'Motorised valve', 'DI', '', null], FCV: ['FCV', 'Flow control valve', 'AI', '%', [0, 100]],
  TCV: ['TCV', 'Throttle control valve', '—', '', null], SV: ['TCV', 'Sluice valve', '—', '', null], BV: ['TCV', 'Butterfly valve', '—', '', null], NRV: ['NRV', 'Non-return valve', '—', '', null],
  ARV: ['ARV', 'Air release valve', '—', '', null], ACV: ['FCV', 'Altitude control valve', '—', '', null], DJ: ['PIPE', 'Dismantling joint', '—', '', null],
  CDS: ['CDS', 'Chlorine dosing system', 'AI', 'L/h', [0, 10]], VTP: ['VTP', 'Vertical turbine pump', 'DI', '', null], PUMP: ['SBP', 'Submersible pump', 'DI', '', null],
  PS: ['PS', 'Pressure switch', 'DI', '', null], LS: ['PS', 'Level switch', 'DI', '', null], AB: ['ABL', 'Air blower', 'DI', '', null], MFM: ['MFM', 'Energy meter', 'AI', 'kW', [0, 100]],
}
const PRE = 'E\\s?FIT|PIT|FIT|RLT|LIT|HLT|RCA|PHA|NTU|TDS|TIT|EOV|FCV|TCV|NRV|ARV|ACV|CDS|VTP|PUMP|SV|BV|DJ|MV|PS|LS|AB|MFM'
const TAGRE = new RegExp(`\\b(${PRE})\\s*[-–]?\\s*(\\d{3,4}[A-Z]?)\\b`, 'gi')
const REV = /^(\d{3,4}[A-Z]?)\s+(PIT|FIT|RLT|HLT|RCA|PHA|NTU|EOV|FCV|TCV|NRV|ARV|CDS|SV|BV|DJ)$/i
const STRUCT: [RegExp, string][] = [[/^(OHT|EXISTING OHT)$/i, 'OHT'], [/^CWR\b/i, 'CWR'], [/^((EX\.?|NEW)\s*T\/?W[- ]?\d+|TUBEWELL.*)$/i, 'TW'], [/^BPS$/i, 'CFP'], [/^PLC\s*\/\s*RTU$/i, 'PLC']]
const STRUCT_NAME: Record<string, string> = { OHT: 'Overhead tank', CWR: 'Clear water reservoir', TW: 'Tubewell', CFP: 'Booster pumping station', PLC: 'PLC / RTU panel' }
export const PIPE_LAYERS: Record<string, Medium> = { 'INLET PIPE': 'raw', 'OUTLET PIPE': 'clear', 'DMA LINE': 'clear', '03 COMMON HADDER': 'clear', '03 SUB DMA 1': 'clear', '03 SUB DAM 2': 'clear', '03 SUB DMA 3': 'clear', '03 SUB DMA HDPE': 'clear', 'SUB DMA': 'clear', 'PDF4_PIPE': 'clear', 'PDF5_PIPE': 'clear', 'PDF4_AIR LINE': 'air', 'PDF5_AIR LINE': 'air', 'PDF4_PROC. LINES': 'raw', 'PDF5_PROC. LINES': 'raw' }
/** Pipe media colours (outline, core), as in the M2 builder prototype. */
export const MEDIA: Record<Medium, { label: string; c: [string, string] }> = { clear: { label: 'Clear water', c: ['#0C4A6E', '#38BDF8'] }, raw: { label: 'Raw water', c: ['#1E3A8A', '#60A5FA'] }, air: { label: 'Air', c: ['#854D0E', '#FACC15'] }, chem: { label: 'Chemical', c: ['#3F6212', '#A3E635'] }, sludge: { label: 'Sludge', c: ['#57534E', '#A8A29E'] } }

export const clean = (t: string | undefined) => String(t || '').replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\]*;|\\[A-Za-z]|[{}]/g, ' ').replace(/%%[A-Za-z]/g, '').replace(/\s+/g, ' ').trim()
/** Privacy: e-mail addresses, phone numbers and the drafter / checker initials of the title block never leave the parser. */
export const scrub = (t: string) => t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail removed]').replace(/(?<!\d)(\+91[\s-]?)?[6-9]\d{9}(?!\d)/g, '[phone removed]')
const INITIALS = /^(DRN|DESN|CHD|APPD|DRAWN|CHECKED|APPROVED)\.?$/i
const tagsOf = (s: string): [string, string][] => { const out: [string, string][] = []; TAGRE.lastIndex = 0; for (const m of s.matchAll(TAGRE)) out.push([m[1], m[2]]); const r = s.match(REV); if (r) out.push([r[2], r[1]]); return out }
export const norm = (p: string, n: string) => { p = p.toUpperCase().replace(/\s/g, ''); return (p === 'EFIT' ? 'FIT' : p) + ' ' + n.toUpperCase() }
const firstPt = (e: Ent) => e.p || e.c || (e.v && e.v[0])

// ---------------------------------------------------------------- reading
function slim(e: any): Ent {
  const o: Ent = { t: e.type, l: e.layer }
  if (e.text !== undefined) o.text = scrub(String(e.text)); if (e.startPoint) o.p = [e.startPoint.x, e.startPoint.y]; if (e.insertionPoint) o.p = [e.insertionPoint.x, e.insertionPoint.y]
  if (e.endPoint) o.q = [e.endPoint.x, e.endPoint.y]; if (e.center) { o.c = [e.center.x, e.center.y]; o.r = e.radius }
  if (e.startAngle !== undefined) { o.a0 = e.startAngle; o.a1 = e.endAngle }
  if (e.vertices) o.v = e.vertices.map((v: any) => [v.x, v.y]); if (e.flag !== undefined) o.cl = e.flag & 1
  if (e.name) o.name = e.name; if (e.textHeight) o.th = e.textHeight; if (e.xScale) o.s = [e.xScale, e.yScale]; if (e.rotation) o.rot = e.rotation
  return o
}
/** Blank the drafter / checker initials of the title block and revision table: short capital-letter texts in the row
 *  to the right of, or the column below, a DRN. / DRAWN / CHD. / APPD. header. Plant words (OHT, BPS, CWR …) stay. */
const KEEP = new Set(['OHT', 'BPS', 'CWR', 'DMA', 'AZP', 'CPP', 'UPS', 'RLT', 'FIT', 'PIT', 'NTU', 'RCA', 'PHA', 'HLS', 'XXX', 'SIGN', 'DATE', 'REV', 'NOTE', 'WTP', 'SV', 'BV', 'DI', 'MS'])
function blankInitials(db: DwgDb) {
  const all = [...db.ents, ...Object.values(db.blocks).flatMap(b => b.ents)].filter(e => (e.t === 'TEXT' || e.t === 'MTEXT') && e.p)
  const heads = all.filter(e => INITIALS.test(clean(e.text)))
  for (const h of heads) { const th = h.th || 200
    for (const e of all) { if (e === h) continue; const s = clean(e.text); if (!/^[A-Z]{2,4}\.?$/.test(s) || KEEP.has(s.replace('.', ''))) continue
      const dx = e.p![0] - h.p![0], dy = e.p![1] - h.p![1]
      if ((Math.abs(dy) < th * 1.5 && dx > 0 && dx < th * 40) || (Math.abs(dx) < th * 6 && dy < 0 && dy > -th * 14)) e.text = '' } }
  all.filter(e => /^(DRAWN|DRN\.?)\s*[:\-]?\s*[A-Z]{2,4}$/i.test(clean(e.text))).forEach(e => e.text = 'DRAWN')
}
async function sha256(bytes: Uint8Array) { const h = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('') }
let LIB: any = null
async function lib() {
  if (LIB) return LIB
  const [{ WASM_GZ_B64 }, api] = await Promise.all([import('./vendor/wasm-gz'), import('./vendor/api.js' as string)])
  const gz = Uint8Array.from(atob(WASM_GZ_B64), c => c.charCodeAt(0))
  const bin = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const m = await api.createModule({ wasmBinary: bin, locateFile: (f: string) => f, print: () => {}, printErr: () => {} })
  LIB = { L: api.LibreDwg.createByWasmInstance(m), T: api.Dwg_File_Type }; return LIB
}
export async function readDwg(bytes: Uint8Array, file: string, onStep: (s: string) => void = () => {}): Promise<DwgDb> {
  if (bytes.length > 50 * 1048576) throw new Error('The file is larger than 50 MB.')
  const head = new TextDecoder().decode(bytes.slice(0, 6)); if (!/^AC10(1[5-9]|2\d|3\d)/.test(head)) throw new Error('This file could not be read as a DWG (AutoCAD R2000–R2018 expected).')
  onStep('Loading the DWG reader…'); const { L, T } = await lib()
  onStep('Parsing ' + file + '…'); await new Promise(r => setTimeout(r, 30))
  const t0 = performance.now()
  const d = L.dwg_read_data(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), T.DWG)
  if (!d) throw new Error('This file could not be read as a DWG.')
  const raw = L.convert(d); L.dwg_free(d)
  const db: DwgDb = { file, size: bytes.length, sha256: await sha256(bytes), version: raw.header?.ACADVER || head, parseMs: Math.round(performance.now() - t0), ents: (raw.entities || []).map(slim), blocks: {}, layers: (raw.tables?.LAYER?.entries || []).map((l: any) => l.name), pdfLike: false }
  ;(raw.tables?.BLOCK_RECORD?.entries || []).forEach((b: any) => db.blocks[b.name] = { base: b.basePoint ? [b.basePoint.x, b.basePoint.y] : [0, 0], ents: (b.entities || []).map(slim) })
  db.pdfLike = db.layers.filter(l => /^PDF\d?_(Geometry|Solid Fills)/.test(l)).length >= 2
  blankInitials(db)
  return db
}
/** Node-side helper for the build script: same slimming and scrubbing as the browser. */
export function slimFromConverted(raw: any, meta: Omit<DwgDb, 'ents' | 'blocks' | 'layers' | 'pdfLike'>): DwgDb {
  const db: DwgDb = { ...meta, ents: (raw.entities || []).map(slim), blocks: {}, layers: (raw.tables?.LAYER?.entries || []).map((l: any) => l.name), pdfLike: false }
  ;(raw.tables?.BLOCK_RECORD?.entries || []).forEach((b: any) => db.blocks[b.name] = { base: b.basePoint ? [b.basePoint.x, b.basePoint.y] : [0, 0], ents: (b.entities || []).map(slim) })
  db.pdfLike = db.layers.filter(l => /^PDF\d?_(Geometry|Solid Fills)/.test(l)).length >= 2
  blankInitials(db); return db
}

// ---------------------------------------------------------------- geometry helpers
type Box = [number, number, number, number]
function bbox(ents: Ent[]): Box { let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; ents.forEach(e => { [e.p, e.q, e.c, ...(e.v || [])].forEach(p => { if (p && isFinite(p[0]) && Math.abs(p[0]) < 1e9 && Math.abs(p[1]) < 1e9) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]) } }) }); return [x0, y0, x1, y1] }
interface Txt { s: string; p: Pt; h: number; l: string }
function textsIn(db: DwgDb, b: Box): Txt[] {
  const out: Txt[] = []; const inb = (p?: Pt) => !!p && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]
  db.ents.forEach(e => { if ((e.t === 'MTEXT' || e.t === 'TEXT') && inb(e.p)) out.push({ s: clean(e.text), p: e.p!, h: e.th || 0, l: e.l }) })
  // text inside block definitions placed by INSERT (PDF-converted drawings keep text there)
  db.ents.forEach(e => { if (e.t === 'INSERT' && inb(e.p) && db.blocks[e.name!]) { const B = db.blocks[e.name!]; const s = e.s || [1, 1]; const r = e.rot || 0
    B.ents.forEach(c => { if ((c.t === 'MTEXT' || c.t === 'TEXT') && c.p) { const x = c.p[0] - B.base[0], y = c.p[1] - B.base[1]
      const X = e.p![0] + s[0] * (x * Math.cos(r)) - s[1] * (y * Math.sin(r)), Y = e.p![1] + s[0] * (x * Math.sin(r)) + s[1] * (y * Math.cos(r))
      if (inb([X, Y])) out.push({ s: clean(c.text), p: [X, Y], h: (c.th || 0) * Math.abs(s[1]), l: c.l }) } }) } })
  return out
}
function robustExt(db: DwgDb): Box { const xs: number[] = [], ys: number[] = []; db.ents.forEach(e => { const p = firstPt(e); if (p) { xs.push(p[0]); ys.push(p[1]) } }); xs.sort((a, b) => a - b); ys.sort((a, b) => a - b)
  const q = (a: number[], f: number) => a[Math.floor(a.length * f)]; const b: Box = [q(xs, .01), q(ys, .01), q(xs, .99), q(ys, .99)]; const dx = (b[2] - b[0]) * .03, dy = (b[3] - b[1]) * .03; return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy] }
function sheetInfo(db: DwgDb, b: Box): Sheet {
  const tx = textsIn(db, b)
  const titles = tx.filter(t => /DRAWING\s*FOR/i.test(t.s)).sort((a, c) => (c.h - a.h) || (c.s.length - a.s.length))
  const title = titles[0] ? titles[0].s.replace(/^.*?DRAWING\s*FOR\s*/i, '').trim() : ''
  const tb = titles.slice(1).map(t => t.s.replace(/^.*?DRAWING\s*FOR\s*/i, '').trim())
  const dwgno = (tx.find(t => /^UMPESL\//.test(t.s)) || { s: '' }).s
  const tags = new Set<string>(); tx.forEach(t => tagsOf(t.s).forEach(m => tags.add(norm(m[0], m[1]))))
  const flags: string[] = []; const sq = (x: string) => x.replace(/\W/g, '').toUpperCase()
  const other = tb.find(x => sq(x) !== sq(title)); if (other) flags.push(`Title block reads "${other}"`)
  if (!dwgno) flags.push('No drawing number found')
  const dn = tx.find(t => /^UMPESL\//.test(t.s)); const rs = tx.filter(t => /^R\d$/.test(t.s))
  const rev = dn && rs.length ? rs.reduce((a, c) => Math.hypot(c.p[0] - dn.p[0], c.p[1] - dn.p[1]) < Math.hypot(a.p[0] - dn.p[0], a.p[1] - dn.p[1]) ? c : a).s : (rs.map(t => t.s).sort().pop() || '')
  return { i: 0, box: b, title: title || '(untitled area)', dwgno, rev, nTags: tags.size, flags }
}
export function findSheets(db: DwgDb): Sheet[] {
  const frames: Box[] = []
  db.ents.forEach(e => {
    if (e.t !== 'LWPOLYLINE' || !e.v || e.v.length < 4 || e.v.length > 6) return
    const xs = e.v.map(v => v[0]), ys = e.v.map(v => v[1]); const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
    const ar = w / h; if (ar < 1.36 || ar > 1.47) return
    const b: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    const f = frames.find(f => Math.abs(f[0] - b[0]) < w * 0.03 && Math.abs(f[1] - b[1]) < h * 0.03)
    if (f) { if (w > f[2] - f[0]) f.splice(0, 4, ...b); return }
    frames.push(b)
  })
  const maxW = Math.max(0, ...frames.map(f => f[2] - f[0]))
  let sheets = frames.filter(f => f[2] - f[0] >= maxW * 0.5).map(b => sheetInfo(db, b)).filter(s => s.title !== '(untitled area)' || s.nTags > 3)
  sheets = sheets.filter(s => !sheets.some(o => o !== s && o.box[0] <= s.box[0] && o.box[1] <= s.box[1] && o.box[2] >= s.box[2] && o.box[3] >= s.box[3] && (o.box[2] - o.box[0]) > (s.box[2] - s.box[0]) * 1.05))
  // tags outside every frame (PDF-converted drawings) become one extra area
  const allT = textsIn(db, [-1e12, -1e12, 1e12, 1e12]).filter(t => { TAGRE.lastIndex = 0; return TAGRE.test(t.s) })
  const outside = allT.filter(t => !sheets.some(s => t.p[0] >= s.box[0] && t.p[0] <= s.box[2] && t.p[1] >= s.box[1] && t.p[1] <= s.box[3]))
  if (outside.length > 10) { const xs = outside.map(t => t.p[0]).sort((a, b) => a - b), ys = outside.map(t => t.p[1]).sort((a, b) => a - b)
    const b: Box = [xs[0], ys[0], xs[xs.length - 1], ys[ys.length - 1]]; const dx = (b[2] - b[0]) * .08 + 1, dy = (b[3] - b[1]) * .08 + 1; const si = sheetInfo(db, [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy])
    const tt = si.title; si.title = 'Unframed drawing area'; si.flags = [`No sheet frame: area taken from ${outside.length} tag labels outside the frames${tt !== '(untitled area)' ? '; titles inside include ' + tt : ''}. Check the drawing before use.`]; sheets.push(si) }
  if (!sheets.length) sheets = [sheetInfo(db, robustExt(db))]
  sheets.sort((a, b) => (b.box[3] - a.box[3]) || (a.box[0] - b.box[0]))
  const seen: Record<string, number> = {}; sheets.forEach((s, i) => { s.i = i; const k = s.title.toUpperCase(); if (seen[k] !== undefined) s.flags.push('Same title as sheet ' + (seen[k] + 1)); else seen[k] = i })
  return sheets
}

// ---------------------------------------------------------------- render a sheet to SVG (with block expansion)
export interface Render { svg: string; W: number; H: number; P: (x: number, y: number) => Pt }
export function renderSvg(db: DwgDb, box: Box, W: number, opt: { mono?: boolean; noText?: boolean; limit?: number; overlay?: string; bg?: boolean; media?: Record<string, Medium> } = {}): Render {
  const [x0, y0, x1, y1] = box; const sc = W / (x1 - x0); const H = Math.round((y1 - y0) * sc)
  const P = (x: number, y: number): Pt => [Math.round((x - x0) * sc * 10) / 10, Math.round((y1 - y) * sc * 10) / 10]
  const out: string[] = []; let n = 0; const LIM = opt.limit || 60000; const med = opt.media || {}
  const mul = (m: number[], k: number[]) => [m[0] * k[0] + m[1] * k[2], m[0] * k[1] + m[1] * k[3], m[2] * k[0] + m[3] * k[2], m[2] * k[1] + m[3] * k[3], m[0] * k[4] + m[1] * k[5] + m[4], m[2] * k[4] + m[3] * k[5] + m[5]]
  const tf = (p: Pt, m: number[]): Pt => [m[0] * p[0] + m[1] * p[1] + m[4], m[2] * p[0] + m[3] * p[1] + m[5]]
  const col = (l: string) => opt.mono ? '#475569' : med[l] ? MEDIA[med[l]].c[0] : '#334155'
  const wid = (l: string) => med[l] ? 2 : .7
  const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
  function ent(e: Ent, m: number[], lay: string, depth: number) {
    if (n > LIM) return; n++
    const L = (e.l && e.l !== '0') ? e.l : lay
    if (e.t === 'LINE' && e.p && e.q) { const a = P(...tf(e.p, m)), b = P(...tf(e.q, m)); out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col(L)}" stroke-width="${wid(L)}"/>`) }
    else if (e.t === 'LWPOLYLINE' && e.v) out.push(`<poly${e.cl ? 'gon' : 'line'} points="${e.v.map(v => P(...tf(v, m)).join(',')).join(' ')}" fill="none" stroke="${col(L)}" stroke-width="${wid(L)}"/>`)
    else if ((e.t === 'CIRCLE' || e.t === 'ARC') && e.c) { const c = P(...tf(e.c, m)); const r = +((e.r || 0) * sc * Math.hypot(m[0], m[2])).toFixed(1)
      if (e.t === 'CIRCLE' || e.a0 === undefined) out.push(`<circle cx="${c[0]}" cy="${c[1]}" r="${r}" fill="none" stroke="${col(L)}" stroke-width=".7"/>`)
      else { const rot = Math.atan2(m[2], m[0]); let a0 = e.a0! + rot, a1 = e.a1! + rot; if (m[0] * m[3] - m[1] * m[2] < 0) { const t = a0; a0 = Math.PI - a1 + 2 * rot; a1 = Math.PI - t + 2 * rot }
        const p0 = [c[0] + r * Math.cos(a0), c[1] - r * Math.sin(a0)], p1 = [c[0] + r * Math.cos(a1), c[1] - r * Math.sin(a1)]; const da = ((a1 - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
        out.push(`<path d="M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A${r} ${r} 0 ${da > Math.PI ? 1 : 0} 0 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}" fill="none" stroke="${col(L)}" stroke-width=".7"/>`) } }
    else if ((e.t === 'TEXT' || e.t === 'MTEXT') && e.p && !opt.noText) { const s = clean(e.text); if (!s) return; const p = P(...tf(e.p, m)); const h = Math.max(3, (e.th || 250) * sc * Math.hypot(m[0], m[2]))
      out.push(`<text x="${p[0]}" y="${(p[1] + (e.t === 'MTEXT' ? h : 0)).toFixed(1)}" font-size="${h.toFixed(1)}" font-family="Arial" fill="#0f172a">${esc(s.slice(0, 100))}</text>`) }
    else if (e.t === 'INSERT' && depth < 4 && db.blocks[e.name!] && e.p) { const B = db.blocks[e.name!]; const s = e.s || [1, 1], r = e.rot || 0
      let k = [s[0] * Math.cos(r), -s[1] * Math.sin(r), s[0] * Math.sin(r), s[1] * Math.cos(r), e.p[0], e.p[1]]; k = mul(k, [1, 0, 0, 1, -B.base[0], -B.base[1]]); const mm = mul(m, k)
      B.ents.forEach(c => ent(c, mm, L, depth + 1)) }
  }
  const pad = (x1 - x0) * .01
  const inb = (p: Pt | undefined, k: number) => !!p && p[0] >= x0 - pad * k && p[0] <= x1 + pad * k && p[1] >= y0 - pad * k && p[1] <= y1 + pad * k
  db.ents.forEach(e => { if (e.t !== 'INSERT' && inb(firstPt(e), 1)) ent(e, [1, 0, 0, 1, 0, 0], '0', 0) })
  db.ents.forEach(e => { if (e.t === 'INSERT' && inb(e.p, 10)) ent(e, [1, 0, 0, 1, 0, 0], '0', 0) })
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${opt.bg === false ? '' : '<rect width="100%" height="100%" fill="#fff"/>'}${out.join('')}${opt.overlay || ''}</svg>`, W, H, P }
}

// ---------------------------------------------------------------- detection on the chosen sheet
export interface Detection { items: Item[]; groups: string[]; layers: [string, number][]; media: Record<string, Medium> }
export function detect(db: DwgDb, s: Sheet): Detection {
  const tx = textsIn(db, s.box); const items: Item[] = []; const seen: Record<string, Item> = {}
  tx.forEach(t => {
    for (const m of tagsOf(t.s)) {
      const tag = norm(m[0], m[1]); const pre = tag.split(' ')[0]; const ty = TYPES[pre]; if (!ty) continue
      // a tag written twice keeps its upper position (the lower one is usually the legend)
      if (seen[tag]) { seen[tag].dup++; if (t.p[1] > seen[tag].p[1]) { seen[tag].p = t.p; seen[tag].src = t.s } continue }
      const it: Item = { id: 'I' + items.length, tag, pre, code: ty[0], type: ty[1], sig: ty[2], unit: ty[3], range: ty[4], p: t.p, src: t.s, dup: 0, conf: t.s.length > 22 ? 'Medium' : 'High', kind: ty[2] === '—' ? 'passive' : 'signal', include: true }
      seen[tag] = it; items.push(it)
    }
    STRUCT.forEach(([re, code]) => { if (re.test(t.s) && t.s.length < 24) { const key = code + '@' + Math.round(t.p[0] / 2000) + ',' + Math.round(t.p[1] / 2000)
      if (!seen[key]) { const it: Item = { id: 'I' + items.length, tag: t.s.toUpperCase(), pre: code, code, type: STRUCT_NAME[code], sig: code === 'PLC' ? 'DI' : '—', unit: '', range: null, p: t.p, src: t.s, dup: 0, conf: 'Medium', kind: code === 'PLC' ? 'panel' : 'structure', include: true }; seen[key] = it; items.push(it) } } })
  })
  const groups = [...new Set(tx.filter(t => /^(EX\.?|NEW)?\s*T\/W[- ]?\d+|^DMA[- ]?\d|^SUB\s*DMA|CAMPUS$/i.test(t.s) && t.s.length < 30).map(t => t.s))]
  const used: Record<string, number> = {}; db.ents.forEach(e => { const p = firstPt(e); if (p && p[0] >= s.box[0] && p[0] <= s.box[2] && p[1] >= s.box[1] && p[1] <= s.box[3]) used[e.l] = (used[e.l] || 0) + 1 })
  const layers = Object.entries(used).sort((a, b) => b[1] - a[1]); const media: Record<string, Medium> = {}
  layers.forEach(([l]) => { if (PIPE_LAYERS[l]) media[l] = PIPE_LAYERS[l]; else if (/PIPE|DMA|HADDER|HEADER/i.test(l) && !/TEXT|TITLE/i.test(l)) media[l] = 'clear' })
  return { items, groups, layers, media }
}

// ---------------------------------------------------------------- match with the ULB's tag register (Settings › SCADA set-up › Tags)
export function match(items: Item[], reg: RegRow[]): Match[] {
  const byTag: Record<string, RegRow[]> = {}; reg.forEach(r => { const m = r.tag.match(new RegExp(`^(${PRE})\\s*[-–]?\\s*(\\d{3,4}[A-Z]?)$`, 'i')); const k = m ? norm(m[1], m[2]) : r.tag.toUpperCase(); (byTag[k] = byTag[k] || []).push(r) })
  const res: Match[] = []
  items.filter(i => i.kind !== 'structure').forEach(i => { const L = byTag[i.tag]
    const state: MatchState = i.kind === 'panel' ? 'Panel' : L ? (L.length > 1 ? 'Duplicate in list' : 'Matched') : 'Only in drawing'
    res.push({ tag: i.tag, code: i.code, type: i.type, state, reg: L?.[0], item: i, action: state === 'Only in drawing' ? 'Create tag from template' : state === 'Duplicate in list' ? 'Raise to UMPESL' : '' }) })
  const drawn = new Set(items.map(i => i.tag))
  Object.entries(byTag).forEach(([t, L]) => { const pre = t.split(' ')[0]; if (!drawn.has(t) && TYPES[pre]) res.push({ tag: t, code: TYPES[pre][0], type: L[0].desc || TYPES[pre][1], state: 'Only in tag list', reg: L[0], action: 'Keep as tag, not on diagram' }) })
  return res
}

// ---------------------------------------------------------------- build the draft diagram
export interface Built { w: number; h: number; underlay: string; paths: { d: string; m: Medium }[]; nodes: { id: string; t: string; x: number; y: number; l: string; tag?: string; z: number; src: string; src_x: number; src_y: number }[] }
export function build(db: DwgDb, s: Sheet, items: Item[], media: Record<string, Medium>, matches: Match[], W = 1600): Built {
  const und = renderSvg(db, s.box, W, { mono: true, limit: 40000, bg: false })
  const matched = new Set(matches.filter(m => m.state === 'Matched' || m.state === 'Duplicate in list').map(m => m.tag))
  const nodes = items.filter(i => i.include && i.code !== 'PIPE').map((i, k) => {
    const [x, y] = und.P(i.p[0], i.p[1]); const big = ['OHT', 'CWR', 'TW', 'CFP'].includes(i.code); const z = big ? 56 : i.code === 'PLC' ? 36 : 28
    return { id: 'd' + k, t: i.code, x: Math.round(x - (big ? 10 : 0)), y: Math.round(y - z - 4), l: i.tag, tag: matched.has(i.tag) ? i.tag : undefined, z, src: i.src, src_x: Math.round(i.p[0]), src_y: Math.round(i.p[1]) }
  })
  const paths: Built['paths'] = []
  db.ents.forEach(e => { const m = media[e.l]; if (!m) return; const p = firstPt(e); if (!p || p[0] < s.box[0] || p[0] > s.box[2] || p[1] < s.box[1] || p[1] > s.box[3]) return
    const P = (q: Pt) => und.P(q[0], q[1]).map(Math.round).join(' ')
    let d = ''; if (e.t === 'LINE' && e.p && e.q) d = `M${P(e.p)}L${P(e.q)}`; else if (e.t === 'LWPOLYLINE' && e.v) d = 'M' + e.v.map(P).join('L'); if (d) paths.push({ d, m }) })
  // compact underlay: integer coordinates keep it small enough for the browser store
  const underlay = und.svg.replace(/(\d+)\.\d/g, '$1')
  return { w: und.W, h: und.H, underlay, paths, nodes }
}
