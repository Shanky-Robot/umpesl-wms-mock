/**
 * Registers cortex-base as the host provider for the better-auth plugin's
 * Users console (`@cortex/better-auth` → `settings/auth/users`).
 *
 * The plugin ships a self-contained better-auth account roster and reads an
 * optional host provider off a `window` global to enrich it with Cortex-specific
 * concepts — application (UAM) roles, pending invitations, the richer
 * identity-detail page, and a user typeahead for the Reporting-manager field.
 * This module *is* that provider: it wires the seam functions to cortex-base's
 * own admin endpoints and publishes them under the agreed key. It runs as an
 * eager import-time side-effect (via the `users-console-init` widget) so the
 * global is set before the page mounts.
 *
 * The contract (key + shape) is owned by the plugin's
 * `admin/lib/users-console-provider.ts`; it's mirrored structurally here rather
 * than imported because admin extension code isn't shared across the
 * separately-compiled plugin and host bundles. Keep the two in sync.
 *
 * Delete this file (and the `users-console-init` widget) to revert the console
 * to pure better-auth behaviour with zero other changes.
 */

import { LoginPolicyField } from "./components/login-policy-field"
import { UserTypeahead } from "./components/user-typeahead"
import { fetchUserOptions, resolveUserLabel } from "./lib/fetch-user-options"

/** Key the plugin's Users page reads its host provider from. */
const GLOBAL_KEY = "__CORTEX_USERS_CONSOLE_PROVIDER__" as const

interface RawInvitation {
  email: string
  roles?: { role_id: string; role_name?: string }[]
  department?: string | null
  created_at: string
}

interface RawRole {
  id: string
  name: string
  is_active?: boolean
}

/** Build the accept-invite URL from a raw token (mirrors the invitations page). */
const buildInviteUrl = (token: string): string =>
  `${window.location.origin}/app/accept-invite?token=${token}`

const provider = {
  async fetchRoleMap(): Promise<Record<string, string[]>> {
    const res = await fetch("/admin/access/user-role-map", {
      credentials: "include",
    })
    if (!res.ok) {
      return {}
    }
    const data = (await res.json()) as { map?: Record<string, string[]> }
    return data.map ?? {}
  },

  async fetchInvitations(): Promise<
    { email: string; roleNames: string[]; department?: string | null; createdAt: string }[]
  > {
    const res = await fetch("/admin/invite-roles", { credentials: "include" })
    if (!res.ok) {
      return []
    }
    const data = (await res.json()) as { invitations?: RawInvitation[] }
    return (data.invitations ?? []).map((inv) => ({
      email: inv.email,
      roleNames: (inv.roles ?? []).map((r) => r.role_name || r.role_id),
      department: inv.department ?? null,
      createdAt: inv.created_at,
    }))
  },

  async fetchRoleOptions(): Promise<{ id: string; name: string }[]> {
    const res = await fetch("/admin/roles?limit=100&is_active=true", {
      credentials: "include",
    })
    if (!res.ok) {
      return []
    }
    const data = (await res.json()) as { data?: RawRole[] }
    return (data.data ?? [])
      .filter((r) => r.is_active !== false)
      .map((r) => ({ id: r.id, name: r.name }))
  },

  async submitInvite(payload: {
    email: string
    roleIds: string[]
    department?: string
    reportingManager?: string
    loginPolicy?: { allowed: string[]; forced?: string }
  }): Promise<{
    emailSent?: boolean
    inviteUrl?: string | null
    rolesAssigned?: boolean
    message?: string
  }> {
    const res = await fetch("/admin/invite-roles", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: payload.email,
        role_ids: payload.roleIds,
        department: payload.department,
        reporting_manager: payload.reportingManager,
        login_policy: payload.loginPolicy,
      }),
    })
    const data = (await res.json().catch(() => ({}))) as {
      email_sent?: boolean
      email_error?: string
      roles_assigned?: boolean
      assigned_count?: number
      invite?: { token?: string }
      message?: string
      // Standard error shape is { error: { code, message, status } }; keep the
      // legacy `message`/`errors[]` fallbacks too.
      error?: { message?: string }
      errors?: { message?: string }[]
    }
    if (!res.ok) {
      throw new Error(
        data.error?.message ||
          data.message ||
          data.errors?.[0]?.message ||
          "Failed to send invite"
      )
    }
    return {
      emailSent: data.email_sent,
      inviteUrl: data.invite?.token ? buildInviteUrl(data.invite.token) : null,
      rolesAssigned: data.roles_assigned,
      message: data.roles_assigned
        ? `Roles assigned to existing user (${data.assigned_count ?? 0} role(s))`
        : data.message,
    }
  },

  async revokeInvite(email: string): Promise<void> {
    const res = await fetch(
      `/admin/invite-roles?email=${encodeURIComponent(email)}`,
      { method: "DELETE", credentials: "include" }
    )
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string }
      throw new Error(body.message || "Failed to revoke invitation")
    }
  },

  renderManagerField(props: {
    value: string
    onChange: (value: string) => void
    disabled?: boolean
  }) {
    return (
      <UserTypeahead
        value={props.value}
        onChange={props.onChange}
        disabled={props.disabled}
        fetchOptions={fetchUserOptions}
        resolveLabel={resolveUserLabel}
        placeholder="Search users…"
      />
    )
  },

  renderLoginPolicyField(props: {
    value: { allowed: string[]; forced?: string }
    onChange: (value: { allowed: string[]; forced?: string }) => void
    disabled?: boolean
  }) {
    return (
      <LoginPolicyField
        value={props.value}
        onChange={props.onChange}
        disabled={props.disabled}
      />
    )
  },

  detailPath(userId: string): string {
    return `/settings/access/users/${userId}`
  },
}

if (typeof window !== "undefined") {
  ;(window as typeof window & Record<string, unknown>)[GLOBAL_KEY] = provider
}
