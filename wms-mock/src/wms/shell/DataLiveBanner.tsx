// M1-19: a local body whose data-live flag is off can be viewed for testing; alarms, notifications and KPIs do not run yet.
import { useSession } from '../auth/session'
import { ulbDataLive } from '@mock/projects'
import { getDB } from '@mock/db'
import { useLevels } from '../lib/levels'
export function DataLiveBanner() {
  const { scope } = useSession(); const { L } = useLevels()
  if (!scope.ulb || ulbDataLive(scope.ulb)) return null
  const n = getDB().org.find(x => x.id === scope.ulb)
  return <div className="ban warn" role="status" data-testid="data-live-banner" style={{ margin: '8px 24px 0' }}><b>{n?.name}: data not live yet.</b> This {L('ulb')} has not passed its go-live checklist (M1-19, 14.6). Screens show set-up and test data; alarms, notifications and KPIs do not run until the data-live flag is on.</div>
}
