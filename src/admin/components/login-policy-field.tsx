/**
 * Login-method restriction control for the invite drawer (card 018).
 *
 * Renders a checkbox per known sign-in method; the checked set becomes the
 * invite's `allowed` list. Leaving everything unchecked means "no restriction"
 * (the invitee may use any enabled method). The method vocabulary + labels come
 * from `lib/auth/login-methods.ts` — the same source the server enforces
 * against — so the UI and enforcement can never disagree on the method names.
 *
 * Injected into the plugin's invite drawer through the Users-console provider
 * seam (`renderLoginPolicyField`), mirroring the manager typeahead.
 *
 * NOTE (increment 1): only the `allowed` list is captured here. `forced` has no
 * UI yet — a single-method allow-list already restricts sign-in server-side; a
 * dedicated "force this method" control lands with the accept-UI work.
 * `require2fa` has no UI and is rejected by the invite routes (not enforced).
 */

import { Checkbox } from "@medusajs/ui"

import {
  LOGIN_METHODS,
  LOGIN_METHOD_LABELS,
  type LoginMethod,
} from "../../lib/auth/login-methods"

/**
 * Methods offered as a restriction, i.e. those the server actually enforces.
 *
 * `passkey` is excluded: the `/auth/session/token` bridge only policy-checks
 * SOCIAL providers, so a passkey session bypasses the check and the
 * restriction would not hold. Offering the checkbox would promise enforcement
 * the server does not deliver — worse than not offering it, because the
 * inviter would believe the account is locked to passkey. Re-add this method
 * once the bridge gates non-social sign-ins too; see the enforcement-status
 * table in `lib/auth/login-methods.ts`.
 */
const SELECTABLE_LOGIN_METHODS = LOGIN_METHODS.filter(
  (method) => method !== "passkey"
)

export interface LoginPolicyValue {
  allowed: string[]
  forced?: string
}

export interface LoginPolicyFieldProps {
  value: LoginPolicyValue
  onChange: (value: LoginPolicyValue) => void
  disabled?: boolean
}

export const LoginPolicyField = ({
  value,
  onChange,
  disabled,
}: LoginPolicyFieldProps) => {
  const toggle = (method: LoginMethod, checked: boolean) => {
    const set = new Set(value.allowed)
    if (checked) {
      set.add(method)
    } else {
      set.delete(method)
    }
    onChange({ ...value, allowed: [...set] })
  }

  return (
    <div className="space-y-2 rounded-lg border p-3">
      {SELECTABLE_LOGIN_METHODS.map((method) => (
        <label
          key={method}
          className="flex cursor-pointer items-center gap-2"
        >
          <Checkbox
            checked={value.allowed.includes(method)}
            disabled={disabled}
            onCheckedChange={(checked) => toggle(method, checked === true)}
          />
          <span className="text-sm">{LOGIN_METHOD_LABELS[method]}</span>
        </label>
      ))}
    </div>
  )
}

export default LoginPolicyField
