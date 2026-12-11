# Invitation System

> Pre-assign roles to users before they accept their invitation

> **Prerequisite:** At least one user with the `super_admin` role must exist before you can send invitations. The super admin is created automatically on first startup via the seed script — see [Roles → Bootstrapping the First Super Admin](permissions/ROLES.md#bootstrapping-the-first-super-admin).

---

## Overview

The invitation system lets an admin **invite a new user and configure their roles, department, and reporting manager upfront** — before the user even accepts. When the user accepts the invitation and their account is created, the system automatically applies everything without requiring a second step.

```
Admin sends invite                User accepts invite
+-------------------------+       +---------------------------+
| 1. Enter email          |       | 4. User receives email    |
| 2. Select roles         |  -->  | 5. Clicks "Accept"        |
| 3. Set dept/manager     |       | 6. Creates account        |
+-------------------------+       +---------------------------+
                                             |
                                             v
                                  +---------------------------+
                                  | Roles auto-assigned       |
                                  | Department set            |
                                  | Reporting manager set     |
                                  | Ready to use immediately  |
                                  +---------------------------+
```

---

## System Components

| Component | File | Purpose |
|---|---|---|
| **Invitations UI** | `src/admin/routes/settings/access/invitations/page.tsx` | Send and manage invitations — now a tab of the Access & Identity console |
| **Invite API (GET/POST)** | `src/api/admin/invite-roles/route.ts` | List and create invite-role mappings |
| **Invite API (DELETE)** | `src/api/admin/invite-roles/[email]/route.ts` | Revoke a pending invitation |
| **User Created Subscriber** | `src/subscribers/user-created.ts` | Auto-assigns roles when a user account is created |
| **UAM Service** | `@cortex/uam` (package) | Stores mappings, processes acceptance — migrated into cortex-core |
| **Data Model** | `@cortex/uam` → `src/models/invite-role-mapping.ts` | `mo_invite_role_mapping` table |

---

## How It Works (Full Flow)

### Step 1 — Admin opens the Invitations page

Navigate to **Admin Dashboard → Invitations** in the sidebar.

The page shows all pending invitations — users who have been invited but have not yet accepted.

---

### Step 2 — Admin sends an invitation

Click **"Invite User"** to open the invitation drawer. Fill in:

| Field | Required | Description |
|---|---|---|
| **Email** | Yes | The user's email address (must match what they'll use to sign up) |
| **Roles** | Yes | One or more active roles to pre-assign |
| **Department** | No | Pre-configure the user's department (e.g., `procurement`, `finance`) |
| **Reporting Manager** | No | Email of the user's manager |

Click **"Send Invite"**.

---

### Step 3 — What happens on the backend

Two things happen simultaneously when the invite is submitted:

**A. Role mappings are stored**

For each selected role, a row is written to `mo_invite_role_mapping`:

```
mo_invite_role_mapping:
  id: "invmap_xyz"
  email: "alice@company.com"
  role_id: "role_procurement_mgr"
  department: "procurement"
  reporting_manager: "bob@company.com"
  invited_by: "user_admin_abc"
  created_at: "2026-02-20T10:00:00Z"
```

If the user is assigned 3 roles, 3 rows are created — one per role.

**B. Medusa's built-in invite is created**

The API calls Medusa's native `invite` service to create an invite record and trigger the invitation email. If email sending fails or the invite already exists, the role mappings are kept — they will still be applied when the user accepts via any invite link.

---

### Step 4 — User receives the invitation email

Medusa sends the user an email with a link to accept the invitation. This is standard Medusa behaviour and relies on your configured notification provider.

> If no email provider is configured in your Medusa setup, email will not be sent. However, you can still manually share the admin registration URL with the user.

---

### Step 5 — User accepts and creates their account

The user clicks the link, sets their password, and submits the registration form. This triggers Medusa's standard user creation flow.

---

### Step 6 — Roles are automatically assigned

When the user account is created, Medusa emits a `user.created` event. The subscriber at `src/subscribers/user-created.ts` picks this up:

```
user.created event fires
        |
        v
Subscriber: look up mo_invite_role_mapping by email
        |
        +--> No mappings found? Stop. (normal user, no pre-assignment)
        |
        +--> Mappings found?
                |
                v
        For each mapping:
          - Check role still exists and is active
          - Create mo_user_role entry (assigns the role)

        If department or reporting_manager set:
          - Create/update mo_user_attribute entry

        Clean up: delete all mo_invite_role_mapping rows for this email

        Log: "[UAM] Auto-assigned 2 role(s) to new user alice@company.com"
```

The new user is fully configured the moment they log in for the first time.

---

### Step 7 — Invitation disappears from the list

Once the mappings are consumed and deleted, the email no longer appears in the Invitations page. This confirms the invitation has been processed.

---

## Admin Procedures

### Sending a new invitation

1. Go to **Admin → Invitations**
2. Click **"Invite User"**
3. Enter the user's **email** (must match exactly what they'll register with — case-insensitive)
4. Check the roles to assign (only active roles are listed)
5. Optionally enter **Department** and **Reporting Manager**
6. Click **"Send Invite"**
7. The invitation appears in the table immediately

---

### Viewing pending invitations

The Invitations table shows:

| Column | Description |
|---|---|
| Email | The invited user's email |
| Pre-assigned Roles | Role badges showing what will be assigned on acceptance |
| Department | Pre-configured department, if set |
| Invited By | The admin who created the invitation |
| Date | When the invitation was created |

---

### Re-inviting a user

If a user loses their invitation email or it expired, Medusa's native invite system handles re-sending. The role mappings in the UAM system remain stored until the user actually creates an account, so they do not need to be re-created.

To check: if the email still appears in the Invitations table, the role mappings are still pending.

---

### Revoking an invitation

To cancel a pending invitation before the user accepts:

1. Find the user's row in the Invitations table
2. Click the **trash icon** on the right
3. Confirm the revocation

This deletes all `mo_invite_role_mapping` rows for that email. If the user subsequently accepts a Medusa invite link, they will be created as a plain user with no pre-assigned roles.

> Note: Revoking the role mappings does **not** revoke the Medusa invite itself. The user can still create an account — they just won't have pre-assigned roles. To fully block access, also revoke the Medusa invite via the standard Medusa admin interface.

---

### Re-inviting after revocation

If you revoked an invitation by mistake and want to re-create it:

1. The Invitations table will show the email is gone
2. Click **"Invite User"** and fill in the details again
3. If a Medusa invite still exists for the email, the API will skip creating a duplicate invite but will still save the new role mappings

---

### Editing a pending invitation

There is no edit-in-place. To change the roles or department for a pending invitation:

1. **Revoke** the existing invitation (trash icon)
2. **Re-create** it with the correct settings

---

## API Reference

### `GET /admin/invite-roles`

Returns all pending invitations grouped by email.

**Response:**
```json
{
  "invitations": [
    {
      "email": "alice@company.com",
      "roles": [
        { "role_id": "role_abc", "role_name": "Procurement Manager" },
        { "role_id": "role_xyz", "role_name": "Viewer" }
      ],
      "department": "procurement",
      "reporting_manager": "bob@company.com",
      "invited_by": "user_admin_123",
      "created_at": "2026-02-20T10:00:00Z"
    }
  ]
}
```

---

### `POST /admin/invite-roles`

Create a new invitation with pre-assigned roles.

**Request body:**
```json
{
  "email": "alice@company.com",
  "role_ids": ["role_abc", "role_xyz"],
  "department": "procurement",
  "reporting_manager": "bob@company.com"
}
```

**Validation:**
- `email` — Required, must be a valid email address
- `role_ids` — Required, array of at least one role ID; all roles must exist and be active
- `department` — Optional
- `reporting_manager` — Optional

**Error responses:**

| Status | Reason |
|---|---|
| `400` | Invalid email, no roles provided, a role ID doesn't exist, or a role is inactive |
| `409` | Role mappings already exist for this email — revoke them first |

**Success response (`201`):**
```json
{
  "email": "alice@company.com",
  "roles": ["role_abc", "role_xyz"],
  "department": "procurement",
  "reporting_manager": "bob@company.com",
  "mappings_count": 2,
  "invite": { ... }   // Medusa invite object, if created
}
```

---

### `DELETE /admin/invite-roles/:email`

Revoke all pending role mappings for a given email.

**Example:**
```
DELETE /admin/invite-roles/alice%40company.com
```

**Response (`200`):**
```json
{ "deleted": true, "email": "alice@company.com" }
```

---

## Data Model

```
mo_invite_role_mapping
+------------------+-----------+-------------------------------------+
| Column           | Type      | Description                         |
+------------------+-----------+-------------------------------------+
| id               | text (PK) | Auto-generated UUID                 |
| email            | text      | Invited user's email (lowercase)    |
| role_id          | text      | Pre-assigned role ID                |
| department       | text?     | Optional department                 |
| reporting_manager| text?     | Optional reporting manager email    |
| invited_by       | text      | Actor ID of the inviting admin      |
| metadata         | json?     | Reserved for future use             |
| created_at       | timestamp | Auto-set on creation                |
+------------------+-----------+-------------------------------------+
```

One row per role. An invitation with 3 roles creates 3 rows, all sharing the same `email`.

---

## Important Notes

### Email must match exactly

The role assignment is triggered by matching the user's email to the `mo_invite_role_mapping` rows. The comparison is **case-insensitive** (both sides are lowercased). If the user registers with a different email than the one used in the invitation, no roles will be assigned.

### Roles must remain active

At the moment of acceptance (when `processInviteAcceptance` runs), each role is re-validated. If a role was deactivated between the invitation being sent and the user accepting, that role is **skipped** without failing the whole process. Other valid roles are still assigned.

### Mappings are consumed on acceptance

Once a user accepts and their roles are assigned, the mapping rows are deleted. They will not be re-applied if the user is deleted and re-created.

### No invitation required for role assignment

If a user already exists (was created through another flow), you can assign roles directly at **Admin → User Roles** without going through the invitation system.

---

## Troubleshooting

### User accepted but has no roles

**Check 1: Email mismatch**
The email used to register must exactly match (case-insensitively) the email used when creating the invitation. Check `mo_invite_role_mapping` to confirm the stored email.

**Check 2: Roles were deactivated**
If the roles assigned in the invitation were deactivated before the user accepted, they'll be silently skipped. Verify the roles are still active at Admin → Roles.

**Check 3: Subscriber not running**
The subscriber requires Medusa's event system to be working. Check the server logs for `[UAM] Auto-assigned` or `[UAM] Failed to process` messages around the time of acceptance.

**Fix:**
Manually assign roles to the user at **Admin → User Roles**.

---

### Invitation shows 409 conflict

A pending invitation already exists for that email. Either:
- Revoke the existing invitation (trash icon) and re-create it
- The existing invitation is correct — just re-send the invitation email through Medusa's native interface

---

### User received the email but the link has expired

Medusa invite links expire after a configured period (default 7 days). Revoke the existing role mappings, then re-invite the user. The new invite will generate a fresh link.

---

### Invitations page is empty but user was never created

If the invitation was created, the email should remain in the list until the user accepts. If the row is missing:
- The invitation may have been revoked
- The user may have already accepted (mappings are deleted after acceptance)

Check `mo_invite_role_mapping` directly in the database to confirm:
```sql
SELECT * FROM mo_invite_role_mapping WHERE email = 'alice@company.com';
```
