import { authHandlers } from './auth'
import { meHandlers } from './me'
import { governanceHandlers } from './governance'
import { demoHandlers } from './demo'
import { uamHandlers } from './uam'
import { tenancyHandlers } from './tenancy'
export const handlers = [...authHandlers, ...meHandlers, ...governanceHandlers, ...demoHandlers, ...uamHandlers, ...tenancyHandlers]
