// v1.4 §2.1 · EPANET .inp reader, shared by the build scripts (Node runs this file directly) and the browser upload check.
// Reads every section of the EPANET 2.2 input format, keeps the original section order and the line number of every
// record, and reports problems the way EPANET does ("Error 203: undefined node … on line 640"). Text only: the
// solver (epanet-js) is run separately. Plain TypeScript with no imports, so Node's type stripping can load it.

export type Num = number | null
export interface Junction { id: string; elev: number; demand: number; pattern: string; line: number }
export interface Demand { id: string; demand: number; pattern: string; cat: string; line: number }
export interface Reservoir { id: string; head: number; pattern: string; line: number }
export interface Tank { id: string; elev: number; init: number; min: number; max: number; diam: number; minvol: number; curve: string; overflow: string; line: number }
export interface Pipe { id: string; n1: string; n2: string; len: number; diam: number; rough: number; minor: number; status: string; line: number }
export interface Pump { id: string; n1: string; n2: string; head: string; power: Num; speed: Num; pattern: string; line: number }
export interface Valve { id: string; n1: string; n2: string; diam: number; type: string; setting: string; minor: number; line: number }
export interface Curve { id: string; type: string; pts: [number, number][]; line: number }
export interface Label { x: number; y: number; text: string; anchor: string }
export interface InpIssue { line: number; code: number; msg: string; id?: string }
export interface InpModel {
  title: string[]; sections: string[]; lines: number
  options: Record<string, string>; times: Record<string, string>; report: Record<string, string>
  junctions: Junction[]; reservoirs: Reservoir[]; tanks: Tank[]; pipes: Pipe[]; pumps: Pump[]; valves: Valve[]
  demands: Demand[]; status: { id: string; value: string; line: number }[]; emitters: { id: string; coef: number }[]
  tags: { kind: string; id: string; tag: string }[]
  patterns: Record<string, number[]>; curves: Record<string, Curve>
  controls: string[]; rules: string[]
  energy: { global: Record<string, string>; pumps: Record<string, Record<string, string>>; lines: string[] }
  quality: { id: string; init: number }[]; sources: { id: string; type: string; strength: number; pattern: string }[]
  reactions: string[]; mixing: { id: string; model: string; frac: Num }[]
  coords: Record<string, [number, number]>; vertices: Record<string, [number, number][]>; labels: Label[]; backdrop: string[]
  errors: InpIssue[]; warnings: InpIssue[]
}

const KNOWN = ['TITLE', 'JUNCTIONS', 'RESERVOIRS', 'TANKS', 'PIPES', 'PUMPS', 'VALVES', 'TAGS', 'DEMANDS', 'STATUS', 'PATTERNS', 'CURVES', 'CONTROLS', 'RULES', 'ENERGY', 'EMITTERS', 'QUALITY', 'SOURCES', 'REACTIONS', 'MIXING', 'TIMES', 'REPORT', 'OPTIONS', 'COORDINATES', 'VERTICES', 'LABELS', 'BACKDROP', 'END']
export const VALVE_TYPES = ['PRV', 'PSV', 'PBV', 'FCV', 'TCV', 'GPV']

const num = (s: string | undefined): number => (s === undefined || s === '' ? NaN : Number(s))
/** Splits a data line into tokens, dropping the trailing ";comment". Quoted labels keep their spaces. */
function tokens(line: string): string[] {
  const out: string[] = []; let i = 0; const s = line
  while (i < s.length) {
    const c = s[i]
    if (c === ';') break
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue }
    if (c === '"') { const j = s.indexOf('"', i + 1); out.push(s.slice(i + 1, j < 0 ? s.length : j)); i = j < 0 ? s.length : j + 1; continue }
    let j = i; while (j < s.length && !' \t\r;'.includes(s[j])) j++
    out.push(s.slice(i, j)); i = j
  }
  return out
}

/** Reads an EPANET .inp text. Never throws: problems go to `errors` (the file would not run) or `warnings`. */
export function parseInp(text: string): InpModel {
  const m: InpModel = { title: [], sections: [], lines: 0, options: {}, times: {}, report: {}, junctions: [], reservoirs: [], tanks: [], pipes: [], pumps: [], valves: [], demands: [], status: [], emitters: [], tags: [], patterns: {}, curves: {}, controls: [], rules: [], energy: { global: {}, pumps: {}, lines: [] }, quality: [], sources: [], reactions: [], mixing: [], coords: {}, vertices: {}, labels: [], backdrop: [], errors: [], warnings: [] }
  const rows = text.split(/\n/); m.lines = rows.length
  let sec = ''; let curveType = ''; let curveTypeLine = -1
  const err = (line: number, code: number, msg: string, id?: string) => m.errors.push({ line, code, msg, id })
  const warn = (line: number, code: number, msg: string, id?: string) => m.warnings.push({ line, code, msg, id })
  const need = (t: string[], n: number, line: number, what: string) => { if (t.length < n) { err(line, 201, `Syntax error: ${what} needs at least ${n} values, found ${t.length}`, t[0]); return false } return true }
  const numOk = (v: number, line: number, field: string, id: string) => { if (!Number.isFinite(v)) { err(line, 202, `Illegal numeric value for ${field}`, id); return false } return true }
  for (let k = 0; k < rows.length; k++) {
    const ln = k + 1; const raw = rows[k].replace(/\r$/, ''); const trimmed = raw.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('[')) {
      const name = trimmed.replace(/[[\]]/g, '').trim().toUpperCase()
      if (!KNOWN.includes(name)) { err(ln, 201, `Unknown section [${name}]`); sec = '?'; continue }
      sec = name; if (!m.sections.includes(name)) m.sections.push(name); curveType = ''; continue
    }
    if (sec === '') { err(ln, 201, 'Data before the first [SECTION] heading'); continue }
    if (sec === '?' || sec === 'END') continue
    if (trimmed.startsWith(';')) {
      // EPANET writes ";PUMP:", ";EFFICIENCY:", ";VOLUME:", ";HEADLOSS:" before each curve; some tools write ";PUMP: PUMP:".
      if (sec === 'CURVES') { const mm = /;\s*(?:PUMP:\s*)?(PUMP|EFFICIENCY|VOLUME|HEADLOSS)\s*:/i.exec(trimmed); if (mm) { curveType = mm[1].toUpperCase(); curveTypeLine = ln } }
      continue
    }
    if (sec === 'TITLE') { m.title.push(trimmed); continue }
    if (sec === 'CONTROLS') { m.controls.push(trimmed.replace(/\s*;.*$/, '')); continue }
    if (sec === 'RULES') { m.rules.push(trimmed.replace(/\s*;.*$/, '')); continue }
    if (sec === 'BACKDROP') { m.backdrop.push(trimmed); continue }
    if (sec === 'REACTIONS') { m.reactions.push(trimmed.replace(/\s*;.*$/, '')); continue }
    const t = tokens(raw); if (!t.length) continue
    switch (sec) {
      case 'JUNCTIONS': { if (!need(t, 2, ln, 'a junction')) break; const j: Junction = { id: t[0], elev: num(t[1]), demand: t[2] ? num(t[2]) : 0, pattern: t[3] || '', line: ln }; if (numOk(j.elev, ln, 'elevation', j.id) && numOk(j.demand, ln, 'demand', j.id)) m.junctions.push(j); break }
      case 'RESERVOIRS': { if (!need(t, 2, ln, 'a reservoir')) break; const r: Reservoir = { id: t[0], head: num(t[1]), pattern: t[2] || '', line: ln }; if (numOk(r.head, ln, 'head', r.id)) m.reservoirs.push(r); break }
      case 'TANKS': { if (!need(t, 6, ln, 'a tank')) break; const tk: Tank = { id: t[0], elev: num(t[1]), init: num(t[2]), min: num(t[3]), max: num(t[4]), diam: num(t[5]), minvol: t[6] ? num(t[6]) : 0, curve: t[7] && t[7] !== '*' ? t[7] : '', overflow: t[8] || '', line: ln }
        if ([tk.elev, tk.init, tk.min, tk.max, tk.diam].every((v, i) => numOk(v, ln, ['elevation', 'initial level', 'minimum level', 'maximum level', 'diameter'][i], tk.id))) { if (tk.init < tk.min || tk.init > tk.max) err(ln, 225, 'Invalid lower/upper levels for tank (initial level outside minimum–maximum)', tk.id); m.tanks.push(tk) } break }
      case 'PIPES': { if (!need(t, 6, ln, 'a pipe')) break; const p: Pipe = { id: t[0], n1: t[1], n2: t[2], len: num(t[3]), diam: num(t[4]), rough: num(t[5]), minor: t[6] && !/^(open|closed|cv)$/i.test(t[6]) ? num(t[6]) : 0, status: (t.find((x, i) => i >= 6 && /^(open|closed|cv)$/i.test(x)) || 'Open'), line: ln }
        if ([p.len, p.diam, p.rough].every((v, i) => numOk(v, ln, ['length', 'diameter', 'roughness'][i], p.id))) { if (p.n1 === p.n2) err(ln, 222, 'Link has the same start and end node', p.id); m.pipes.push(p) } break }
      case 'PUMPS': { if (!need(t, 4, ln, 'a pump')) break; const pu: Pump = { id: t[0], n1: t[1], n2: t[2], head: '', power: null, speed: null, pattern: '', line: ln }
        for (let i = 3; i < t.length - 1; i += 2) { const kw = t[i].toUpperCase(); const v = t[i + 1]; if (kw === 'HEAD') pu.head = v; else if (kw === 'POWER') pu.power = num(v); else if (kw === 'SPEED') pu.speed = num(v); else if (kw === 'PATTERN') pu.pattern = v; else err(ln, 201, `Unknown pump keyword ${t[i]}`, pu.id) }
        if (!pu.head && pu.power == null) err(ln, 226, 'No head curve or power rating for pump', pu.id); m.pumps.push(pu); break }
      case 'VALVES': { if (!need(t, 6, ln, 'a valve')) break; const v: Valve = { id: t[0], n1: t[1], n2: t[2], diam: num(t[3]), type: t[4].toUpperCase(), setting: t[5], minor: t[6] ? num(t[6]) : 0, line: ln }
        if (!VALVE_TYPES.includes(v.type)) err(ln, 213, `Illegal valve type ${t[4]}`, v.id); else if (numOk(v.diam, ln, 'diameter', v.id)) m.valves.push(v); break }
      case 'TAGS': if (t.length >= 3) m.tags.push({ kind: t[0].toUpperCase(), id: t[1], tag: t.slice(2).join(' ') }); break
      case 'DEMANDS': { if (!need(t, 2, ln, 'a demand')) break; const d: Demand = { id: t[0], demand: num(t[1]), pattern: t[2] || '', cat: (raw.split(';')[1] || '').trim(), line: ln }; if (numOk(d.demand, ln, 'demand', d.id)) m.demands.push(d); break }
      case 'STATUS': if (need(t, 2, ln, 'a status')) m.status.push({ id: t[0], value: t[1], line: ln }); break
      case 'EMITTERS': if (need(t, 2, ln, 'an emitter')) m.emitters.push({ id: t[0], coef: num(t[1]) }); break
      case 'PATTERNS': { const vals = t.slice(1).map(num); if (vals.some(v => !Number.isFinite(v))) { err(ln, 202, 'Illegal numeric value in pattern', t[0]); break } (m.patterns[t[0]] ||= []).push(...vals); break }
      case 'CURVES': { if (!need(t, 3, ln, 'a curve point')) break; const x = num(t[1]), y = num(t[2]); if (!Number.isFinite(x) || !Number.isFinite(y)) { err(ln, 202, 'Illegal numeric value in curve', t[0]); break }
        const c = m.curves[t[0]] ||= { id: t[0], type: curveTypeLine >= 0 && ln - curveTypeLine < 40 ? curveType : '', pts: [], line: ln }; c.pts.push([x, y]); break }
      case 'ENERGY': { m.energy.lines.push(t.join(' ')); const k0 = t[0].toUpperCase()
        if (k0 === 'PUMP' && t.length >= 4) { const kw = t[2].toUpperCase().startsWith('EFF') ? 'efficiency' : t[2].toUpperCase().startsWith('PRI') ? 'price' : t[2].toUpperCase().startsWith('PAT') ? 'pattern' : t[2].toLowerCase(); (m.energy.pumps[t[1]] ||= {})[kw] = t[3] }
        else if (k0 === 'DEMAND') m.energy.global['Demand charge'] = t[t.length - 1]
        else if (k0 === 'GLOBAL' && t.length >= 3) m.energy.global['Global ' + (t[1].toUpperCase().startsWith('EFF') ? 'efficiency' : t[1].toUpperCase().startsWith('PRI') ? 'price' : 'pattern')] = t[2]
        else if (/^(EFFIC|PRICE|PATTERN)/.test(k0)) m.energy.global['Global ' + (k0.startsWith('EFF') ? 'efficiency' : k0.startsWith('PRI') ? 'price' : 'pattern')] = t[1]
        break }
      case 'QUALITY': if (t.length >= 2) m.quality.push({ id: t[0], init: num(t[1]) }); break
      case 'SOURCES': if (t.length >= 3) m.sources.push({ id: t[0], type: t[1], strength: num(t[2]), pattern: t[3] || '' }); break
      case 'MIXING': if (t.length >= 2) m.mixing.push({ id: t[0], model: t[1].toUpperCase(), frac: t[2] ? num(t[2]) : null }); break
      case 'TIMES': case 'REPORT': case 'OPTIONS': { const target = sec === 'TIMES' ? m.times : sec === 'REPORT' ? m.report : m.options
        // keys are one or two words ("Hydraulic Timestep", "Demand Multiplier", "START CLOCKTIME"); the rest is the value
        const two = new Set(['HYDRAULIC', 'QUALITY', 'PATTERN', 'REPORT', 'REPORTING', 'START', 'RULE', 'SPECIFIC', 'DEMAND', 'EMITTER', 'MINIMUM', 'REQUIRED', 'PRESSURE', 'HEADLOSS', 'GLOBAL'])
        let key: string, val: string
        if (two.has(t[0].toUpperCase()) && t.length >= 3 && !/^[\d.:-]/.test(t[1])) { key = t[0] + ' ' + t[1]; val = t.slice(2).join(' ') } else { key = t[0]; val = t.slice(1).join(' ') }
        if (sec === 'OPTIONS' && /^unbalanced$/i.test(t[0])) { key = t[0]; val = t.slice(1).join(' ') }
        target[key.toUpperCase().replace(/\s+/g, ' ').replace('REPORTING', 'REPORT')] = val; break }
      case 'COORDINATES': if (t.length >= 3) { const x = num(t[1]), y = num(t[2]); if (Number.isFinite(x) && Number.isFinite(y)) m.coords[t[0]] = [x, y]; else err(ln, 202, 'Illegal coordinate', t[0]) } break
      case 'VERTICES': if (t.length >= 3) { const x = num(t[1]), y = num(t[2]); if (Number.isFinite(x) && Number.isFinite(y)) (m.vertices[t[0]] ||= []).push([x, y]) } break
      case 'LABELS': if (t.length >= 3) m.labels.push({ x: num(t[0]), y: num(t[1]), text: t[2], anchor: t[3] || '' }); break
    }
  }
  checkReferences(m)
  return m
}

/** Cross-references: duplicate ids, links to undefined nodes, missing patterns and curves, nothing to feed the network. */
function checkReferences(m: InpModel) {
  const nodes = new Map<string, number>(); const links = new Map<string, number>()
  for (const n of [...m.junctions, ...m.reservoirs, ...m.tanks]) { if (nodes.has(n.id)) m.errors.push({ line: n.line, code: 215, msg: `Duplicate node ID (first on line ${nodes.get(n.id)})`, id: n.id }); else nodes.set(n.id, n.line) }
  for (const l of [...m.pipes, ...m.pumps, ...m.valves]) {
    if (links.has(l.id)) m.errors.push({ line: l.line, code: 215, msg: `Duplicate link ID (first on line ${links.get(l.id)})`, id: l.id }); else links.set(l.id, l.line)
    for (const n of [l.n1, l.n2]) if (!nodes.has(n)) m.errors.push({ line: l.line, code: 203, msg: `Undefined node ${n} in link`, id: l.id })
  }
  const pat = (p: string, line: number, id: string) => { if (p && !m.patterns[p]) m.errors.push({ line, code: 205, msg: `Undefined pattern ${p}`, id }) }
  const cur = (c: string, line: number, id: string) => { if (c && !m.curves[c]) m.errors.push({ line, code: 206, msg: `Undefined curve ${c}`, id }) }
  m.junctions.forEach(j => pat(j.pattern, j.line, j.id)); m.demands.forEach(d => { pat(d.pattern, d.line, d.id); if (!nodes.has(d.id)) m.errors.push({ line: d.line, code: 203, msg: 'Demand for an undefined node', id: d.id }) })
  m.reservoirs.forEach(r => pat(r.pattern, r.line, r.id)); m.tanks.forEach(t => cur(t.curve, t.line, t.id))
  m.pumps.forEach(p => { cur(p.head, p.line, p.id); pat(p.pattern, p.line, p.id) }); m.valves.filter(v => v.type === 'GPV').forEach(v => cur(v.setting, v.line, v.id))
  const dp = m.options['PATTERN']; if (dp && dp !== '1' && !m.patterns[dp]) m.warnings.push({ line: 0, code: 205, msg: `Default pattern ${dp} not defined` })
  // curve types the file did not label: infer from where they are used
  for (const p of m.pumps) if (p.head && m.curves[p.head] && !m.curves[p.head].type) m.curves[p.head].type = 'PUMP'
  for (const t of m.tanks) if (t.curve && m.curves[t.curve] && !m.curves[t.curve].type) m.curves[t.curve].type = 'VOLUME'
  for (const e of Object.values(m.energy.pumps)) if (e.efficiency && m.curves[e.efficiency] && !m.curves[e.efficiency].type) m.curves[e.efficiency].type = 'EFFICIENCY'
  if (!m.reservoirs.length && !m.tanks.length) m.errors.push({ line: 0, code: 223, msg: 'Not enough nodes in network: no reservoir or tank to feed it' })
  for (const p of m.pipes) { if (!(p.len > 0)) m.warnings.push({ line: p.line, code: 211, msg: 'Pipe with zero or negative length', id: p.id }); if (!(p.diam > 0)) m.errors.push({ line: p.line, code: 211, msg: 'Pipe with zero or negative diameter', id: p.id }) }
  const noXY = [...nodes.keys()].filter(id => !m.coords[id]).length; if (noXY) m.warnings.push({ line: 0, code: 0, msg: `${noXY} nodes have no coordinates; they cannot be drawn on the map` })
}

/** Primary and extra demands per junction, as EPANET reads them: a junction listed in [DEMANDS] uses those rows. */
export function demandsOf(m: InpModel): Map<string, { demand: number; pattern: string; cat: string }[]> {
  const out = new Map<string, { demand: number; pattern: string; cat: string }[]>()
  for (const j of m.junctions) out.set(j.id, [{ demand: j.demand, pattern: j.pattern, cat: '' }])
  const listed = new Map<string, Demand[]>(); for (const d of m.demands) (listed.get(d.id) || listed.set(d.id, []).get(d.id)!).push(d)
  for (const [id, ds] of listed) out.set(id, ds.map(d => ({ demand: d.demand, pattern: d.pattern, cat: d.cat })))
  return out
}

/** Unit labels from [OPTIONS] (EPANET: flow units decide US or SI for every other quantity). */
export function unitsOf(m: InpModel) {
  const fu = (m.options['UNITS'] || 'GPM').toUpperCase(); const si = ['LPS', 'LPM', 'MLD', 'CMH', 'CMD', 'CMS'].includes(fu)
  const hl = (m.options['HEADLOSS'] || 'H-W').toUpperCase()
  return { flow: { LPS: 'L/s', LPM: 'L/min', MLD: 'ML/d', CMH: 'm³/h', CMD: 'm³/d', CMS: 'm³/s', CFS: 'cfs', GPM: 'gpm', MGD: 'mgd', IMGD: 'imgd', AFD: 'af/d' }[fu] || fu, flowCode: fu, si,
    len: si ? 'm' : 'ft', diam: si ? 'mm' : 'in', head: si ? 'm' : 'ft', pressure: si ? 'm' : 'psi', velocity: si ? 'm/s' : 'ft/s', headloss: si ? 'm/km' : 'ft/kft', volume: si ? 'm³' : 'ft³', power: 'kW',
    headloss_formula: hl, roughness: hl === 'D-W' ? (si ? 'ε (mm)' : 'ε (10⁻³ ft)') : hl === 'C-M' ? 'Manning n' : 'Hazen-Williams C' }
}

/** EPANET time strings: "24:00", "1:00", "0:06", "24", "1.5 hours", "12:00 AM". Returns seconds. */
export function timeSec(s: string | undefined, dflt = 0): number {
  if (!s) return dflt; const t = s.trim().toUpperCase(); const ampm = /\s*(AM|PM)$/.exec(t); const core = t.replace(/\s*(AM|PM)$/, '').replace(/\s*(HOURS?|HRS?)$/, '')
  let sec: number
  if (core.includes(':')) { const [h, mi, se] = core.split(':').map(Number); sec = (h || 0) * 3600 + (mi || 0) * 60 + (se || 0) }
  else if (/MIN/.test(core)) sec = parseFloat(core) * 60; else if (/SEC/.test(core)) sec = parseFloat(core); else if (/DAY/.test(core)) sec = parseFloat(core) * 86400; else sec = parseFloat(core) * 3600
  if (ampm) { const h12 = Math.floor(sec / 3600) % 12; sec = (ampm[1] === 'PM' ? 12 + h12 : h12) * 3600 + (sec % 3600) }
  return Number.isFinite(sec) ? sec : dflt
}

/** [CONTROLS] in plain English: "Link PMP-1 OPEN IF Node T-2 BELOW 1.5" → "Open pump PMP-1 when tank T-2 is below 1.5 m". */
export function controlText(line: string, kindOf: (id: string) => string = () => ''): string {
  const t = tokens(line); if (t[0]?.toUpperCase() !== 'LINK' || t.length < 4) return line
  const id = t[1]; const act = t[2].toUpperCase(); const k = kindOf(id) || 'link'
  const what = act === 'OPEN' ? `Open ${k} ${id}` : act === 'CLOSED' ? `Close ${k} ${id}` : `Set ${k} ${id} to ${t[2]}`
  const rest = t.slice(3).map(x => x.toUpperCase())
  if (rest[0] === 'IF' && rest[1] === 'NODE') { const nk = kindOf(t[5]) || 'node'; return `${what} when ${nk} ${t[5]} is ${rest[3] === 'ABOVE' ? 'above' : 'below'} ${t[7]}` }
  if (rest[0] === 'AT' && rest[1] === 'TIME') return `${what} at ${t[5]} h after the start`
  if (rest[0] === 'AT' && rest[1] === 'CLOCKTIME') return `${what} every day at ${t.slice(5).join(' ')}`
  return line
}
