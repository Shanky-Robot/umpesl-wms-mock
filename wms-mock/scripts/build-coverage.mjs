// Builds src/wms/spec/generated/reqs.json from text dumps of PRD v2.4.1 and SRS v1.3 (pandoc -t plain).
// Usage: node scripts/build-coverage.mjs /tmp/prd241.txt /tmp/srs13.txt
import { readFileSync, writeFileSync } from 'node:fs'
const [prdF, srsF] = process.argv.slice(2)
const prd = readFileSync(prdF, 'utf8').split('\n'); const srs = readFileSync(srsF, 'utf8').split('\n')
const clean = s => s.replace(/\s{2,}/g, ' ').trim()
const out = { prd: [], srs: [], formulas: [], defaults: [] }; const seen = new Set()
// Table rows: "  M1-01    Title    Story …    P1" (rows wrap onto the following lines).
const ROW = /^\s{1,4}((?:M[1-8]|TP|CA|EN|SEC|NFR|AV|AR)-\d{2})\s{2,}(\S.*)$/
for (let i = 0; i < prd.length; i++) {
  const m = prd[i].match(ROW); if (!m || seen.has(m[1]) || i < 900) continue
  let j = i + 1; const block = [prd[i]]; while (j < prd.length && !ROW.test(prd[j]) && !/^\S/.test(prd[j]) && !/^\s*-{6,}/.test(prd[j])) block.push(prd[j++])
  const cols = m[2].split(/\s{3,}/); const title = clean(cols[0]).slice(0, 110)
  const tail = block.map(l => l.trimEnd().match(/(P1 \(Expansion\)|Phase 2|P2|P1)$/)?.[1]).filter(Boolean)
  const ph = tail.length ? tail[tail.length - 1] : 'P1'
  const phase = /Expansion/.test(ph) ? 'EXP' : /P2|Phase 2/.test(ph) ? 'Phase 2' : 'MVP'
  seen.add(m[1]); out.prd.push({ id: m[1], title, phase, group: m[1].split('-')[0] })
}
// Workflows and acceptance criteria: headings "WF-01 Staff login", "AC-01 ULB isolation".
for (const l of prd) { const m = l.match(/^((?:WF|AC)-\d{2}) (\S.*)$/); if (m && !seen.has(m[1])) { seen.add(m[1]); out.prd.push({ id: m[1], title: clean(m[2]), phase: 'MVP', group: m[1].split('-')[0] }) } }
// SRS rows: "  SRS-M1-001   The system shall …   source"
const S = new Set()
for (const l of srs) { const m = l.match(/^\s{0,4}(SRS-([A-Z]+[0-9]?)-(\d{3}))(?:\s{2,}| )(\S.*)$/); if (!m || S.has(m[1])) continue; S.add(m[1])
  const g = m[2]; const n = +m[3]; const prdId = /^(M[1-8]|TP|CA|EN|SEC|AV)$/.test(g) ? `${g}-${String(n).padStart(2, '0')}` : /^NFR$/.test(g) && n <= 10 ? `NFR-${String(n).padStart(2, '0')}` : null
  out.srs.push({ id: m[1], text: clean(m[4].split(/\s{3,}/)[0]).slice(0, 160), prd: prdId, group: 'SRS-' + g }) }
// Formulas F-01..F-50
for (let i = 0; i < prd.length; i++) { const m = prd[i].match(/^(F-\d{2}) (\S.*)$/); if (!m || i < 5000) continue
  const f = { id: m[1], title: clean(m[2]), what: clean(prd[i + 1] || ''), settings: '', example: '', reqs: '', edge: '' }
  for (let j = i + 1; j < Math.min(prd.length, i + 60); j++) { const l = prd[j]; if (/^F-\d{2} /.test(l)) break
    if (l.startsWith('Settings:')) f.settings = clean(l.slice(9)); if (l.startsWith('Worked example:')) f.example = clean(l.slice(15)); if (l.startsWith('Requirements:')) f.reqs = clean(l.slice(13)); if (l.startsWith('Edge cases:')) f.edge = clean(l.slice(11)) }
  out.formulas.push(f) }
// 15.2 Configurable defaults table
const s152 = prd.findIndex((l, i) => i > 4000 && l.startsWith('15.2 Configurable defaults'))
for (let i = s152 + 1; i < prd.length; i++) { const l = prd[i]; if (/^15\.3|^16 /.test(l) || /^\s+Term\s{3,}Meaning/.test(l)) break
  if (/^\s{2}\S/.test(l) && !/^\s+-{5}/.test(l) && !/^\s+Setting\s{3,}Default/.test(l)) { const c = l.trim().split(/\s{3,}/); if (c.length >= 2) out.defaults.push({ setting: c[0], default: c[1], basis: c[2] || '' }) } }
writeFileSync(new URL('../src/wms/spec/generated/reqs.json', import.meta.url), JSON.stringify(out))
const by = (a, k) => a.reduce((m, x) => (m[x[k]] = (m[x[k]] || 0) + 1, m), {})
console.log('prd', out.prd.length, by(out.prd, 'group'), by(out.prd, 'phase'), 'srs', out.srs.length, 'formulas', out.formulas.length, 'defaults', out.defaults.length)
