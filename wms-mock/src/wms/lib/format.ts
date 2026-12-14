// Indian formats: DD-MM-YYYY, 24-hour IST, ₹ with Indian grouping, lakh / crore.
const TZ = 'Asia/Kolkata'
const parts = (d: Date) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d).map(p => [p.type, p.value]))
export const fmtDate = (x: string | number | Date) => { const p = parts(new Date(x)); return `${p.day}-${p.month}-${p.year}` }
export const fmtTime = (x: string | number | Date) => { const p = parts(new Date(x)); return `${p.hour === '24' ? '00' : p.hour}:${p.minute}` }
export const fmtDateTime = (x: string | number | Date) => `${fmtDate(x)} ${fmtTime(x)} IST`
/** Missing values (null, e.g. NRW "Awaiting meter data") show as a dash, never 0. */
export const fmtNum = (n: number | null | undefined, dec = 0) => n === null || n === undefined || Number.isNaN(n) ? '—' : n.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec })
export const fmtINR = (n: number, dec = 0) => '₹ ' + fmtNum(n, dec)
export const fmtLakhCrore = (n: number) => n >= 1e7 ? `₹ ${(n / 1e7).toFixed(2)} cr` : n >= 1e5 ? `₹ ${(n / 1e5).toFixed(2)} lakh` : fmtINR(n)
export const ago = (ms: number) => ms < 60e3 ? `${Math.round(ms / 1e3)} s ago` : ms < 3600e3 ? `${Math.round(ms / 6e4)} min ago` : `${(ms / 3600e3).toFixed(1)} h ago`

const MON: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' }
/** BA prompt v1.6 §3: dates as DD-MM-YYYY. Rewrites "07 Dec 2026" and "01–07 Dec 2026" in text or HTML from the v1.2 content. */
export const ddmmyyyyText = (s: string) => s
  .replace(/\b(\d{1,2})\s*[–-]\s*(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/g, (_, a, b, m, y) => `${a.padStart(2, '0')}-${MON[m]}-${y} – ${b.padStart(2, '0')}-${MON[m]}-${y}`)
  .replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/g, (_, d, m, y) => `${d.padStart(2, '0')}-${MON[m]}-${y}`)
