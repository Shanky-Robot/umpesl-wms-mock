// v1.4 §5.6, V14-Q4 · Model downloads (tables, results, run .inp, EPANET report): Design Engineer, Project Admin and Super Admin
// only (default of V14-Q4), and every download writes an audit entry (POST /admin/wms/audit/event).
import { toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { download } from '../../spec/interactions'
export const DOWNLOAD_ROLES = ['DE', 'PA', 'SA']
export const canDownload = (role?: string) => !!role && DOWNLOAD_ROLES.includes(role)
export const NO_DOWNLOAD = 'Model downloads are for Design Engineer, Project Admin and Super Admin (V14-Q4, assumed).'
export function csvOf(header: string[], rows: (string | number | null | undefined)[][]) { const q = (v: any) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }; return [header, ...rows].map(r => r.map(q).join(',')).join('\n') }
export function xlsOf(name: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const cell = (v: any) => `<Cell><Data ss:Type="${typeof v === 'number' && Number.isFinite(v) ? 'Number' : 'String'}">${esc(v)}</Data></Cell>`
  return `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="${esc(name.slice(0, 30))}"><Table><Row>${header.map(cell).join('')}</Row>${rows.map(r => `<Row>${r.map(cell).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`
}
/** Download a file and audit it. */
export async function auditedDownload(role: string | undefined, file: string, text: string, type: string, detail: string, record?: string) {
  if (!canDownload(role)) { toast.error('Not allowed', { description: NO_DOWNLOAD }); return }
  download(file, text, type)
  await api('/admin/wms/audit/event', { method: 'POST', body: { action: 'model.download', entity: 'hydraulic_model', detail: `${file} · ${detail}`, record } }).catch(() => {})
  toast.success('Downloaded', { description: `${file} · recorded in the audit trail` })
}
/** Audit a download that is not a file the page writes (the printable PDF report). */
export function auditPrint(detail: string, record?: string) { return api('/admin/wms/audit/event', { method: 'POST', body: { action: 'model.download', entity: 'hydraulic_model', detail, record } }).catch(() => {}) }
