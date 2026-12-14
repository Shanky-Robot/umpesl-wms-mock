// v1.4 §3.2 · Basemap picker shared by the Model map, GIS map and Digital Twin maps (look of Voltas-main BasemapPicker.js:
// a small drawn preview per style, no screenshots, no requests). The choice and the label language are one demo-wide setting.
import { useEffect, useRef, useState } from 'react'
import type { Map as MLMap } from 'maplibre-gl'
import { useV12, setV12 } from '@mock/v12'
import { BASEMAPS, installStreets, setStreets, type Basemap } from './streets'

const PREV: Record<Basemap, { bg: string; road: string; caseC: string; park: string; water: string }> = {
  osm: { bg: '#f2efe9', road: '#ffffff', caseC: '#cfcac4', park: '#d8ecc9', water: '#aad3df' },
  mains: { bg: '#f2efe9', road: '#ffffff', caseC: '#d6d3cf', park: '#f2efe9', water: '#f2efe9' },
  none: { bg: '#f4f4f5', road: '#f4f4f5', caseC: '#f4f4f5', park: '#f4f4f5', water: '#f4f4f5' },
  online: { bg: '#f2efe9', road: '#fcd6a4', caseC: '#e3a26f', park: '#c8facc', water: '#aad3df' },
}
function Thumb({ k }: { k: Basemap }) {
  const p = PREV[k]
  return <svg viewBox="0 0 72 48" width="72" height="48" aria-hidden="true" style={{ borderRadius: 6, display: 'block' }}>
    <rect width="72" height="48" fill={p.bg} /><rect x="44" y="4" width="22" height="14" rx="2" fill={p.park} /><path d="M0 40 Q20 34 30 44 L30 48 L0 48Z" fill={p.water} />
    <path d="M0 22 L72 26 M28 0 L34 48" stroke={p.caseC} strokeWidth="6" fill="none" /><path d="M0 22 L72 26 M28 0 L34 48" stroke={p.road} strokeWidth="4" fill="none" />
    <polyline points="6,38 22,30 34,31 46,18 64,12" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" />
    {k === 'online' && <text x="36" y="46" fontSize="7" textAnchor="middle" fill="#9a3412">internet</text>}
  </svg>
}

/** Adds the streets to `map` once it is ready and keeps them in step with the shared choice. */
export function useStreets(map: MLMap | null, ready: boolean, town: string, mains: any, beforeId?: string) {
  const v = useV12(); const [streets, setS] = useState<any>(null); const inst = useRef(new WeakMap<MLMap, string>())
  useEffect(() => {
    if (!map || !ready) return
    const dark = document.documentElement.classList.contains('dark')
    if (inst.current.get(map) !== town) { inst.current.set(map, town); installStreets(map, { town, mode: v.basemap, lang: v.street_lang, dark, online: v.osm_online, mains, beforeId }).then(setS) }
    else setStreets(map, { mode: v.basemap, lang: v.street_lang, online: v.osm_online })
  }, [map, ready, town, v.basemap, v.street_lang, v.osm_online, mains])
  return streets
}

export function BasemapPicker({ streets, compact }: { streets?: any; compact?: boolean }) {
  const v = useV12(); const [open, setOpen] = useState(false)
  const hasHindi = !!streets?.roads?.features?.some((f: any) => f.properties.h) || !!streets?.places?.features?.some((f: any) => f.properties.h)
  const opts = BASEMAPS.filter(b => b.key !== 'online' || v.osm_online)
  const cur = v.basemap === 'online' && !v.osm_online ? 'osm' : v.basemap
  return <div className="bm-pick" data-testid="basemap-picker">
    <button type="button" className="btn btn-secondary bm-btn" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen(!open)} title="Basemap">
      <Thumb k={cur} />{!compact && <span>{BASEMAPS.find(b => b.key === cur)?.label}</span>}
    </button>
    {open && <div className="bm-pop" role="listbox" aria-label="Basemap">
      {opts.map(b => <button key={b.key} role="option" aria-selected={cur === b.key} className={'bm-opt' + (cur === b.key ? ' on' : '')} data-basemap={b.key} onClick={() => { setV12({ basemap: b.key }); setOpen(false) }}>
        <Thumb k={b.key} /><span><b>{b.label}</b><small>{b.note}</small></span></button>)}
      {!v.osm_online && <div className="txt s bm-note">Online OpenStreetMap tiles are Proposed and off (Demo controls › “Online OpenStreetMap tiles”).</div>}
      <div className="bm-lang" role="group" aria-label="Street name language">
        <span className="txt s">Street names</span>
        <div className="seg"><button className={v.street_lang === 'en' ? 'on' : ''} aria-pressed={v.street_lang === 'en'} onClick={() => setV12({ street_lang: 'en' })}>English</button>
          <button className={v.street_lang === 'hi' ? 'on' : ''} aria-pressed={v.street_lang === 'hi'} onClick={() => setV12({ street_lang: 'hi' })} disabled={!hasHindi} title={hasHindi ? '' : 'OpenStreetMap has no Hindi names in this town yet'}>हिन्दी</button></div>
        {!hasHindi && <small className="txt s">No Hindi names in OpenStreetMap for this town yet; English is shown.</small>}
      </div>
    </div>}
  </div>
}
