// Screens re-implemented as data-driven React pages (replacing the v1.2 content render). Grows per increment.
import type { ComponentType } from 'react'
import type { Screen } from '../spec/registry'
import { Approvals } from './uam/Approvals'
import { Users } from './uam/Users'
import { Audit } from './uam/Audit'
import { Consumers } from './uam/Consumers'
import { Roles } from './uam/Roles'
import { Profile } from './uam/Profile'
import { Projects, Onboarding } from './tenancy/Onboarding'
import { PidBuilder } from './stlm/PidBuilder'
export const REACT_SCREENS: Record<string, ComponentType<{ screen: Screen }>> = {
  'WEB-M1-17': Approvals,
  'WEB-M1-08': Users, 'WEB-M1-09': Users, 'WEB-M1-10': Users,
  'WEB-M1-20': Audit,
  'WEB-M1-35': Consumers,
  'WEB-M1-12': Roles,
  'WEB-M1-11': Profile,
  'WEB-M1-06': Projects,
  'WEB-M1-26': Onboarding, 'WEB-M1-27': Onboarding, 'WEB-M1-28': Onboarding, 'WEB-M1-29': Onboarding, 'WEB-M1-30': Onboarding, 'WEB-M1-31': Onboarding, 'WEB-M1-32': Onboarding,
  // M2 P&ID builder states on @xyflow/react (M2-084 Plant pages stays on the ported M2 engine)
  ...Object.fromEntries(['M2-076', 'M2-077', 'M2-078', 'M2-079', 'M2-080', 'M2-081', 'M2-082', 'M2-083', 'M2-085'].map(id => [id, PidBuilder])),
}
