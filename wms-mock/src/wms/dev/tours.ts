// Guided tours (driver.js, MIT) for the 5 most important flows. Steps point at stable shell elements.
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
const TOURS: Record<string, { el?: string; title: string; text: string }[]> = {
  signin: [{ title: 'Sign-in', text: 'Staff sign in with email and password, then a two-factor code for SA, PA, MG, DE, UA, CR and SUP. Demo log-ins are listed below the form.' }, { el: '[aria-label="Flow runner"]', title: 'Flow runner', text: 'Use Next to walk through the sign-in screens in order.' }],
  onboarding: [{ el: '.sb', title: 'Settings menu', text: 'Super Admin creates a project from Settings › Project › Projects. The wizard has 9 steps ending in go-live checks.' }, { el: '[aria-label="Flow runner"]', title: 'Steps', text: 'Next opens each onboarding step: details, levels, hierarchy, logos, users, files and sources, review and go-live.' }],
  pid: [{ el: '.sb', title: 'SCADA set-up', text: 'Diagrams live under Settings › SCADA set-up. The builder is a full-screen editor with palette, canvas and properties.' }, { el: '[aria-label="Flow runner"]', title: 'Build → check → publish', text: 'Drag instruments, connect pipes, bind tags, run checks (unbound, 150-value limit, no control elements) and publish a version.' }],
  control: [{ el: '[data-testid="scope"]', title: 'Scope', text: 'Circle · ULB · DMA filters every list, map and KPI.' }, { el: '[data-testid="bell"]', title: 'Notifications', text: 'P1 alarms, approvals and SLA breaches arrive here.' }, { el: '.sb', title: 'Main menu', text: 'Live SCADA, Alarms and Water balance are the control room’s daily pages. There are no start/stop or set-point buttons anywhere (SEC-01).' }],
  billing: [{ el: '.sb', title: 'Meters and billing', text: 'Tariffs, billing cycle (close, compute, review held, issue), bills and payments. Tariff changes go through maker-checker.' }, { el: '[aria-label="Flow runner"]', title: 'Cycle', text: 'Next walks the monthly cycle to the bilingual bill PDF and manual payment entry.' }],
}
export function startTour(id: string) {
  const steps = (TOURS[id] || []).map(s => ({ element: s.el, popover: { title: s.title, description: s.text } }))
  if (!steps.length) return
  try { driver({ showProgress: true, steps: steps.filter(s => !s.element || document.querySelector(s.element)) as any }).drive() } catch { /* ignore */ }
}
