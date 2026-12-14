// Copies the single-file build (dist-file/index.html) to dist/UMPESL_WMS_Mock_v1.2.html (BA prompt v1.2 §15).
import fs from 'node:fs'
const src = 'dist-file/index.html', dst = process.argv[2] || 'dist/UMPESL_WMS_Mock_v1.2.html'
if (!fs.existsSync(src)) { console.error('missing ' + src); process.exit(1) }
fs.mkdirSync('dist', { recursive: true }); fs.copyFileSync(src, dst)
console.log(`${dst} · ${(fs.statSync(dst).size / 1048576).toFixed(1)} MB`)
