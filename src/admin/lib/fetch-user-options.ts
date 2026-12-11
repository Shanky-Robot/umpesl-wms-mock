/**
 * Shared user-lookup data source for the {@link UserTypeahead} component.
 *
 * Extracted so every place that picks a user — the Users-console invite
 * drawer's Reporting-manager field and the role-detail "Assign user to role"
 * drawer — resolves users the same way (same label format, same endpoint).
 * The component owns presentation; this owns the data.
 */

import type { UserTypeaheadOption } from "../components/user-typeahead"

interface RawUser {
  id: string
  email?: string | null
  first_name?: string | null
  last_name?: string | null
}

/** Human label for a user row: "First Last <email>", degrading gracefully. */
export const userLabel = (u: RawUser): string => {
  const name = [u.first_name, u.last_name].filter(Boolean).join(" ").trim()
  if (name && u.email) {
    return `${name} <${u.email}>`
  }
  return u.email || name || u.id
}

/**
 * Fetch users matching `query`. Filters client-side over a single page for
 * now (the roster is small); a server-side `q` param is a later refinement.
 */
export const fetchUserOptions = async (
  query: string
): Promise<UserTypeaheadOption[]> => {
  const res = await fetch("/admin/users?limit=100", { credentials: "include" })
  if (!res.ok) {
    return []
  }
  const data = (await res.json()) as { users?: RawUser[]; data?: RawUser[] }
  const rows = data.users ?? data.data ?? []
  const q = query.trim().toLowerCase()
  return rows
    .map((u) => ({ id: u.id, label: userLabel(u) }))
    .filter((o) => !q || o.label.toLowerCase().includes(q))
    .slice(0, 20)
}

/** Resolve a single user id to its display label (edit / preselected contexts). */
export const resolveUserLabel = async (
  userId: string
): Promise<string | null> => {
  const res = await fetch(`/admin/users/${encodeURIComponent(userId)}`, {
    credentials: "include",
  })
  if (!res.ok) {
    return null
  }
  const data = (await res.json()) as { user?: RawUser }
  return data.user ? userLabel(data.user) : null
}
