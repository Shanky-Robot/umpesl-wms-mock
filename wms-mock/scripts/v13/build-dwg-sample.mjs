// Builds the DWG import sample (Etawah P&ID, DWG R0 01.12.2025) for the mock: the drawing is parsed once with the
// vendored LibreDWG reader and stored slimmed and scrubbed (no e-mail, phone numbers or drafter initials), so the
// raw DWG is never bundled. Usage: node scripts/v13/build-dwg-sample.mjs "<path to Etawah P&ID_SKU_02122025.dwg>"
import fs from 'node:fs'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import path from 'node:path'
const src = process.argv[2]; if (!src) throw new Error('pass the DWG path')
const V = path.resolve('src/wms/modules/v13/dwg')
const api = await import(path.join(V, 'vendor/api.js'))
const b64 = fs.readFileSync(path.join(V, 'vendor/wasm-gz.ts'), 'utf8').match(/'([^']+)'/)[1]
const m = await api.createModule({ wasmBinary: zlib.gunzipSync(Buffer.from(b64, 'base64')), print: () => {}, printErr: () => {} })
const L = api.LibreDwg.createByWasmInstance(m); const bytes = fs.readFileSync(src); const t0 = Date.now()
const d = L.dwg_read_data(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), api.Dwg_File_Type.DWG); const raw = L.convert(d); L.dwg_free(d)
const { slimFromConverted, findSheets, detect } = await import(path.join(V, 'dwg.ts'))
const db = slimFromConverted(raw, { file: 'Etawah P&ID R0 01.12.2025.dwg', size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), version: bytes.subarray(0, 6).toString(), parseMs: Date.now() - t0, sample: true })
const r1 = x => Math.round(x * 10) / 10
const json = JSON.stringify(db, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? r1(v) : v)
const leaks = json.match(/[\w.+-]+@[\w-]+\.[\w.]+|(?<!\d)[6-9]\d{9}(?!\d)/g); if (leaks) throw new Error('personal data left: ' + leaks.join(', '))
fs.writeFileSync(path.join(V, 'sample-etawah.json'), json)
const sh = findSheets(db); const det = detect(db, sh[0])
console.log('sample', (json.length / 1e3).toFixed(0), 'kB ·', db.ents.length, 'entities ·', sh.length, 'sheet(s):', sh.map(s => s.title + ' ' + s.dwgno + ' ' + s.rev).join(' | '), '· items', det.items.length)
