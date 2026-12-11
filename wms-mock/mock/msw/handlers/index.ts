import { authHandlers } from './auth'
import { meHandlers } from './me'
import { governanceHandlers } from './governance'
import { demoHandlers } from './demo'
import { uamHandlers } from './uam'
import { tenancyHandlers } from './tenancy'
import { scadaHandlers } from './scada'
import { amiHandlers } from './ami'
export const handlers = [...authHandlers, ...meHandlers, ...governanceHandlers, ...demoHandlers, ...uamHandlers, ...tenancyHandlers, ...scadaHandlers, ...amiHandlers]
