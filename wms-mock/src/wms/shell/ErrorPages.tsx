import { useNavigate } from 'react-router-dom'
export function Forbidden({ what }: { what?: string }) {
  const nav = useNavigate()
  return (<div className="pg" data-screen-id="SHR-10"><div className="ctr"><div className="p"><div className="emp" style={{ padding: 48 }}><b>403 · Access denied</b>
    <span>You don’t have permission to open {what || 'this page'} with your role or scope. Ask your Project Admin for access.</span>
    <button className="btn btn-secondary" onClick={() => nav('/dashboard')}>Go to dashboard</button></div></div></div></div>)
}
export function NotFound() {
  const nav = useNavigate()
  return (<div className="pg" data-screen-id="SHR-10"><div className="ctr"><div className="p"><div className="emp" style={{ padding: 48 }}><b>404 · Page not found</b>
    <span>The link may be old, or the record was moved to the recycle bin.</span><button className="btn btn-secondary" onClick={() => nav('/dashboard')}>Go to dashboard</button></div></div></div></div>)
}
