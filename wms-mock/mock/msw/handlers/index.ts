import { authHandlers } from './auth'
import { meHandlers } from './me'
import { governanceHandlers } from './governance'
import { demoHandlers } from './demo'
export const handlers = [...authHandlers, ...meHandlers, ...governanceHandlers, ...demoHandlers]
