// Shared page states (SHR-13): loading, empty, error, no permission — forced from Demo controls.
import { useUi } from '../lib/ui-state'
export function StateView({ title }: { title: string }) {
  const { pageState } = useUi()
  return (<div className="pg"><div className="ctr"><div className="p"><div className="ph"><div><h1>{title}</h1></div></div>
    {pageState === 'loading' && <div aria-busy="true" aria-label="Loading">{[60, 100, 85, 70, 100, 40].map((w, i) => <span key={i} className="skl" style={{ width: w + '%' }} />)}</div>}
    {pageState === 'empty' && <div className="emp"><b>Nothing here yet</b><span>Records appear here once they are created.</span></div>}
    {pageState === 'error' && <><div className="ban err">Couldn’t load this page. The last data shown was at 10:42. Try again in a few minutes.</div><div className="emp"><b>Something went wrong</b><span>Request ID 7f3c2a1e · the error has been logged.</span></div></>}
    {pageState === 'noperm' && <div className="emp"><b>Access denied</b><span>You don’t have permission to view {title}. Ask your Project Admin for access.</span></div>}
  </div></div></div>)
}
