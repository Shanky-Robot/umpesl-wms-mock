// BA prompt v1.5 §2: WCAG contrast of the text/background pairs the screens use, in light and dark.
//   node scripts/v15/check-contrast.mjs        → prints a table, exits 1 if a pair is below its target
// Values come from the generated kit (src/wms/spec/generated/kit.css) overlaid with src/wms/theme/tokens.css, the same
// order the app loads them. Body text needs 4.5:1; placeholder, muted helper text and large/UI text need 3:1.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
/** File text without comments and without @media print blocks (print is forced light on purpose). */
function read(f) {
  let css = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  for (let i = css.search(/@media\s+print/); i >= 0; i = css.search(/@media\s+print/)) {
    let j = css.indexOf('{', i), depth = 0
    for (; j < css.length; j++) { if (css[j] === '{') depth++; if (css[j] === '}' && --depth === 0) break }
    css = css.slice(0, i) + css.slice(j + 1)
  }
  return css
}

/** Collect `--name: value` from blocks whose selector is light (:root …) or dark (.dark …), in file order. */
function vars(css) {
  const out = { light: {}, dark: {} }
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim(); if (/@media\s+print/.test(sel)) continue
    const mode = /(^|[\s,])\.dark\b|data-theme="dark"/.test(sel) ? 'dark' : /:root|^html\b/.test(sel) ? 'light' : null
    if (!mode) continue
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[mode][d[1]] = d[2].trim()
  }
  return out
}
const kit = vars(read('src/wms/spec/generated/kit.css')), tok = vars(read('src/wms/theme/tokens.css'))
const theme = { light: { ...kit.light, ...tok.light }, dark: { ...kit.light, ...tok.light, ...kit.dark, ...tok.dark } }

function color(v, t, depth = 0) {
  if (!v || depth > 6) return null
  const ref = v.match(/^var\((--[\w-]+)(?:,\s*(.+))?\)$/); if (ref) return color(theme[t][ref[1]] ?? ref[2], t, depth + 1)
  let m = v.match(/^#([0-9a-f]{3,8})$/i)
  if (m) { let h = m[1]; if (h.length <= 4) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1) }
  m = v.match(/^rgba?\(([^)]+)\)$/i); if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1] }
  if (v === 'white' || v === '#fff') return [255, 255, 255, 1]
  return null
}
const over = (fg, bg) => fg[3] >= 1 ? fg : [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1)
const lum = c => { const [r, g, b] = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

// [what, text var, background var, minimum]
const PAIRS = [
  ['Body text on page', '--fg-base', '--bg-base', 4.5], ['Body text on panels', '--fg-base', '--bg-subtle', 4.5], ['Sub text on page', '--fg-subtle', '--bg-base', 4.5],
  ['Sub text on panels', '--fg-subtle', '--bg-subtle', 4.5], ['Muted text on page', '--fg-muted', '--bg-base', 3], ['Placeholder in fields', '--fg-placeholder', '--bg-component', 3],
  ['Field text', '--fg-base', '--bg-component', 4.5], ['Primary button', '--fg-on-color', '--button-inverted', 4.5], ['Error text', '--fg-error', '--bg-base', 4.5],
  ['Link / interactive', '--fg-interactive', '--bg-base', 4.5],
  ['Tag green', '--tag-green-text', '--tag-green-bg', 4.5], ['Tag red', '--tag-red-text', '--tag-red-bg', 4.5], ['Tag orange', '--tag-orange-text', '--tag-orange-bg', 4.5], ['Tag blue', '--tag-blue-text', '--tag-blue-bg', 4.5],
  ['Badge text', '--fg-subtle', '--bg-component-hover', 4.5],
]
let fails = 0; const rows = []
for (const t of ['light', 'dark']) for (const [what, f, b, min] of PAIRS) {
  const page = color('var(--bg-base)', t); const bg0 = color(`var(${b})`, t); const bg = bg0 && page ? over(bg0, page) : bg0; const fg0 = color(`var(${f})`, t)
  if (!bg || !fg0) { rows.push([t, what, '—', 'missing ' + (!bg ? b : f), min]); continue }
  const r = ratio(over(fg0, bg), bg); const ok = r >= min; if (!ok) fails++
  rows.push([t, what, r.toFixed(2), ok ? 'pass' : 'FAIL', min])
}
for (const r of rows) console.log(`${r[0].padEnd(6)} ${r[1].padEnd(24)} ${String(r[2]).padStart(6)}:1  (min ${r[4]})  ${r[3]}`)
console.log(`\ncheck-contrast: ${rows.length - fails}/${rows.length} pairs meet their target`)
if (process.argv.includes('--json')) fs.writeFileSync(path.join(ROOT, 'tests/out/contrast-v15.json'), JSON.stringify(rows, null, 1))
process.exit(fails ? 1 : 0)
