/**
 * Mimir Module — Authorization Policy Declaration
 *
 * Mimir is an internal tool (Cidroy team only). Access model:
 *   - super_admin / cto: full access to all resources
 *   - pm / admin: full access to FRD drafts, read developer profiles
 *   - developer: read/update own profile and skill scores, read FRD drafts
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import type { IModulePolicy } from "@cortex/authz"

export const mimirDeveloperPolicy: IModulePolicy = {
  resourceKind: "mimir_developer",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_developer) && P.attr.custom_permissions.mimir_developer.read == true",
        },
      },
    },
    {
      name: "own_profile_read",
      actions: ["read"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: { expr: "R.attr.email == P.attr.email" },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_developer) && P.attr.custom_permissions.mimir_developer.create == true",
        },
      },
    },
    {
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_developer) && P.attr.custom_permissions.mimir_developer.update == true",
        },
      },
    },
  ],

  fieldDefinitions: [
    { fieldName: "id",              displayName: "ID",              category: "system",    sensitivity: "public",       editable: false },
    { fieldName: "full_name",       displayName: "Full Name",       category: "basic_info", sensitivity: "public",      editable: true  },
    { fieldName: "email",           displayName: "Email",           category: "basic_info", sensitivity: "internal",    editable: false },
    { fieldName: "clickup_user_id", displayName: "ClickUp ID",      category: "basic_info", sensitivity: "internal",    editable: false },
    { fieldName: "github_username", displayName: "GitHub Username", category: "basic_info", sensitivity: "public",      editable: true  },
    { fieldName: "current_band",    displayName: "Current Band",    category: "hr",    sensitivity: "confidential", editable: true  },
    { fieldName: "target_band",     displayName: "Target Band",     category: "hr",    sensitivity: "confidential", editable: true  },
    { fieldName: "status",          displayName: "Status",          category: "basic_info", sensitivity: "internal",    editable: true  },
    { fieldName: "joined_date",     displayName: "Joined Date",     category: "basic_info", sensitivity: "internal",    editable: false },
    { fieldName: "bootstrap_mode",  displayName: "Bootstrap Mode",  category: "system",    sensitivity: "internal",     editable: false },
    { fieldName: "created_at",      displayName: "Created At",      category: "system",    sensitivity: "public",       editable: false },
  ],

  fieldPolicy: {
    resourceKind: "field:mimir_developer",
    version: "default",
    rules: [
      {
        name: "super_admin_fields",
        actions: ["view", "edit", "view_masked"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      },
      {
        name: "public_fields_viewable",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["*"],
        condition: {
          match: {
            expr: "request.resource.attr.sensitivity in ['public', 'internal']",
          },
        },
      },
      {
        name: "managers_career_fields",
        actions: ["view", "edit"],
        effect: "EFFECT_ALLOW",
        roles: ["manager", "senior_manager", "director", "admin"],
        condition: {
          match: {
            expr: "request.resource.attr.category == 'career'",
          },
        },
      },
    ],
  },
}

export const mimirFrdDraftPolicy: IModulePolicy = {
  resourceKind: "mimir_frd_draft",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_frd_draft) && P.attr.custom_permissions.mimir_frd_draft.read == true",
        },
      },
    },
    {
      name: "pm_owner_read",
      actions: ["read"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: { expr: "R.attr.pm_developer_id == P.id" },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_frd_draft) && P.attr.custom_permissions.mimir_frd_draft.create == true",
        },
      },
    },
    {
      name: "pm_owner_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "R.attr.pm_developer_id == P.id" },
              { expr: "R.attr.status in ['drafting', 'ready_for_review']" },
            ],
          },
        },
      },
    },
    {
      name: "pm_owner_commit",
      actions: ["commit"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "R.attr.pm_developer_id == P.id" },
              { expr: "R.attr.status == 'ready_for_review'" },
            ],
          },
        },
      },
    },
    {
      name: "pm_owner_decompose",
      actions: ["decompose"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "R.attr.pm_developer_id == P.id" },
              { expr: "R.attr.status in ['drafting', 'ready_for_review']" },
            ],
          },
        },
      },
    },
    {
      name: "dynamic_decompose",
      actions: ["decompose"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_frd_draft) && P.attr.custom_permissions.mimir_frd_draft.decompose == true",
        },
      },
    },
  ],

  fieldDefinitions: [
    { fieldName: "id",               displayName: "ID",              category: "system",    sensitivity: "public",    editable: false },
    { fieldName: "pm_developer_id",  displayName: "PM",              category: "basic_info", sensitivity: "internal", editable: false },
    { fieldName: "source_type",      displayName: "Source Type",     category: "basic_info", sensitivity: "public",   editable: false },
    { fieldName: "source_url",       displayName: "Source URL",      category: "basic_info", sensitivity: "internal", editable: false },
    { fieldName: "source_content",   displayName: "FRD Content",     category: "content",   sensitivity: "internal",  editable: false },
    { fieldName: "target_folder_id", displayName: "Target Folder",   category: "basic_info", sensitivity: "internal", editable: true  },
    { fieldName: "target_list_id",   displayName: "Target List",     category: "basic_info", sensitivity: "internal", editable: true  },
    { fieldName: "status",           displayName: "Status",          category: "basic_info", sensitivity: "public",   editable: false },
    { fieldName: "committed_at",     displayName: "Committed At",    category: "system",    sensitivity: "public",    editable: false },
    { fieldName: "metadata",         displayName: "Metadata",        category: "metadata",  sensitivity: "internal",  editable: true  },
    { fieldName: "created_at",       displayName: "Created At",      category: "system",    sensitivity: "public",    editable: false },
  ],

  fieldPolicy: {
    resourceKind: "field:mimir_frd_draft",
    version: "default",
    rules: [
      {
        name: "super_admin_frd_fields",
        actions: ["view", "edit", "view_masked"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      },
      {
        name: "public_internal_viewable",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["*"],
        condition: {
          match: {
            expr: "request.resource.attr.sensitivity in ['public', 'internal']",
          },
        },
      },
      {
        name: "frd_editable_fields",
        actions: ["edit"],
        effect: "EFFECT_ALLOW",
        roles: ["admin", "manager"],
        condition: {
          match: {
            all: {
              of: [
                { expr: "request.resource.attr.editable == true" },
                { expr: "request.resource.attr.sensitivity == 'internal'" },
              ],
            },
          },
        },
      },
    ],
  },
}

export const mimirSkillScorePolicy: IModulePolicy = {
  resourceKind: "mimir_skill_score",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_skill_score) && P.attr.custom_permissions.mimir_skill_score.read == true",
        },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_skill_score) && P.attr.custom_permissions.mimir_skill_score.create == true",
        },
      },
    },
    {
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_skill_score) && P.attr.custom_permissions.mimir_skill_score.update == true",
        },
      },
    },
  ],

  fieldDefinitions: [
    { fieldName: "id",             displayName: "ID",             category: "system",     sensitivity: "public",       editable: false },
    { fieldName: "developer_id",   displayName: "Developer",      category: "basic_info", sensitivity: "internal",     editable: false },
    { fieldName: "axis",           displayName: "Skill Axis",     category: "hr",     sensitivity: "confidential", editable: false },
    { fieldName: "tech_stack",     displayName: "Tech Stack",     category: "hr",     sensitivity: "confidential", editable: false },
    { fieldName: "score",          displayName: "Score",          category: "hr",     sensitivity: "confidential", editable: true  },
    { fieldName: "score_raw",      displayName: "Score (raw)",    category: "hr",     sensitivity: "confidential", editable: true  },
    { fieldName: "confidence",     displayName: "Confidence",     category: "hr",     sensitivity: "confidential", editable: true  },
    { fieldName: "confidence_raw", displayName: "Confidence (raw)", category: "hr",   sensitivity: "confidential", editable: true  },
    { fieldName: "sample_size",    displayName: "Sample Size",    category: "hr",     sensitivity: "internal",     editable: false },
    { fieldName: "source",         displayName: "Source",         category: "system",     sensitivity: "internal",     editable: false },
    { fieldName: "last_updated_at", displayName: "Last Updated",  category: "system",     sensitivity: "public",       editable: false },
  ],

  fieldPolicy: {
    resourceKind: "field:mimir_skill_score",
    version: "default",
    rules: [
      {
        name: "super_admin_fields",
        actions: ["view", "edit", "view_masked"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      },
      {
        name: "public_internal_viewable",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["*"],
        condition: {
          match: {
            expr: "request.resource.attr.sensitivity in ['public', 'internal']",
          },
        },
      },
      {
        name: "managers_career_fields",
        actions: ["view", "edit"],
        effect: "EFFECT_ALLOW",
        roles: ["manager", "senior_manager", "director", "admin"],
        condition: {
          match: {
            expr: "request.resource.attr.category == 'career'",
          },
        },
      },
    ],
  },
}

/**
 * Tech-stack catalogue (MimirTechStack) — the managed list of technology names
 * selectable on Technology-axis skill scores. Simple internal-config CRUD: read
 * for anyone with the read permission, create/update/delete gated behind the
 * matching custom permission (super_admin always allowed).
 */
export const mimirTechStackPolicy: IModulePolicy = {
  resourceKind: "mimir_tech_stack",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_tech_stack) && P.attr.custom_permissions.mimir_tech_stack.read == true",
        },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_tech_stack) && P.attr.custom_permissions.mimir_tech_stack.create == true",
        },
      },
    },
    {
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_tech_stack) && P.attr.custom_permissions.mimir_tech_stack.update == true",
        },
      },
    },
    {
      name: "dynamic_delete",
      actions: ["delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_tech_stack) && P.attr.custom_permissions.mimir_tech_stack.delete == true",
        },
      },
    },
  ],

  fieldDefinitions: [
    { fieldName: "id",   displayName: "ID",   category: "system",     sensitivity: "public",   editable: false },
    { fieldName: "name", displayName: "Name", category: "basic_info", sensitivity: "public",   editable: true  },
  ],

  fieldPolicy: {
    resourceKind: "field:mimir_tech_stack",
    version: "default",
    rules: [
      {
        name: "super_admin_fields",
        actions: ["view", "edit", "view_masked"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      },
      {
        name: "public_viewable",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["*"],
        condition: {
          match: {
            expr: "request.resource.attr.sensitivity in ['public', 'internal']",
          },
        },
      },
      {
        name: "editable_fields",
        actions: ["edit"],
        effect: "EFFECT_ALLOW",
        roles: ["admin", "manager"],
        condition: {
          match: {
            expr: "request.resource.attr.editable == true",
          },
        },
      },
    ],
  },
}

/**
 * Task-description templates (MimirTaskTemplate) are decomposition CONFIG, not
 * FRD drafts — they get their own resource so authorizing a template edit never
 * runs the FRD-draft owner rules / attribute lookup. Editing is super_admin by
 * default; grant `mimir_task_template.update` via the permission matrix to open
 * it to other roles. Reads are available to anyone with the read permission.
 */
export const mimirTaskTemplatePolicy: IModulePolicy = {
  resourceKind: "mimir_task_template",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_task_template) && P.attr.custom_permissions.mimir_task_template.read == true",
        },
      },
    },
    {
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_task_template) && P.attr.custom_permissions.mimir_task_template.update == true",
        },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.mimir_task_template) && P.attr.custom_permissions.mimir_task_template.create == true",
        },
      },
    },
  ],

  fieldDefinitions: [
    { fieldName: "id",            displayName: "ID",            category: "system",    sensitivity: "public",   editable: false },
    { fieldName: "template_type", displayName: "Type",          category: "basic_info", sensitivity: "public",  editable: false },
    { fieldName: "name",          displayName: "Name",          category: "basic_info", sensitivity: "internal", editable: true  },
    { fieldName: "sections",      displayName: "Sections",      category: "content",   sensitivity: "internal",  editable: true  },
    { fieldName: "is_active",     displayName: "Active",        category: "basic_info", sensitivity: "internal", editable: true  },
    { fieldName: "version",       displayName: "Version",       category: "system",    sensitivity: "public",    editable: false },
    { fieldName: "updated_by",    displayName: "Updated By",    category: "system",    sensitivity: "internal",  editable: false },
  ],

  fieldPolicy: {
    resourceKind: "field:mimir_task_template",
    version: "default",
    rules: [
      {
        name: "super_admin_fields",
        actions: ["view", "edit", "view_masked"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      },
      {
        name: "public_internal_viewable",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["*"],
        condition: {
          match: {
            expr: "request.resource.attr.sensitivity in ['public', 'internal']",
          },
        },
      },
      {
        name: "editable_fields",
        actions: ["edit"],
        effect: "EFFECT_ALLOW",
        roles: ["admin", "manager"],
        condition: {
          match: {
            all: {
              of: [
                { expr: "request.resource.attr.editable == true" },
                { expr: "request.resource.attr.sensitivity == 'internal'" },
              ],
            },
          },
        },
      },
    ],
  },
}
