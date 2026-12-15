import { useSession } from '../auth/session'
import { useNavigate } from 'react-router-dom'
export function Forbidden({ what }: { what?: string }) {
  // R-25: say what is blocked, for which role, and give a way back.
  const nav = useNavigate(); const { user } = useSession()
  return (<div className="pg" data-screen-id="SHR-10"><div className="ctr"><div className="p"><div className="emp" style={{ padding: 48 }}><b>You can’t open {what || 'this page'}</b>
    <span>Your role{user ? ` (${ROLE_LABEL[user.role] || user.role})` : ''} or your area does not include it. If you need it for your work, ask your Project Admin to change your access. <small className="subtle">Error 403 · Access denied</small></span>
    <span style={{ display: 'flex', gap: 8, justifyContent: 'center' }}><button className="btn btn-secondary" onClick={() => history.length > 1 ? nav(-1) : nav('/dashboard')}>Go back</button><button className="btn btn-secondary" onClick={() => nav('/dashboard')}>Go to dashboard</button></span></div></div></div></div>)
}
const ROLE_LABEL: Record<string, string> = { SA: 'Super Admin', PA: 'Project Admin', MG: 'Management', DE: 'Design Engineer', UA: 'ULB Admin', CR: 'Control Room', FE: 'Field Engineer', VW: 'Viewer', SUP: 'Cidroy support' }
export function NotFound() {
  const nav = useNavigate()
  return (<div className="pg" data-screen-id="SHR-10"><div className="ctr"><div className="p"><div className="emp" style={{ padding: 48 }}><b>404 · Page not found</b>
    <span>The link may be old, or the record was moved to the recycle bin.</span><button className="btn btn-secondary" onClick={() => nav('/dashboard')}>Go to dashboard</button></div></div></div></div>)
}
