// Inbox: my pending approvals and unread notifications (cortex "Inbox" item).
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { fmtDateTime } from '../lib/format'
export function InboxPage() {
  const [a, setA] = useState<any[]>([]); const [n, setN] = useState<any[]>([]); const nav = useNavigate()
  useEffect(() => { api('/admin/me/pending-approvals').then(r => setA(r.data)).catch(() => {}); api('/admin/wms/notifications').then(r => setN(r.data)).catch(() => {}) }, [])
  return (<div className="pg" data-screen-id="SHR-05"><div className="ctr"><div className="p"><div className="ph"><div><h1>Inbox</h1><div className="sub">Approvals waiting for you and recent notifications</div></div></div>
    <h2 className="h">Waiting for your approval ({a.length})</h2>
    <div className="dt"><table className="t"><thead><tr><th>Request</th><th>Change</th><th>Maker</th><th>Raised</th></tr></thead><tbody>
      {a.length === 0 && <tr><td colSpan={4}>Nothing waiting for you.</td></tr>}
      {a.map(x => <tr key={x.id} className="cl" tabIndex={0} onClick={() => nav('/approvals')} onKeyDown={e => e.key === 'Enter' && nav('/approvals')}><td>{x.id}</td><td>{x.title}</td><td>{x.maker_name}</td><td>{fmtDateTime(x.created_at)}</td></tr>)}</tbody></table></div>
    <h2 className="h" style={{ marginTop: 16 }}>Notifications</h2>
    <div className="dt"><table className="t"><thead><tr><th>When</th><th>Type</th><th>Title</th><th>Detail</th></tr></thead><tbody>
      {n.map(x => <tr key={x.id} className="cl" tabIndex={0} onClick={() => x.link && nav(x.link)} onKeyDown={e => e.key === 'Enter' && x.link && nav(x.link)}><td>{fmtDateTime(x.at)}</td><td><span className={'bdg ' + (x.kind === 'alarm' ? 'b-red' : x.kind === 'approval' ? 'b-blue' : 'b-grey')}>{x.kind}</span></td><td>{x.read ? x.title : <b>{x.title}</b>}</td><td>{x.body}</td></tr>)}</tbody></table></div>
  </div></div></div>)
}
