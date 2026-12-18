import { http } from 'msw'
import { getDB, persist } from '../../db'
import { sendError } from '../util'
import { authHandlers } from './auth'
import { platformHandlers } from './platform'
import { dashHandlers } from './dash'
import { searchHandlers } from './search'
import { v16UamHandlers } from './v16uam'
import { v16AmiHandlers } from './v16ami'
import { v16OpsHandlers } from './v16ops'
import { gisFileHandlers } from './gisFiles'
import { meHandlers } from './me'
import { governanceHandlers } from './governance'
import { demoHandlers } from './demo'
import { uamHandlers } from './uam'
import { tenancyHandlers } from './tenancy'
import { scadaHandlers } from './scada'
import { amiHandlers } from './ami'
import { opsHandlers } from './ops'
import { acwHandlers } from './acw'
import { dapHandlers } from './dap'
import { cfgHandlers } from './cfg'
import { appHandlers } from './app'
import { consumerHandlers } from './consumer'
import { masterHandlers } from './master'
import { iwaHandlers } from './iwa'
import { auditHandlers } from './audit'
import { simHandlers, modelVersionHandlers } from './sim'
import { analyticsHandlers } from './analytics'
import { wrapForAudit } from '../../audit-trail'
import { currentUser } from '../util'
// BA prompt v1.6 §5.5: Demo controls › "Inject error on next call" answers the next /admin call with 500 INTERNAL_ERROR
// in the SRS 6.2 shape (with a requestId the page shows), then switches itself off.
const injectHandler = http.all('*/admin/*', () => { const f = getDB().flags as any; if (!f.inject_error) return undefined
  f.inject_error = false; persist(); return sendError('INTERNAL_ERROR', 'Something went wrong on our side (injected by Demo controls). Try again.', { injected: true }) })
export const handlers = [injectHandler, ...auditHandlers, ...platformHandlers, ...authHandlers, ...meHandlers, ...governanceHandlers, ...demoHandlers, ...uamHandlers, ...tenancyHandlers, ...scadaHandlers, ...amiHandlers, ...opsHandlers, ...acwHandlers, ...dapHandlers, ...cfgHandlers, ...appHandlers, ...consumerHandlers, ...masterHandlers, ...iwaHandlers, ...simHandlers, ...modelVersionHandlers, ...dashHandlers, ...searchHandlers, ...v16UamHandlers, ...v16AmiHandlers, ...v16OpsHandlers, ...gisFileHandlers, ...analyticsHandlers]

// v1.3 §6: every mutation is written to the audit trail (handlers' own entries are enriched, others get a generic one).
wrapForAudit(handlers, r => currentUser(r) as any)
