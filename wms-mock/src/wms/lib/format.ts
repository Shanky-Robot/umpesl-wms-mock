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
