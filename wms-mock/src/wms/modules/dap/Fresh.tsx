// Feedback 15-12 item 3 (D-115): one freshness line per dashboard instead of "Data up to" on every card.
// Times use the demo clock (mock now()). SCADA data: "Live · updated just now" while fresh, "Updated 12 min ago" once older than 5 min.
// Smart-meter data comes as a daily batch, so it always shows its age. Exact IST times are on hover.
import { useEffect, useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { ArrowPath } from '@medusajs/icons'
import { fmtDateTime } from '../../lib/format'
import { now as mockNow } from '@mock/db'

export function ago(iso: string | null | undefined, now = mockNow()) {
  if (!iso) return '—'
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60); if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}

export function Freshness({ at, meterAt, loading, onRefresh }: { at?: string | null; meterAt?: string | null; loading?: boolean; onRefresh?: () => void }) {
  const [now, setNow] = useState(mockNow()); const [asked, setAsked] = useState(false)
  useEffect(() => { const t = setInterval(() => setNow(mockNow()), 30000); return () => clearInterval(t) }, [])
  useEffect(() => { if (asked && !loading) { setAsked(false); setNow(mockNow()); toast.success('Dashboard refreshed', { description: 'Latest values fetched from SCADA and the smart-meter batch.' }) } }, [asked, loading])
  const live = !!at && now - new Date(at).getTime() < 5 * 60000
  const title = [at && `SCADA data up to ${fmtDateTime(at)}`, meterAt && `Smart-meter data up to ${fmtDateTime(meterAt)} (daily batch)`].filter(Boolean).join(' · ')
  return <span className="fresh" data-testid="freshness">
    <span title={title} tabIndex={0} className="fresh-t"><span className={'dot' + (live ? '' : ' old')} aria-hidden />{live ? <>Live · updated {ago(at, now)}</> : <>Updated {ago(at, now)}</>}{meterAt && <span className="txt-mute"> · smart meters {ago(meterAt, now).replace(' ago', ' old')}</span>}</span>
    {onRefresh && <Button size="small" variant="transparent" isLoading={asked && loading} onClick={() => { setAsked(true); onRefresh() }} data-testid="refresh-now"><ArrowPath /> Refresh now</Button>}
  </span>
}
