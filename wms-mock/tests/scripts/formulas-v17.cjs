// BA prompt "Reports and Analytics v1.7" §11.1: formula unit tests against the PRD v2.4.1 16.4 worked examples.
// No browser: mock/formulas.ts is transpiled with esbuild (already a Vite dependency). Run: node tests/scripts/formulas-v17.cjs
const path = require('path'); const fs = require('fs'); const os = require('os')
const root = path.join(__dirname, '..', '..'); const viteDir = path.dirname(require.resolve('vite/package.json', { paths: [root] })); const esbuild = require(require.resolve('esbuild', { paths: [viteDir] }))
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'f17-')), 'formulas.cjs')
esbuild.buildSync({ entryPoints: [path.join(root, 'mock', 'formulas.ts')], outfile: out, format: 'cjs', platform: 'node', bundle: true, logLevel: 'silent' })
const F = require(out); const res = []
const near = (a, b, tol = 0.006) => a != null && Math.abs(a - b) <= tol
const t = (id, name, ok, got) => { res.push({ id, name, pass: !!ok, got: JSON.stringify(got) }) }
let v
v = F.f01(1046.0, 781.2); t('F-01', 'NRW 264.80 m³, 25.32 %', near(v.nrw, 264.8) && near(v.pct, 25.32), v)
v = F.f01(0, 0); t('F-01', 'SIV = 0 → not computed, never 0', v.pct === null && /not computed/.test(v.note), v)
v = F.f04(1087, 1159); t('F-04', 'C 93.79 %, day valid', near(v.c, 93.79) && v.valid && v.toEstimate === 72, v)
v = F.f06(264.8, 1159, 17.1); t('F-06', '228.47 L/conn/day, 15.49 m³/km/day', near(v.perConn, 228.47) && near(v.perKm, 15.49), v)
v = F.f07(1046.0, 781.2, 1159); t('F-07', 'supply 180.50, consumption 134.81 lpcd', near(v.supply, 180.5) && near(v.consumption, 134.81), v)
v = F.f10(264.8, 12.5); t('F-10', '₹3,310.00 per day', near(v, 3310), v)
v = F.f10(264.8, null); t('F-10', 'no rate → null (never ₹0)', v === null, v)
v = F.f11([16.4, 16.1, 15.8, 15.9, 16.2], 1159); t('F-11', 'MNF 15.8 m³/h, 13.63 L/conn/h', near(v.mnf, 15.8) && near(v.perConn, 13.63), v)
v = F.f12(15.8, 1159); t('F-12', 'NNF 10.005 m³/h', near(v.nnf, 10.005, 0.0006), v)
v = F.f39(255.59, 870.05, 0.265); t('F-39', 'SEC 0.2938, +10.9 %, no rule', near(v.sec, 0.2938, 0.0001) && near(v.above, 10.9, 0.05) && v.rule === false, v)
v = F.f40(0.2938, 7.5, 255.59); t('F-40', '₹2.203/kL, ₹1,916.95/day', near(v.perKl, 2.203, 0.0011) && near(v.perDay, 1916.93, 0.03), v)
v = F.f43([{ ok: 681, valid: 702 }, { ok: 695, valid: 702 }, { ok: 702, valid: 702 }]); t('F-43', 'overall 98.67 %, RC 97.01 %', near(v.overall, 98.67) && near(v.per[0], 97.01), v)
v = F.f44(48, 41, 1236); t('F-44', 'SLA 85.42 %, MTTR 25.75 h', near(v.sla, 85.42) && near(v.mttr, 25.75), v)
v = F.f48(1380); t('F-48', '23.0 h/day, 95.83 %', near(v.hours, 23.0) && near(v.cont, 95.83), v)
v = F.f49(1212, 1380); t('F-49', 'PC 87.83 %', near(v, 87.83), v)
v = F.f49(0, 0); t('F-49', 'no supply time → not computed', v === null, v)
v = F.f50Forecast([2400, 2460, 2380, 2440], 16800, 16500); t('F-50', 'forecast 2,464 m³', v.forecast === 2464 && near(v.ratio, 1.0182, 0.0001), v)
v = F.f50Mape([[2500, 2450], [2380, 2420], [2450, 2400]]); t('F-50', 'MAPE 1.91 %', near(v, 1.91), v)
const pass = res.filter(r => r.pass).length
for (const r of res) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id}  ${r.name}${r.pass ? '' : '  got ' + r.got}`)
console.log(`\nformulas-v17: ${pass}/${res.length} passed`); process.exit(pass === res.length ? 0 : 1)
