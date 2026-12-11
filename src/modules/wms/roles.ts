import { MedusaError } from "@medusajs/framework/utils"
import { isWithinScopePath, SCOPE_PATH_SEPARATOR } from "@cortex/tenancy"

/**
 * The SRS Module 1 preset roles (§4) and the rules for assigning them.
 *
 * A person holds exactly one role per Project (BR-R-01), on their Project
 * membership — never as a platform-wide role — and the role fixes which
 * levels their scope can be assigned at. Every assignment is validated here
 * before it is stored (E-RA-01, E-RA-02, E-RA-03, E-RA-07, BR-U-01, BR-P-07).
 *
 * Scope paths are `circle/ulb/dma/sub-dma` ids inside the Project; an empty
 * list is the whole Project.
 */

/** A level scope can be assigned at (SRS DL-10; never Site). */
export type ScopeLevel = "project" | "circle" | "ulb" | "dma" | "sub_dma"

/** How people name the levels. */
export const LEVEL_LABEL: Record<ScopeLevel, string> = {
  project: "Project",
  circle: "Circle",
  ulb: "ULB",
  dma: "DMA",
  sub_dma: "Sub-DMA",
}

/** Path depth → level. */
const LEVEL_BY_DEPTH: ScopeLevel[] = ["project", "circle", "ulb", "dma", "sub_dma"]

/** The SRS preset role codes held on a membership. */
export type WmsRoleCode = "SA" | "PA" | "MG" | "DE" | "UA" | "CR" | "FE" | "VW"

/** WMS resources a role can be granted actions on. */
export type WmsGrantResource =
  | "wms_circle"
  | "wms_ulb"
  | "wms_dma"
  | "wms_sub_dma"
  | "wms_consumer"
  | "wms_meter"
  | "wms_team"

/** Matrix actions on WMS resources; `approve` is the checker's action. */
export type WmsGrantAction = "read" | "create" | "update" | "delete" | "approve"

/** Whether, and by whom, a role may be given more than one ULB. */
type MultiUlb = "yes" | "by_sa_pa" | "no"

/** One preset role. */
export interface WmsRolePreset {
  code: WmsRoleCode
  /** The UAM role name that carries the grants. */
  name: string
  description: string
  /** Levels its scope can be assigned at (§4 "Scope can be assigned at"). */
  levels: ScopeLevel[]
  multiUlb: MultiUlb
  /** Exactly one assignment (the ULB Admin: "One ULB"). */
  single?: boolean
  /** Roles that may give a person this role. */
  assignableBy: WmsRoleCode[]
  /** ⚠️ PROPOSED default rights — to be replaced by UMPESL's Feature Access matrix. */
  grants: Partial<Record<WmsGrantResource, WmsGrantAction[]>>
}

const NETWORK: WmsGrantResource[] = [
  "wms_circle",
  "wms_ulb",
  "wms_dma",
  "wms_sub_dma",
  "wms_consumer",
  "wms_meter",
]
const READ_ALL = Object.fromEntries(
  [...NETWORK, "wms_team"].map((r) => [r, ["read"]])
) as Record<WmsGrantResource, WmsGrantAction[]>
const FULL: WmsGrantAction[] = ["read", "create", "update", "delete"]
const ADMIN_GRANTS: WmsRolePreset["grants"] = {
  ...Object.fromEntries(NETWORK.map((r) => [r, FULL])),
  wms_circle: [...FULL, "approve"],
  wms_ulb: [...FULL, "approve"],
  wms_team: ["read", "create", "update", "delete"],
}

/** The preset roles, in §4 order. */
export const WMS_ROLE_PRESETS: WmsRolePreset[] = [
  {
    code: "SA",
    name: "Super Admin (SA)",
    description: "Runs the Project: all ULBs, all settings",
    levels: ["project"],
    multiUlb: "yes",
    assignableBy: ["SA"],
    grants: ADMIN_GRANTS,
  },
  {
    code: "PA",
    name: "Project Admin (PA)",
    description: "Runs one Project for its owner: all its ULBs",
    levels: ["project"],
    multiUlb: "yes",
    assignableBy: ["SA", "PA"],
    grants: ADMIN_GRANTS,
  },
  {
    code: "MG",
    name: "Management (MG)",
    description: "Oversight of the Project or a Circle; approves Circle set-up",
    levels: ["project", "circle"],
    multiUlb: "yes",
    assignableBy: ["SA", "PA"],
    grants: { ...READ_ALL, wms_circle: ["read", "approve"], wms_ulb: ["read", "approve"] },
  },
  {
    code: "DE",
    name: "Design Engineer (DE)",
    description: "Plans the network of the Project or a Circle",
    levels: ["project", "circle"],
    multiUlb: "yes",
    assignableBy: ["SA", "PA"],
    grants: {
      ...READ_ALL,
      wms_dma: ["read", "create", "update"],
      wms_sub_dma: ["read", "create", "update"],
    },
  },
  {
    code: "UA",
    name: "ULB Admin (UA)",
    description: "Runs one ULB: its network, consumers, meters and team",
    levels: ["ulb"],
    multiUlb: "no",
    single: true,
    assignableBy: ["SA", "PA"],
    grants: {
      ...READ_ALL,
      wms_ulb: ["read", "update", "approve"],
      wms_circle: ["read", "approve"],
      wms_dma: FULL,
      wms_sub_dma: FULL,
      wms_consumer: FULL,
      wms_meter: FULL,
      wms_team: ["read", "create", "update", "delete"],
    },
  },
  {
    code: "CR",
    name: "Control Room Operator (CR)",
    description: "Monitors and operates one or more ULBs",
    levels: ["ulb", "dma", "sub_dma"],
    multiUlb: "by_sa_pa",
    assignableBy: ["SA", "PA", "UA"],
    grants: {
      ...READ_ALL,
      wms_consumer: ["read", "create", "update"],
      wms_meter: ["read", "create", "update"],
    },
  },
  {
    code: "FE",
    name: "Field Engineer (FE)",
    description: "Field work in DMAs or Sub-DMAs of one ULB",
    levels: ["dma", "sub_dma"],
    multiUlb: "no",
    assignableBy: ["SA", "PA", "UA"],
    grants: { ...READ_ALL, wms_meter: ["read", "update"] },
  },
  {
    code: "VW",
    name: "Viewer (VW)",
    description: "Read-only access to part of the network",
    levels: ["circle", "ulb", "dma", "sub_dma"],
    multiUlb: "by_sa_pa",
    assignableBy: ["SA", "PA", "UA"],
    grants: READ_ALL,
  },
]

const BY_CODE = new Map(WMS_ROLE_PRESETS.map((r) => [r.code, r]))

/** The preset for a role code, or undefined for an unknown code. */
export function rolePreset(code: string | null | undefined): WmsRolePreset | undefined {
  return code ? BY_CODE.get(code as WmsRoleCode) : undefined
}

/** The level a scope path sits at (an empty list of paths is "project"). */
export function levelOfPath(path: string): ScopeLevel {
  const depth = path.split(SCOPE_PATH_SEPARATOR).length
  return LEVEL_BY_DEPTH[Math.min(depth, LEVEL_BY_DEPTH.length - 1)]
}

/** The ULB id a path is in, or null for a Circle-level path. */
export function ulbOfPath(path: string): string | null {
  return path.split(SCOPE_PATH_SEPARATOR)[1] ?? null
}

/** A proposed assignment of a role and scope to one person. */
export interface RoleAssignment {
  role: string
  /** Scope paths; empty = the whole Project. */
  paths: string[]
}

/** Who is making the assignment. */
export interface Assigner {
  /** Their role in this Project (a platform super admin counts as SA). */
  role: string | null
  /** Their own scope paths (empty = the whole Project). */
  paths: string[]
}

/**
 * Check a role-and-scope assignment against the SRS rules, throwing the
 * SRS message for the first rule it breaks. Labels name nodes in messages.
 *
 * @param assignment - The role and paths to give.
 * @param assigner - The person giving them.
 * @param label - Turns a path into a name people recognise.
 * @throws MedusaError INVALID_DATA (an invalid assignment) or NOT_ALLOWED
 *   (the assigner may not give it).
 */
export function validateRoleAssignment(
  assignment: RoleAssignment,
  assigner: Assigner,
  label: (path: string) => string = (path) => path
): void {
  const role = rolePreset(assignment.role)
  if (!role) {
    throw invalid(`Unknown role "${assignment.role}"`)
  }
  const by = rolePreset(assigner.role)
  if (!by || !role.assignableBy.includes(by.code)) {
    throw notAllowed(`You cannot give people the ${role.name} role.`)
  }
  checkLevels(role, assignment.paths)
  checkOverlap(assignment.paths, label)
  checkUlbCount(role, by, assignment.paths)
  if (by.code === "UA") {
    checkInsideOwnUlb(assignment.paths, assigner.paths)
  }
}

/** E-RA-01: every path at a level the role allows; "single" roles take one. */
function checkLevels(role: WmsRolePreset, paths: string[]): void {
  const levels = paths.length === 0 ? (["project"] as ScopeLevel[]) : paths.map(levelOfPath)
  const wrong = levels.find((level) => !role.levels.includes(level))
  if (wrong) {
    throw invalid(`This role cannot be assigned at ${LEVEL_LABEL[wrong]} level.`)
  }
  if (role.single && paths.length !== 1) {
    throw invalid(`The ${role.name} role is given exactly one ${LEVEL_LABEL[role.levels[0]]}.`)
  }
}

/** E-RA-02 / E-RA-07: no assignment repeats or sits inside another. */
function checkOverlap(paths: string[], label: (path: string) => string): void {
  for (const path of paths) {
    const covering = paths.find(
      (other) => other !== path && isWithinScopePath(path, other)
    )
    if (covering) {
      throw invalid(`Already covered by the assignment ${label(covering)}.`)
    }
  }
  if (new Set(paths).size !== paths.length) {
    throw invalid("The user already has access to this area.")
  }
}

/** BR-P-07 / E-RA-03: more than one ULB only where the role and the assigner allow it. */
function checkUlbCount(role: WmsRolePreset, by: WmsRolePreset, paths: string[]): void {
  const spansUlbs =
    paths.length === 0 ||
    paths.some((p) => ulbOfPath(p) === null) ||
    new Set(paths.map(ulbOfPath)).size > 1
  if (!spansUlbs || role.multiUlb === "yes") return
  if (role.multiUlb === "no") {
    throw invalid(`The ${role.name} role covers one ULB only.`)
  }
  if (by.code !== "SA" && by.code !== "PA") {
    throw notAllowed("Only the Super Admin or Project Admin can give access to more than one ULB.")
  }
}

/** BR-P-07: a ULB Admin assigns only DMAs and Sub-DMAs inside their own ULB. */
function checkInsideOwnUlb(paths: string[], own: string[]): void {
  const outside = paths.find(
    (p) =>
      (levelOfPath(p) !== "dma" && levelOfPath(p) !== "sub_dma") ||
      !own.some((scope) => isWithinScopePath(p, scope))
  )
  if (outside !== undefined || paths.length === 0) {
    throw notAllowed("A ULB Admin assigns only DMAs and Sub-DMAs inside their own ULB.")
  }
}

const invalid = (message: string) => new MedusaError(MedusaError.Types.INVALID_DATA, message)
const notAllowed = (message: string) => new MedusaError(MedusaError.Types.NOT_ALLOWED, message)
