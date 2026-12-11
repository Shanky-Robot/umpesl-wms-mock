// Screen-specific actions for v1.2 content screens: key "<SCREEN-ID>|<button label>".
// Grows with each increment; anything not listed falls back to the generic rules in interactions.ts.
import type { ActionFn } from './interactions'
import { byId } from './registry'
const go = (id: string): ActionFn => ctx => ctx.navigate(byId.get(id)!.route)
export const ACTIONS: Record<string, ActionFn> = {
  'WEB-M8-01|Share': ctx => { try { navigator.clipboard?.writeText(location.href) } catch { /* clipboard blocked */ } ctx.toast('Share link copied', 'success', 'Link opens the same view and scope; expires in 7 days.') },
  'WEB-M6-01|Rules': go('WEB-M6-03'),
  'WEB-M6-01|Acknowledge selected': ctx => ctx.readOnly ? ctx.toast('Field Engineers and viewers can see alarms but not acknowledge them', 'warning') : ctx.navigate(byId.get('WEB-M6-02')!.route),
}
