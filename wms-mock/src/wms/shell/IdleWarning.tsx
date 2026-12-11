// Idle warning (SHR-09, CA-05/TP-03): demo timeout set in Demo controls (default 10 min; set 30 s to demo).
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDB } from '@mock/db'
import { useSession } from '../auth/session'
export function IdleWarning() {
  const [left, setLeft] = useState<number | null>(null); const last = useRef(Date.now()); const { signOut } = useSession(); const nav = useNavigate()
  useEffect(() => {
    const bump = () => { if (left === null) last.current = Date.now() }
    const evs = ['mousemove', 'keydown', 'click', 'scroll']; evs.forEach(e => window.addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => { const lim = getDB().flags.idle_timeout_s * 1000; const idle = Date.now() - last.current
      if (idle > lim) { const rem = 60 - Math.floor((idle - lim) / 1000); if (rem <= 0) { setLeft(null); signOut().then(() => nav('/login?reason=idle')) } else setLeft(rem) } }, 1000)
    return () => { clearInterval(t); evs.forEach(e => window.removeEventListener(e, bump)) }
  }, [left])
  if (left === null) return null
  return (<div className="ov" role="alertdialog" aria-modal="true" aria-labelledby="idle-t" data-screen-id="SHR-09"><div className="dim" /><div className="prm"><div className="pb"><b id="idle-t">You will be signed out soon</b><p>You have been inactive. For security you will be signed out in 0:{String(left).padStart(2, '0')} unless you continue.</p></div>
    <div className="of" style={{ border: 0 }}><button className="btn btn-secondary" onClick={() => { setLeft(null); signOut().then(() => nav('/login')) }}>Sign out</button><button className="btn btn-primary" autoFocus onClick={() => { last.current = Date.now(); setLeft(null) }}>Stay signed in</button></div></div></div>)
}
