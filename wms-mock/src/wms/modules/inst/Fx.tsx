// ⓘ formula tooltip (BA prompt v1.1 §8.4, §10): formula ID, what it does, its settings and the PRD 16.4 worked example.
import { useState } from 'react'
import reqs from '../../spec/generated/reqs.json'
export const FORMULAS: Record<string, { id: string; title: string; what: string; settings: string; example: string; reqs: string; edge: string }> = Object.fromEntries((reqs as any).formulas.map((f: any) => [f.id, f]))
export function Fx({ id, note }: { id: string; note?: string }) {
  const [open, setOpen] = useState(false); const f = FORMULAS[id]; if (!f) return null
  return <span className="fx" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
    <button type="button" className="fx-b" aria-label={`Formula ${id}: ${f.title}`} aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)} data-testid={'fx-' + id}>ⓘ</button>
    {open && <span className="fx-pop" role="tooltip"><b>{id} · {f.title}</b><span>{f.what}</span>{f.settings && <span><i>Settings:</i> {f.settings}</span>}{f.example && <span><i>Worked example (PRD 16.4):</i> {f.example}</span>}{note && <span><i>Here:</i> {note}</span>}<small>{f.reqs}</small></span>}
  </span>
}
