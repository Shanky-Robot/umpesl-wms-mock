// "Download PDF" for dashboards, analytics and report pages (TP-50: title, scope, period and IST time on every page).
// Uses the no-library writer in lib/pdf.ts; every export is written to the audit trail.
import { useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { pagePdf, saveBlob } from '../lib/pdf'
import { api } from '../lib/api'
import { useSession } from '../auth/session'
import { Icon } from './Icon'

/** Blocks read from a page: dashboard cards, analytics sections, KPI rows, cards, charts and tables. */
export const PDF_BLOCKS = '[data-pdf], .dcard, .kpis, .kt-row, .card, figure.wch, .dt, .sheet > section, table'

const txt = (e: Element | null | undefined) => (e?.textContent || '').replace(/\s+/g, ' ').trim()
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'export'

/** Builds the PDF for the page that holds `from` (nearest [data-screen-id] or .sheet). Returns the blob and file name. */
export async function exportPagePdf(from: HTMLElement, opts: { title?: string; scope?: string; period?: string; by?: string; blocks?: string; root?: string; orientation?: 'portrait' | 'landscape'; dataTo?: string; mask?: string; cover?: boolean } = {}) {
  const root = ((opts.root ? document.querySelector(opts.root) : null) || from.closest('.sheet') || from.closest('[data-screen-id]') || document.querySelector('[data-screen-id]') || document.body) as HTMLElement
  const sid = root.getAttribute('data-screen-id') || root.closest('[data-screen-id]')?.getAttribute('data-screen-id') || ''
  const title = opts.title || txt(root.querySelector('h1, .sh-hd b')) || document.title
  const subEl = root.querySelector('.ph .sub, .ph p, .sh-hd small')?.cloneNode(true) as HTMLElement | undefined; subEl?.querySelectorAll('button, .no-pdf').forEach(b => b.remove())
  const scope = opts.scope ?? txt(subEl).split(' · ').slice(0, 4).join(' · ').slice(0, 160)
  const blocks = opts.blocks || (root.querySelector('.dgrid') ? '.dcard' : PDF_BLOCKS)
  const d = new Date(); const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  const file = `${slug(title)}-${ymd}.pdf`
  const blob = await pagePdf(root, blocks, { title, scope, period: opts.period, by: opts.by, file, orientation: opts.orientation, dataTo: opts.dataTo, mask: opts.mask, cover: opts.cover })
  return { blob, file, title, sid }
}

export function PdfButton({ title, scope, period, blocks, root, label = 'Download PDF', size = 'small', variant = 'secondary', orientation, dataTo, mask, cover }: { title?: string; scope?: string; period?: string; blocks?: string; root?: string; label?: string; size?: 'small' | 'base'; variant?: 'secondary' | 'primary' | 'transparent' ; orientation?: 'portrait' | 'landscape'; dataTo?: string; mask?: string; cover?: boolean }) {
  const { perms, user } = useSession(); const [busy, setBusy] = useState(false)
  if (perms?.can_export === false) return null
  const run = async (ev: React.MouseEvent<HTMLButtonElement>) => {
    setBusy(true)
    try {
      const by = user ? `by ${(user as any).first_name ? `${(user as any).first_name} ${(user as any).last_name || ''}`.trim() : user.email} (${perms?.role || ''})` : undefined
      const r = await exportPagePdf(ev.currentTarget, { title, scope, period, by, blocks, root, orientation, dataTo, mask: mask ?? (perms?.personal_data ? undefined : 'Personal data masked for this role'), cover })
      ;(window as any).__lastPdf = r.blob
      const ok = saveBlob(r.file, r.blob)
      api('/admin/wms/audit/event', { method: 'POST', body: { action: 'export.pdf', entity: r.sid || 'page', detail: `${r.title} → ${r.file} (${Math.round(r.blob.size / 1024)} KB)`, record: r.sid } }).catch(() => {})
      toast.success(ok ? `PDF ready · ${r.file}` : 'PDF built', { description: `A4 ${orientation || 'landscape'} with title, scope${dataTo ? ', data date' : ''} and IST time on every page. Written to the audit trail. (Downloads are blocked inside the artifact viewer; use the HTML file.)` })
    } catch (e: any) { toast.error('Could not build the PDF', { description: String(e?.message || e) }) } finally { setBusy(false) }
  }
  return <Button size={size} variant={variant} onClick={run} isLoading={busy} data-testid="pdf-btn" className="no-pdf"><Icon name="picture_as_pdf" size={16} />{label}</Button>
}
