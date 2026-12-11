// Extracts the screen inventory, screen content and the Module 2 prototype data
// from "UMPESL_WMS_Phase1_UI_Screens_All_v1.2.html" (the source of truth for
// every screen). Usage: node scripts/extract-v12.mjs <path-to-v1.2.html>
// Writes:
//   mock/screens.json                          – 271-screen index (ID, title, module, channel, phase, roles, reqs, route)
//   src/wms/spec/generated/scr-content.json    – v1.2 content HTML per screen (202 screens)
//   src/wms/spec/generated/m2-data.json        – Module 2 page metadata, icons, instrument images, menus
//   src/wms/spec/generated/kit.css             – v1.2 / Design System v1.0 kit CSS, scoped under .v12
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import postcss from 'postcss';

const src = process.argv[2];
if (!src) { console.error('usage: extract-v12.mjs <v1.2.html>'); process.exit(1); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = fs.readFileSync(src, 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]);
const ctx = { window: {} };
vm.runInNewContext(scripts[0], ctx, { timeout: 5000 });
const W = ctx.window;
const SCR = W.__SCR__, ORDER = W.__ORDER__, META = W.__META__, LAND = W.__LAND__;
fs.mkdirSync(path.join(root, 'mock'), { recursive: true });
fs.mkdirSync(path.join(root, 'src/wms/spec/generated'), { recursive: true });

// ---------------------------------------------------------------- routes
// Menu keys (v1.2 "nav") → console routes. Landing screen of a menu item = base route.
const NAV_ROUTE = {
  dash: '/dashboard', exec: '/dashboard/executive', 'water-network': '/wms', map: '/gis', consumers: '/consumers',
  live: '/scada', meters: '/meters', billing: '/billing', alarms: '/alarms', complaints: '/complaints',
  service: '/service-requests', assets: '/assets', wo: '/work-orders', nrw: '/water-balance', mnf: '/water-balance/mnf',
  loss: '/water-balance/loss-events', reports: '/reports', exports: '/exports', energy: '/energy', approvals: '/approvals',
  cfg: '/settings', uitext: '/settings/ui-text', lookups: '/settings/lookups', rules: '/settings/rules',
  thresholds: '/settings/thresholds', cfgexp: '/settings/config-export', projects: '/settings/projects',
  hier: '/settings/hierarchy', pacc: '/settings/project-access', cfields: '/settings/consumer-fields',
  users: '/settings/users', roles: '/settings/roles', toggles: '/settings/feature-toggles', review: '/settings/access-review',
  apprules: '/settings/approval-rules', session: '/settings/session-policy', support: '/settings/support-access',
  ntpl: '/settings/notification-templates', esc: '/settings/escalation', nlog: '/settings/notification-log',
  vendors: '/settings/meter-vendors', notices: '/settings/bill-notices', uploads: '/settings/gis-uploads',
  layers: '/settings/gis-layers', slas: '/settings/complaint-slas', wotypes: '/settings/work-order-types',
  audit: '/settings/audit-trail', syshealth: '/settings/system-health', openapi: '/settings/open-api',
  portal: '/settings/portal-content', recycle: '/settings/recycle-bin',
};
const MODULE = id => {
  if (/^WEB-M1-|^SHR-0?1$/.test(id)) return 'UAM';
  const m = id.match(/^WEB-M(\d)-/); if (m) return ['', 'UAM', 'STLM', 'AMI', 'GHM', 'WBN', 'ALN', 'ACW', 'DAP'][+m[1]];
  if (id.startsWith('WEB-CA-')) return 'CFG'; if (id.startsWith('WEB-EN-')) return 'ENA';
  if (id.startsWith('APP-') || id.startsWith('PTL-')) return 'DAP';
  if (id.startsWith('M2-')) return 'STLM';
  return 'SHR';
};
const slug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const used = new Set();
const uniq = r => { let x = r, i = 2; while (used.has(x)) x = r + '-' + i++; used.add(x); return x; };

function channelOf(s, id) {
  if (s.kind === 'auth') return 'auth';
  if (s.kind === 'sheet') return 'print';
  if (s.kind === 'portal' || id.startsWith('PTL-')) return 'portal';
  if (id.startsWith('APP-OP-')) return 'operator';
  if (id.startsWith('APP-CN-')) return 'consumer';
  return 'console';
}
function routeOf(s, id, ch) {
  if (id === 'WEB-M1-01') return uniq('/login');
  if (ch === 'auth') return uniq('/auth/' + slug(s.title));
  if (ch === 'print') return uniq('/print/' + id.toLowerCase());
  if (ch === 'portal') return uniq('/portal/' + (id === 'PTL-01' ? '' : slug(s.title))).replace(/\/$/, '') || '/portal';
  if (ch === 'operator') return uniq('/m/operator/' + id.slice(7).toLowerCase());
  if (ch === 'consumer') return uniq('/m/consumer/' + id.slice(7).toLowerCase());
  if (id === 'WEB-M1-11') return uniq('/profile');
  const base = NAV_ROUTE[s.nav] || '/x';
  if (LAND[s.nav] === id) return uniq(base);
  return uniq(base + '/' + id.toLowerCase());
}

const screens = [];
const content = {};
let order = 0;
for (const o of ORDER) {
  if (o.t === 'html') continue;
  order++;
  if (o.t === 'scr') {
    const s = SCR[o.page]; const id = o.page; const ch = channelOf(s, id);
    content[id] = { main: s.main, over: s.over || '', kind: s.kind, scope: s.scope || null, user: s.user || '' };
    screens.push({
      id, no: o.no, title: s.title, module: MODULE(id), channel: ch, kind: s.kind,
      phase: s.phase === 'MVP' ? 'MVP' : 'EXP', roles: s.roles, reqs: s.reqs, purpose: s.purpose,
      next: s.nxt || '', where: o.right.split(' · ').slice(1).join(' · '), nav: s.nav || '', side: s.side,
      chapter: +s.ch, chapterTitle: s.cht, route: routeOf(s, id, ch), source: 'v1.2', hasOverlay: !!s.over,
    });
  } else if (o.t === 'shot') {
    const p = META.pages.find(x => x.id === o.page);
    const id = 'M2-' + o.no;
    let route = p.route.replace('[id]', o.page === 'site' ? 'TW3' : o.page === 'plant' ? 'WTP' : o.page === 'site-detail' ? 'TW3' : o.page === 'builder' ? 'D-TW3' : 'x');
    if (o.page === 'dwg') route = '/settings/scada/diagrams/import-dwg';
    const q = new URLSearchParams();
    const op = o.o || {};
    if (op.tabs) for (const [k, v] of Object.entries(op.tabs)) q.set('tab.' + k, v);
    for (const k of ['ov', 'ovp', 'data', 'pst', 'mode', 'step', 'llg', 'conn']) if (op[k] !== undefined) q.set(k, String(op[k]));
    if (op.ghost) q.set('ghost', '1');
    const qs = q.toString();
    const chap = ORDER.slice(0, ORDER.indexOf(o)).filter(x => x.t === 'html').length;
    screens.push({
      id, no: o.no, title: o.label, module: 'STLM', channel: 'console', kind: 'm2',
      phase: /Proposed|DWG/.test(o.label) || o.page === 'dwg' ? 'Proposed' : (/EXP/.test(p.frames) ? 'EXP' : 'MVP'),
      roles: p.roles, reqs: p.reqs, purpose: p.notes || '', next: '', where: p.group + ' › ' + p.menu,
      nav: o.page, side: p.route.startsWith('/settings') ? 'settings' : 'main', chapter: chap, chapterTitle: '',
      route: route + (qs ? '?' + qs : ''), m2page: o.page, m2opts: op, v11: p.frames, api: p.api, cerbos: p.cerbos,
      file: p.file, comps: p.comps, source: 'v1.2 · Module 2 Final UI',
    });
  }
}
// chapter titles
const chapters = ORDER.filter(x => x.t === 'html').map(x => (x.h.match(/<h1>(.*?)<\/h1>/) || [])[1]).filter(Boolean);
for (const s of screens) if (!s.chapterTitle) s.chapterTitle = chapters[s.chapter - 1] || '';
fs.writeFileSync(path.join(root, 'mock/screens.json'), JSON.stringify({ version: 'v1.2 (10-12-2026)', total: screens.length, chapters, screens }, null, 1));
fs.writeFileSync(path.join(root, 'src/wms/spec/generated/scr-content.json'), JSON.stringify(content));
fs.writeFileSync(path.join(root, 'src/wms/spec/generated/m2-data.json'), JSON.stringify({
  META, ICONS: W.__ICONS__, IMG: W.__IMG__, NAVMAIN: W.__NAVMAIN__, NAVSET: W.__NAVSET__, LAND,
}));
fs.writeFileSync(path.join(root, 'src/wms/spec/generated/proto.js.txt'), scripts[2]);

// ---------------------------------------------------------------- kit CSS, scoped under .v12
const css = styles.join('\n');
let scoped = postcss([{
  postcssPlugin: 'scope-v12',
  Rule(rule) {
    if (rule.parent && rule.parent.type === 'atrule' && /keyframes/i.test(rule.parent.name)) return;
    if (rule.__done) return; rule.__done = true;
    rule.selectors = rule.selectors.map(sel => {
      const s = sel.trim();
      if (s === ':root' || s === '.dark' || s.startsWith('[data-theme') || s.startsWith('.dark ') === false && /^(\.dark|\[data-theme)/.test(s)) return s;
      if (/^(html|body)\b/.test(s)) return s.replace(/^(html,?\s*)?body/, '.v12').replace(/^html/, '.v12');
      if (/^body\./.test(s)) return null;
      if (s.startsWith('.dark ')) return '.dark .v12 ' + s.slice(6);
      return '.v12 ' + s;
    }).filter(Boolean);
    if (!rule.selectors.length) rule.remove();
  },
}]).process(css, { from: undefined }).css;
// Zero-specificity form reset so @medusajs/ui utility classes (e.g. primary button text colour) win.
scoped = scoped.replace(".v12 button,.v12 input,.v12 select,.v12 textarea{font:inherit;color:inherit}", ":where(.v12) :where(button,input,select,textarea){font:inherit;color:inherit}")
// Kit classes also apply inside Radix dialogs (Drawer, Prompt, FocusModal), which portal outside the .v12 root.
scoped = scoped.split('.v12 ').join(':is(.v12,[role=dialog],[role=alertdialog]) ')
fs.writeFileSync(path.join(root, "src/wms/spec/generated/kit.css"), scoped);
console.log('screens', screens.length, 'content', Object.keys(content).length, 'chapters', chapters.length, 'css', scoped.length);
