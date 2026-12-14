// Ports the Module 2 Final UI vanilla prototype (embedded in v1.2) into an ES module factory
// that renders page content inside the React shell. Run after extract-v12.mjs.
import fs from 'node:fs'
const src = fs.readFileSync('src/wms/spec/generated/proto.js.txt', 'utf8')
const cut = (a, b) => { const i = src.indexOf(a); const j = b ? src.indexOf(b) : src.length; if (i < 0 || j < 0) throw new Error('marker ' + a + ' / ' + b); return src.slice(i, j) }
let body = cut('const META', '// ------------------------------------------------------------------ render')
const charts = cut('let charts = [];', 'function render(root)')
let listeners = cut("document.addEventListener('click'", '// ------------------------------------------------------------------ prototype toolbar')
let shots = cut('const SHOTS = [', 'async function printAll')
const rep = (s, a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 60)); return s.split(a).join(b) }
body = rep(body, 'const META = window.__META__, IC = window.__ICONS__, IMG = window.__IMG__;', 'const { META, ICONS: IC, IMG } = DATA;')
body = rep(body, "const PRINT = location.search.includes('print');", 'const PRINT = false;')
body = rep(body, 'const SCR = window.__SCR__, NAVMAIN = window.__NAVMAIN__, NAVSET = window.__NAVSET__, LAND = window.__LAND__;', 'const SCR = {}, NAVMAIN = DATA.NAVMAIN, NAVSET = DATA.NAVSET, LAND = DATA.LAND;')
body = body.split('document.querySelectorAll').join('root.querySelectorAll')
// Step 3: the prototype's clock and random walk move onto the mock clock and the deterministic telemetry (OP-07).
body = rep(body, "const now = () => { const d = new Date(); return d.toTimeString().slice(0, 8); };",
  "const now = () => new Date(hooks.now ? hooks.now() : Date.now()).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false });")
body = rep(body, "    if (t.site === 'TW7' || t.id === 'LIT 701') { t.age += 2; continue; }",
  "    const sim = hooks.reading && hooks.reading(t.id); if (sim) { t.v = sim.value; t.age = sim.age_s; continue; }\n    if (t.site === 'TW7' || t.id === 'LIT 701') { t.age += 2; continue; }")

// UI review decisions 13-12-2026 (Q7, Q8; DECISIONS D-42, D-43): the pump card shows the master pump ID first, and the
// twin pressure sensors PIT 336 / PIT 339 are DMA-03 site tags, so the same instruments exist on SCADA and in the twin.
body = rep(body, "OV.pump = () => drawer('Pump 001 · TW-3 Lahargird',", "OV.pump = () => drawer(hooks.pumpTitle ? hooks.pumpTitle('Pump 001') : 'Pump 001 · TW-3 Lahargird',")
body = rep(body, "tag('NTU 334', 'NTU', 0.8, 1, .6, 1, 'DMA3');", "tag('NTU 334', 'NTU', 0.8, 1, .6, 1, 'DMA3'); tag('PIT 336', 'm', 19.6, 1, 17, 23, 'DMA3', 'AZP pressure (twin sensor)'); tag('PIT 339', 'm', 16.8, 1, 14, 20, 'DMA3', 'CPP pressure (twin sensor)');")

// UI review 13-12-2026 (UI-01, UI-02, UI-03): the instrument card was hard-wired to PIT 301 (range, GIS asset, linked
// alarm and a 0–25 mini chart) and opened underneath the global tag-graph drawer. The card is now built from the
// clicked tag, has Overview / Trend / Alarms tabs, and opens the full graphs or Trends by replacing itself.
body = rep(body, "OV.element = () => { const id = S.ovp || 'PIT 301'; const t = T[id];\n return drawer(`${id} · ${t ? t.label : ''}`, `<div class=\"row\">${lv(id)}${badge('Read-only', 'grey')}</div><div data-chart=\"mini\" data-c=\"★ TrendChart (ECharts)\" style=\"height:200px\"></div>${kv([['Site', 'TW-3 Lahargird'], ['PLC', 'PLC-1 (RTU 1)'], ['Range', '0–60 m · deadband 0.2'], ['GIS asset', 'VLV-JHS-1182 / PIT 301'], ['Quality', 'Good']])}<div><h3 class=\"h\">Linked alarms</h3>${table(['Raised', 'Priority', 'Alarm', 'State'], [['08:16', badge('P2', 'orange'), 'Pressure low < 14 m', 'Cleared 08:40']], { toolbar: false, foot: false, comp: 'Table', sm: 1 })}</div>`, btn('Open trends', 'secondary', 'data-go=\"trends\"'), 460); };",
`// Per-tag card data (tag registry, tag-to-GIS mapping M2-17, alarm log). Same values as Settings › SCADA set-up › Tags.
const TAGMETA = {
  'PIT 301': { range: '0–60 m · deadband 0.2', gis: 'VLV-JHS-1182 / PIT 301', alarms: [['08:16', 'P2', 'Pressure low < 14 m', 'Cleared 08:40']] },
  'FIT 302': { range: '0–600 m³/h · deadband 2', gis: 'Not mapped yet (tag-to-GIS mapping, M2-17)', alarms: [] },
  'FIT 302.TOT': { range: 'Totaliser · never edited (SEC-19)', gis: 'Not mapped yet (tag-to-GIS mapping, M2-17)', alarms: [] },
  'HLT 303': { range: '0–20 m · deadband 0.1', gis: 'TW-JHS-0031 (host asset: tubewell)', alarms: [['10:12', 'P3', 'Out of range: 23.8 m (range 0–20 m)', 'Open']] },
  'NTU 304': { range: '0–400 NTU · limit ≤ 1 NTU', gis: 'TW-JHS-0031 (host asset: tubewell)', alarms: [] },
  'RCA 305': { range: '0–20 mg/L · allowed 0.2–1.0 mg/L', gis: 'TW-JHS-0031 (host asset: tubewell)', alarms: [] },
};
function tagMeta(id) {
  const t = T[id]; const reg = hooks.tagMeta ? hooks.tagMeta(id) : null; const m0 = TAGMETA[id];
  if (reg) return { range: reg.range, gis: reg.gis, plc: reg.plc, site: reg.site, alarms: m0 ? m0.alarms : (t && t.alm ? [['—', 'P1', id.startsWith('PIT') ? 'Pressure low' : 'Limit crossed', 'Open']] : []) };
  const m = m0; if (m) return m;
  const pre = id.split(/[ .]/)[0];
  const rng = pre === 'PIT' ? '0–60 m' : pre === 'FIT' ? (t && t.v > 600 ? '0–1,500 m³/h' : '0–600 m³/h') : pre === 'LIT' ? '0–10 m' : pre === 'NTU' ? '0–400 NTU' : pre === 'RCA' ? '0–20 mg/L' : pre === 'HLT' ? '0–20 m' : '—';
  return { range: rng, gis: 'Not mapped yet (tag-to-GIS mapping, M2-17)', alarms: t && t.alm ? [['—', 'P1', id.startsWith('PIT') ? 'Pressure low' : 'Limit crossed', 'Open']] : [] };
}
OV.element = () => { const id = S.ovp || 'PIT 301'; const t = T[id]; const m = tagMeta(id); const site = SITES.find(x => x.id === (t && t.site)) || {};
 const tab = tabOn('elc', 'Overview');
 const alarmsTbl = m.alarms.length ? table(['Raised', 'Priority', 'Alarm', 'State'], m.alarms.map(a => [a[0], badge(a[1], a[1] === 'P1' ? 'red' : a[1] === 'P2' ? 'orange' : 'grey'), a[2], a[3]]), { toolbar: false, foot: false, comp: 'Table', sm: 1 }) : '<div class="subtle" style="font-size:12px">No alarms on this tag in the last 24 h.</div>';
 const body = tab === 'Trend' ? \`<div data-chart="mini" data-ct="\${esc(id)}" data-c="★ TrendChart (ECharts)" style="height:220px"></div><div class="subtle" style="font-size:12px">Last 24 h (hourly) of \${esc(id)} in \${t ? t.unit || 'state' : ''}. Full graphs: live, model and datasheet range, with export.</div>\`
   : tab === 'Alarms' ? \`<h3 class="h">Linked alarms</h3>\${alarmsTbl}\`
   : \`\${kv([['Site', esc(m.site || site.name || '—')], ['PLC', esc(m.plc || site.plc || '—')], ['Unit', esc(t ? t.unit || '—' : '—')], ['Range (tag registry)', esc(m.range)], ['GIS asset', esc(m.gis)], ['Quality', 'Good']])}<div class="subtle" style="font-size:12px">\${m.alarms.length ? m.alarms.length + ' linked alarm(s) – see the Alarms tab.' : 'No alarms on this tag in the last 24 h.'}</div>\`;
 return drawer(\`\${id} · \${t ? t.label : ''}\`, \`<div class="row">\${lv(id)}\${badge('Read-only', 'grey')}</div>\${tabs('elc', ['Overview', 'Trend', 'Alarms'])}<div style="margin-top:10px">\${body}</div>\`, btn('Open full graphs', 'secondary', \`data-tagdrawer="\${esc(id)}"\`, 'ChartActivity') + btn('Open in Trends', 'secondary', \`data-tagtrends="\${esc(id)}"\`), 460); };`)

let ch = charts.replace('if (!window.echarts) return;', '')
ch = rep(ch, "if (k === 'mini') c.setOption({ ...base, series: [{ type: 'line', showSymbol: false, lineStyle: { width: 2, color: s1 }, data: ser(18, 2, 0), markLine: { symbol: 'none', lineStyle: { color: ev, type: 'dashed' }, label: { color: ev, formatter: 'Alarm 08:16' }, data: [{ xAxis: '08:00' }] } }] });",
  "if (k === 'mini') { const tid = el.dataset.ct || 'PIT 301'; const tt = T[tid]; const ctr = tt ? tt.v : 18; const amp = tt && tt.hi > tt.lo ? (tt.hi - tt.lo) / 2 : Math.max(Math.abs(ctr) * 0.05, 1); const tm = typeof tagMeta === 'function' ? tagMeta(tid) : { alarms: [] }; const al = tm.alarms.find(a => /^\\d\\d:\\d\\d$/.test(a[0]));\n      const hs = hooks.series && hooks.series(tid);\n      c.setOption({ ...base, xAxis: { ...base.xAxis, data: hs ? hs.labels : hrs }, yAxis: { ...base.yAxis, scale: true, name: tt ? tt.unit : '' }, series: [{ type: 'line', showSymbol: false, connectNulls: false, lineStyle: { width: 2, color: s1 }, data: hs ? hs.values : ser(ctr, amp * 0.6, 0).map((x, i) => i === 23 ? +ctr.toFixed(tt ? tt.dec : 1) : +x.toFixed(tt ? tt.dec : 1)), ...(al ? { markLine: { symbol: 'none', lineStyle: { color: ev, type: 'dashed' }, label: { color: ev, formatter: 'Alarm ' + al[0] }, data: [{ xAxis: al[0].slice(0, 2) + ':00' }] } } : {}) }] }); }")

listeners = listeners.split('document.addEventListener(').join('on(')
listeners = rep(listeners, "if (t.dataset.toast) { S.toast = t.dataset.toast; S.ov = null; render(); setTimeout(() => { S.toast = null; render(); }, 2200); return; }", 'if (t.dataset.toast) { hooks.toast(t.dataset.toast); S.ov = null; render(); return; }')
listeners = rep(listeners, "S.toast = 'LLG added to the palette'; setTimeout(() => { S.toast = null; render(); }, 2000);", "hooks.toast('LLG added to the palette');")
// UI review (UI-14): the prototype was drawn at about 10:42 IST, but the mock clock (and the "Live · updated" chip) is
// 09-12-2026 18:30 IST, so every "today" time on the Module 2 pages is moved by the same offset (+7 h 48 min). Dates of
// earlier days (06-12 11:42 …) are unchanged.
for (const [a, b] of [['10:42:07', '18:30:07'], ['10:42:05', '18:30:05'], ['10:30:02', '18:18:02'], ['10:42', '18:30'], ['10:41', '18:29'], ['10:40', '18:28'], ['10:12', '18:00']])
  body = body.replace(new RegExp('(?<![\\d-])' + a.replace(/\./g, '\\.') + '(?![\\d])', 'g'), b)

const out = `/* eslint-disable */
// @ts-nocheck
// GENERATED by scripts/port-m2-engine.mjs from the Module 2 Final UI prototype embedded in
// UMPESL_WMS_Phase1_UI_Screens_All_v1.2.html, then wrapped as a factory that renders page content
// inside the React shell (sidebar, top bar, toasts, routing come from React). Do not hand-edit:
// change m2engine-overrides.js or re-run the script.
import * as echarts from 'echarts'
export function createM2Engine(root, DATA, hooks) {
const handlers = [];
const on = (ev, fn) => { root.addEventListener(ev, fn); handlers.push([ev, fn]); };
${body}
${ch}
function render() {
  if (!root.isConnected) return;
  let main = S.pst !== 'live' && S.page !== 'builder' && S.page !== 'water-network' ? stateView() : (PG[S.page] ? PG[S.page]() : '');
  let over = '';
  if (S.page === 'builder') { over = builder(); main = PG.diagrams(); }
  if (S.page === 'dwg') { main = PG.diagrams(); over = OV.dwg(); }
  if (S.ov && OV[S.ov]) over += OV[S.ov]();
  root.innerHTML = '<div class="pg">' + main + '</div>' + over;
  chartsInit(root);
  hooks.afterRender && hooks.afterRender(S);
}
function go(page, p, mode) {
  if (MP[page] && page === S.page && page !== 'builder') { S.p = p || S.p; S.ov = null; render(); return; }
  hooks.go(page, p, mode);
}
${listeners}
${shots}
const timer = setInterval(() => { try { tick(); } catch (e) {} }, 2000);
return {
  setState(st) {
    S = Object.assign(S, { tabs: {}, ov: null, ovp: null, pst: 'live', data: hooks.dataMode ? hooks.dataMode() : 'normal', step: 0 }, st);
    if (S.page === 'builder') { bInit(st.mode); if (st.ghost) S.b.ghost = { t: 'PIT', x: 608, y: 208 }; if (st.conn !== undefined) S.b.conn = st.conn; if (st.llg) { S.b.llg = true; S.b.nodes.push({ id: 'n11', t: 'LLG', x: 600, y: 300, l: 'LLG 01' }); S.b.sel = 'n11'; } }
    render();
  },
  getState() { return S; },
  render,
  tags: T, sites: SITES,
  destroy() { clearInterval(timer); handlers.forEach(([e, f]) => root.removeEventListener(e, f)); charts.forEach(c => { try { c.dispose(); } catch (e) {} }); },
};
}
`
fs.writeFileSync('src/wms/spec/generated/m2engine.js', out)
console.log('m2engine.js', out.length)
