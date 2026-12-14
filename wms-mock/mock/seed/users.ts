// Demo users (shown on the sign-in page in demo mode) + seeded staff.
// All staff passwords: Demo@1234 · two-factor code 123456 · consumer OTP 123456. MOCK ONLY.
import { fakerEN_IN as faker } from '@faker-js/faker'

export type RoleCode = 'SA' | 'PA' | 'MG' | 'DE' | 'UA' | 'CR' | 'FE' | 'VW' | 'SUP' | 'CO' | 'PUB'
export interface RoleDef { code: RoleCode; name: string; levels: string[]; personal_data: boolean; two_factor: boolean; nrw: boolean; description: string }
export const ROLES: RoleDef[] = [
  { code: 'SA', name: 'Super Admin (Platform Admin)', levels: ['platform', 'project'], personal_data: true, two_factor: true, nrw: true, description: 'All Projects on the platform; creates Projects and adds or removes Project Admins.' },
  { code: 'PA', name: 'Project Admin', levels: ['project'], personal_data: true, two_factor: true, nrw: true, description: 'Everything inside their own Project(s); cannot add or remove Project Admins or see other Projects.' },
  { code: 'MG', name: 'Management / Executive', levels: ['project', 'circle'], personal_data: false, two_factor: true, nrw: true, description: 'All ULBs, read-only dashboards and reports.' },
  { code: 'DE', name: 'Design Engineer', levels: ['ulb'], personal_data: false, two_factor: true, nrw: true, description: 'GIS, hydraulic model, diagrams and water balance.' },
  { code: 'UA', name: 'ULB Admin', levels: ['ulb'], personal_data: true, two_factor: true, nrw: true, description: 'Own ULB: users, consumers, meters, billing, settings.' },
  { code: 'CR', name: 'Control Room Operator', levels: ['ulb'], personal_data: false, two_factor: true, nrw: true, description: 'Live SCADA, alarms, complaints for own ULB.' },
  { code: 'FE', name: 'Field Engineer', levels: ['dma', 'sub_dma'], personal_data: false, two_factor: false, nrw: true, description: 'Field visits, readings, fault reports; views alarms.' },
  { code: 'VW', name: 'Viewer', levels: ['ulb', 'dma'], personal_data: false, two_factor: false, nrw: false, description: 'Read-only; never sees NRW.' },
  { code: 'SUP', name: 'Cidroy support (time-bound)', levels: ['ulb'], personal_data: false, two_factor: true, nrw: true, description: 'Time-bound support access against a ticket.' },
]

export interface StaffUser {
  id: string; email: string; name: string; mobile: string; role: RoleCode; scope: string[]; scope_label: string
  status: 'active' | 'invited' | 'pending' | 'suspended' | 'locked' | 'expired_invite' | 'deactivated'; two_factor: boolean; demo?: boolean
  last_login?: string; support_ticket?: string; support_expires_at?: string; designation?: string
}
export interface ConsumerLogin { mobile: string; name: string; connections: string[]; preview?: boolean }

export const DEMO_PASSWORD = 'Demo@1234'
export const DEMO_2FA = '123456'
export const DEMO_OTP = '123456'

export function buildDemoUsers(now: number): StaffUser[] {
  const h = 3600_000
  return [
    { id: 'usr_sa', email: 'sa@demo.umpesl.in', name: 'Ravi Sharma', mobile: '9876500011', role: 'SA', scope: ['prj_ump'], scope_label: 'All projects (platform)', status: 'active', two_factor: true, demo: true, designation: 'Platform administrator' },
    { id: 'usr_pa', email: 'pa@demo.umpesl.in', name: 'Neha Agarwal', mobile: '9876500012', role: 'PA', scope: ['prj_ump'], scope_label: 'Project UMP', status: 'active', two_factor: true, demo: true, designation: 'Project manager, UMPESL' },
    { id: 'usr_pa_pur', email: 'pa.purnia@demo.umpesl.in', name: 'Ritu Jha', mobile: '9876500031', role: 'PA', scope: ['prj_pur'], scope_label: 'Project Purnia (zones only)', status: 'active', two_factor: true, demo: true, designation: 'Project Admin, Purnia (demo)' },
    { id: 'usr_mg', email: 'mg@demo.umpesl.in', name: 'Alok Srivastava', mobile: '9876500013', role: 'MG', scope: ['prj_ump'], scope_label: 'All ULBs, read-only', status: 'active', two_factor: true, demo: true, designation: 'Executive Director' },
    { id: 'usr_de', email: 'de@demo.umpesl.in', name: 'Pooja Mishra', mobile: '9876500014', role: 'DE', scope: ['ulb_jhs', 'ulb_lkp'], scope_label: 'Jhansi, Lakhimpur', status: 'active', two_factor: true, demo: true, designation: 'Design engineer (hydraulics)' },
    { id: 'usr_ua_jhs', email: 'ua.jhansi@demo.umpesl.in', name: 'Sanjay Tiwari', mobile: '9876500015', role: 'UA', scope: ['ulb_jhs'], scope_label: 'Jhansi', status: 'active', two_factor: true, demo: true, designation: 'Executive Engineer, Jal Kal Jhansi' },
    { id: 'usr_cr_jhs', email: 'cr.jhansi@demo.umpesl.in', name: 'Amit Verma', mobile: '9876500016', role: 'CR', scope: ['ulb_jhs'], scope_label: 'Jhansi', status: 'active', two_factor: true, demo: true, designation: 'Control room operator (shift A)' },
    { id: 'usr_fe_jhs', email: 'fe.jhansi@demo.umpesl.in', name: 'Rakesh Yadav', mobile: '9876500017', role: 'FE', scope: ['dma_jhs_03'], scope_label: 'Jhansi · DMA-03', status: 'active', two_factor: false, demo: true, designation: 'Junior Engineer, DMA-03' },
    { id: 'usr_vw', email: 'vw@demo.umpesl.in', name: 'Kavita Singh', mobile: '9876500018', role: 'VW', scope: ['ulb_jhs'], scope_label: 'Jhansi', status: 'active', two_factor: false, demo: true, designation: 'Ward observer' },
    { id: 'usr_sup', email: 'sup@demo.umpesl.in', name: 'Vikram Rao (Cidroy)', mobile: '9876500019', role: 'SUP', scope: ['ulb_jhs'], scope_label: 'Jhansi · ticket SUP-1042', status: 'active', two_factor: true, demo: true, support_ticket: 'SUP-1042', support_expires_at: new Date(now + 4 * h).toISOString(), designation: 'Support engineer' },
    { id: 'usr_ua_brl', email: 'ua.bareilly@demo.umpesl.in', name: 'Mohd Irfan', mobile: '9876500020', role: 'UA', scope: ['ulb_brl'], scope_label: 'Bareilly', status: 'active', two_factor: true, demo: true, designation: 'Executive Engineer, Jal Kal Bareilly' },
    // Purnia staff (second demo project; not demo log-ins)
    { id: 'usr_pur_cr', email: 'control.room@purnia.example', name: 'Abhishek Ranjan', mobile: '9876500032', role: 'CR', scope: ['ulb_pz1'], scope_label: 'Zone 1 Central', status: 'active', two_factor: true, last_login: '2026-12-09T05:10:00.000Z' },
    { id: 'usr_pur_fe', email: 'zone2.engineer@purnia.example', name: 'Priya Kumari', mobile: '9876500033', role: 'FE', scope: ['ulb_pz2'], scope_label: 'Zone 2 North', status: 'active', two_factor: false, last_login: '2026-12-09T03:40:00.000Z' },
    { id: 'usr_pur_vw', email: 'observer@purnia.example', name: 'Manish Thakur', mobile: '9876500034', role: 'VW', scope: ['ulb_pz3'], scope_label: 'Zone 3 East', status: 'invited', two_factor: false },
    // Demo-only sign-in states
    { id: 'usr_locked', email: 'locked@demo.umpesl.in', name: 'Deepak Gupta', mobile: '9876500021', role: 'CR', scope: ['ulb_jhs'], scope_label: 'Jhansi', status: 'active', two_factor: true, demo: true },
    { id: 'usr_invite_exp', email: 'invite.expired@demo.umpesl.in', name: 'Sunita Pal', mobile: '9876500022', role: 'FE', scope: ['dma_jhs_02'], scope_label: 'Jhansi · DMA-02', status: 'expired_invite', two_factor: false, demo: true },
    { id: 'usr_suspended', email: 'suspended@demo.umpesl.in', name: 'Manoj Kumar', mobile: '9876500023', role: 'VW', scope: ['ulb_jhs'], scope_label: 'Jhansi', status: 'suspended', two_factor: false, demo: true },
    { id: 'usr_sup_exp', email: 'sup.expired@demo.umpesl.in', name: 'Arjun Nair (Cidroy)', mobile: '9876500024', role: 'SUP', scope: ['ulb_jhs'], scope_label: 'Jhansi · ticket SUP-0987', status: 'active', two_factor: true, demo: true, support_ticket: 'SUP-0987', support_expires_at: new Date(now - 2 * h).toISOString() },
  ]
}

export const CONSUMER_LOGINS: ConsumerLogin[] = [
  { mobile: '9876543221', name: 'Ramesh Saxena', connections: ['JHS/03/004512', 'JHS/03/004513'] },
  { mobile: '9415022107', name: 'Geeta Devi', connections: ['JHS/02/007781'], preview: true },
]

/** ~60 more staff across ULBs, deterministic. */
export function buildStaff(ulbIds: string[]): StaffUser[] {
  faker.seed(20261209)
  const roles: RoleCode[] = ['UA', 'CR', 'CR', 'FE', 'FE', 'FE', 'VW', 'DE']
  const out: StaffUser[] = []
  for (let i = 0; i < 60; i++) {
    const ulb = ulbIds[i % ulbIds.length]
    const first = faker.person.firstName(), last = faker.person.lastName()
    const role = roles[i % roles.length]
    out.push({
      id: 'usr_' + String(1000 + i), email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + `@${ulb.slice(4)}.wms.in`,
      name: `${first} ${last}`, mobile: '9' + String(faker.number.int({ min: 100000000, max: 999999999 })),
      role, scope: [ulb], scope_label: ulb.slice(4).toUpperCase(), status: i % 17 === 5 ? 'invited' : i % 23 === 7 ? 'suspended' : 'active',
      two_factor: !['FE', 'VW'].includes(role), last_login: new Date(Date.UTC(2026, 11, 9, 4 + (i % 12), (i * 7) % 60)).toISOString(),
    })
  }
  return out
}
