/**
 * Authorization for the WMS water-network registry of a Project.
 *
 * Every resource is TENANT-ISOLATED (`tenant: {}` → the
 * `<resource>_tenant_isolation` DENY from @cortex/authz): a user acts only on
 * records of the Project they are working in. There is NO bypass role —
 * not even `super_admin`, who sees a Project's data only through a
 * membership of their own there (SRS DL-19, BR-T-06).
 *
 * The network resources (DMA down to meter) are also HIERARCHY-ISOLATED
 * (`hierarchy: {}` → the `<resource>_hierarchy_isolation` DENY): a user
 * assigned to Circles, ULBs, DMAs or Sub-DMAs acts only on records at or
 * under them (`R.attr.scope_path` against `P.attr.scopes.network`); users of
 * the whole Project are not narrowed. Again no bypass role.
 *
 * Circles, ULBs and team assignments are tenant-isolated only: a ULB Admin
 * must read and approve the Circle ABOVE their ULB (BR-H-09) and manage the
 * people of their own ULB, which a path rule on the record cannot express.
 * The service enforces their scope instead (see `WmsModuleService` and the
 * team routes).
 *
 * Within that, what a user may do comes from the permission matrix
 * (`custom_permissions.<resource>.<action>`), granted by the role on their
 * Project membership (src/modules/wms/roles.ts, seeded as UAM roles).
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import {
  accessDeclaration,
  accessRules,
  dbDrivenFieldPolicy,
  type FieldDefinition,
  type IModulePolicy,
  type PolicyRule,
} from "@cortex/authz"

/** The WMS resource kinds, in hierarchy order. */
export const WMS_RESOURCES = [
  "wms_circle",
  "wms_ulb",
  "wms_dma",
  "wms_sub_dma",
  "wms_consumer",
  "wms_meter",
  // Who works where: a person's role and scope in the Project. The "record"
  // is the TARGET person's membership of the current Project, so the tenant
  // rule keeps every admin to their own Project's people.
  "wms_team",
] as const

export type WmsResource = (typeof WMS_RESOURCES)[number]

/** CEL: the permission matrix grants `<resource>.<action>`. */
const grants = (resource: string, action: string) =>
  `has(P.attr.custom_permissions) && has(P.attr.custom_permissions.${resource}) && ` +
  `has(P.attr.custom_permissions.${resource}.${action}) && ` +
  `P.attr.custom_permissions.${resource}.${action} == true`

/** The matrix actions; `approve` is the checker's action on Circle set-up. */
type MatrixAction = "read" | "create" | "update" | "delete" | "approve"

/** Matrix-driven ALLOW rules for the given actions (default: the standard four). */
function matrixRules(
  resource: string,
  actions: readonly MatrixAction[] = ["read", "create", "update", "delete"]
): PolicyRule[] {
  const allow = (name: string, actions: string[], permission: string): PolicyRule => ({
    name,
    actions,
    effect: "EFFECT_ALLOW",
    roles: ["user"],
    condition: { match: { expr: grants(resource, permission) } },
  })
  const all: Record<MatrixAction, PolicyRule> = {
    read: allow("dynamic_read", ["read", "list"], "read"),
    create: allow("dynamic_create", ["create"], "create"),
    update: allow("dynamic_update", ["update"], "update"),
    delete: allow("dynamic_delete", ["delete"], "delete"),
    approve: allow("dynamic_approve", ["approve"], "approve"),
  }
  return actions.map((action) => all[action])
}

const field = (
  fieldName: string,
  displayName: string,
  editable = true
): FieldDefinition => ({
  fieldName,
  displayName,
  category: "basic_info",
  sensitivity: "public",
  editable,
})

const SYSTEM_FIELDS: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "tenant_id", displayName: "Project", category: "system", sensitivity: "public", editable: false },
  { fieldName: "created_at", displayName: "Created", category: "system", sensitivity: "public", editable: false },
]

/** How a WMS policy is isolated beyond the Project wall. */
interface WmsPolicyOptions {
  actions?: readonly MatrixAction[]
  /** Add the scope-path DENY (network records). Default true. */
  hierarchy?: boolean
}

/** Build one tenant-isolated WMS policy. */
function wmsPolicy(
  resource: WmsResource,
  description: string,
  fields: FieldDefinition[],
  options: WmsPolicyOptions = {}
): IModulePolicy {
  const fieldDefinitions = [...SYSTEM_FIELDS, ...fields]
  const declaration = accessDeclaration({
    resource,
    tenant: { bypassRoles: [] },
    ...(options.hierarchy === false ? {} : { hierarchy: { bypassRoles: [] } }),
  })
  return {
    resourceKind: resource,
    version: "default",
    description,
    derivedRolesImports: [],
    rules: [
      ...matrixRules(resource, options.actions),
      // Hard Project isolation, then scope isolation inside the Project —
      // both override every ALLOW above, for every role (DL-19).
      ...accessRules(declaration),
    ],
    fieldDefinitions,
    fieldPolicy: dbDrivenFieldPolicy(resource, fieldDefinitions),
  }
}

const LEVEL_ACTIONS: readonly MatrixAction[] = ["read", "create", "update", "delete", "approve"]

export const wmsCirclePolicy = wmsPolicy(
  "wms_circle",
  "Circles",
  [
    field("code", "Code", false),
    field("name", "Name"),
    field("name_hi", "Name (Hindi)"),
    field("status", "Status", false),
  ],
  { actions: LEVEL_ACTIONS, hierarchy: false }
)

export const wmsUlbPolicy = wmsPolicy(
  "wms_ulb",
  "Urban Local Bodies",
  [
    field("circle_id", "Circle", false),
    field("code", "Code", false),
    field("name", "Name"),
    field("name_hi", "Name (Hindi)"),
    field("status", "Status", false),
  ],
  { actions: LEVEL_ACTIONS, hierarchy: false }
)

export const wmsDmaPolicy = wmsPolicy("wms_dma", "District Metered Areas", [
  field("code", "Code", false),
  field("name", "Name"),
  field("description", "Description"),
])

export const wmsSubDmaPolicy = wmsPolicy("wms_sub_dma", "Sub-DMAs", [
  field("dma_id", "DMA", false),
  field("code", "Code", false),
  field("name", "Name"),
])

export const wmsConsumerPolicy = wmsPolicy("wms_consumer", "Water consumers", [
  field("consumer_number", "Consumer No.", false),
  field("name", "Name"),
  field("category", "Category"),
  field("status", "Status"),
  field("address", "Address"),
  field("phone", "Phone"),
  field("sub_dma_id", "Sub-DMA"),
])

export const wmsMeterPolicy = wmsPolicy("wms_meter", "Smart meter registry", [
  field("serial", "Serial", false),
  field("vendor", "Vendor"),
  field("size", "Size"),
  field("status", "Status"),
  field("consumer_id", "Consumer"),
  field("sub_dma_id", "Sub-DMA"),
  field("installed_at", "Installed"),
])

export const wmsTeamPolicy = wmsPolicy(
  "wms_team",
  "Project team: who has which role and scope",
  [field("user_id", "User", false)],
  { hierarchy: false }
)

/** All WMS policies, for the seeder registry and the isolation guard test. */
export const WMS_POLICIES: IModulePolicy[] = [
  wmsCirclePolicy,
  wmsUlbPolicy,
  wmsDmaPolicy,
  wmsSubDmaPolicy,
  wmsConsumerPolicy,
  wmsMeterPolicy,
  wmsTeamPolicy,
]
