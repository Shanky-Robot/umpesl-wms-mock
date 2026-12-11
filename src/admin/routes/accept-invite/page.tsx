/**
 * Accept Invite page — /app/accept-invite?token=<medusa_invite_token>
 *
 * B.7 — the screen now completes acceptance through the SINGLE unified endpoint
 * `POST /invitations/accept` (B.6). One request atomically provisions the
 * better-auth credential, creates the user, and applies the invitation's roles;
 * the old client-side two-step (`/auth/user/emailpass/register` +
 * `/admin/invites/accept`) is retired.
 *
 * Flow:
 *   - Pre-validates the token on mount via `/store/invite-validate` so expired /
 *     already-used tokens are caught before the user fills the form.
 *   - Email is pre-populated from the invite and read-only (the account email is
 *     server-bound to the invite — the form carries password/profile only).
 *   - On success, surfaces the assigned-role count (and org membership, when the
 *     invite carried one) returned by the endpoint.
 */
import { useEffect, useState } from "react"
import {
  Container,
  Heading,
  Text,
  Input,
  Label,
  Button,
  toast,
  Toaster,
} from "@medusajs/ui"

/** The social providers the accept page can offer for sign-up (Model B). */
const SOCIAL_PROVIDERS: Record<string, { label: string; generic: boolean }> = {
  google: { label: "Google", generic: false },
  github: { label: "GitHub", generic: false },
  zoho: { label: "Zoho", generic: true },
}

/**
 * Registration options as better-auth serialises them (binary fields are
 * base64url strings over the wire; WebAuthn needs real ArrayBuffers).
 */
interface RegisterOptionsJSON {
  challenge: string
  rp: { id?: string; name: string }
  user: { id: string; name: string; displayName: string }
  pubKeyCredParams: PublicKeyCredentialParameters[]
  timeout?: number
  attestation?: AttestationConveyancePreference
  excludeCredentials?: Array<{
    id: string
    type: "public-key"
    transports?: AuthenticatorTransport[]
  }>
  authenticatorSelection?: AuthenticatorSelectionCriteria
}

/**
 * Decode a base64url string into an ArrayBuffer.
 *
 * The WebAuthn API takes binary; better-auth sends base64url. Hand-rolled
 * rather than pulling in `@simplewebauthn/browser` — this page is bundled from
 * cortex-base's deps and that package isn't one of them.
 */
const b64urlToBuf = (value: string): ArrayBuffer => {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/")
  const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

/** Encode an ArrayBuffer as base64url (the shape better-auth expects back). */
const bufToB64url = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf)
  let binary = ""
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
}

const AcceptInvitePage = () => {
  const params = new URLSearchParams(window.location.search)
  const token = params.get("token") || ""
  // Set when returning from the OAuth round-trip (Model B) — the provider id.
  const completeProvider = params.get("complete") || ""

  // ── Token validation state ──────────────────────────────────────────────────
  const [validating, setValidating] = useState(true)
  const [inviteEmail, setInviteEmail] = useState("")
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [loginPolicy, setLoginPolicy] = useState<{
    allowed?: string[]
    forced?: string
  } | null>(null)
  // True while completing a social sign-up after the OAuth redirect returns.
  const [completing, setCompleting] = useState(false)

  // ── Form state ───────────────────────────────────────────────────────────────
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  // Passkey flow: set once `/invitations/accept-passkey` has provisioned the
  // account + session. The invite is consumed at that point, so a retry after a
  // failed WebAuthn ceremony must resume at the ceremony, NOT re-accept.
  const [passkeyAccountReady, setPasskeyAccountReady] = useState(false)
  const [result, setResult] = useState<{
    rolesAssigned?: number
    organizationId?: string
  } | null>(null)

  // ── Mount: either COMPLETE a social sign-up (returning from OAuth) or
  //          validate the token to render the right sign-up UI. ──────────────
  useEffect(() => {
    if (!token) {
      setValidating(false)
      return
    }

    // Returning from "Continue with <provider>": the OAuth session cookie is
    // now set, so finish the accept via the social endpoint.
    if (completeProvider) {
      setCompleting(true)
      fetch("/invitations/accept-social", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      })
        .then((r) => r.json().then((b) => ({ ok: r.ok, b })))
        .then(({ ok, b }) => {
          if (ok && b.success) {
            setResult({
              rolesAssigned: b.roles_assigned,
              organizationId: b.organization_id,
            })
            setDone(true)
          } else {
            setTokenError(
              b?.error?.message ||
                b?.message ||
                "Could not complete sign-up. Please try again."
            )
          }
        })
        .catch(() =>
          setTokenError("Could not complete sign-up. Please try again.")
        )
        .finally(() => {
          setCompleting(false)
          setValidating(false)
        })
      return
    }

    fetch(`/invitations/validate?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.valid) {
          setInviteEmail(data.email || "")
          setLoginPolicy(data.loginPolicy ?? null)
        } else {
          // The endpoint returns `error` as an object ({ code, message, status });
          // render only the message string (an object child crashes React).
          const message =
            typeof data.error === "string"
              ? data.error
              : data.error?.message || "This invitation link is invalid."
          setTokenError(message)
        }
      })
      .catch(() => {
        setTokenError("Could not validate invitation. Please check your connection and try again.")
      })
      .finally(() => setValidating(false))
  }, [token, completeProvider])

  // ── Guard: no token in URL ───────────────────────────────────────────────────
  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ui-bg-subtle p-4">
        <Container className="max-w-md p-8 text-center">
          <div className="mb-4 text-5xl">😕</div>
          <Heading level="h1" className="mb-2">
            Invalid Invitation
          </Heading>
          <Text className="text-ui-fg-subtle mb-6">
            No invitation token found in the URL. Please use the link from your
            invitation email.
          </Text>
          <Button
            variant="secondary"
            onClick={() => (window.location.href = "/app/login")}
          >
            Go to Login
          </Button>
        </Container>
      </div>
    )
  }

  // ── Validating / completing spinner ──────────────────────────────────────────
  if (validating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ui-bg-subtle p-4">
        <Container className="max-w-md p-8 text-center">
          <div className="mb-4 text-3xl">⏳</div>
          <Text className="text-ui-fg-subtle">
            {completing
              ? "Completing your sign-up…"
              : "Validating your invitation…"}
          </Text>
        </Container>
      </div>
    )
  }

  // ── Token error ──────────────────────────────────────────────────────────────
  if (tokenError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ui-bg-subtle p-4">
        <Container className="max-w-md p-8 text-center">
          <div className="mb-4 text-5xl">⚠️</div>
          <Heading level="h1" className="mb-2">
            Invitation Unavailable
          </Heading>
          <Text className="text-ui-fg-subtle mb-6">{tokenError}</Text>
          <Button
            variant="secondary"
            onClick={() => (window.location.href = "/app/login")}
          >
            Go to Login
          </Button>
        </Container>
      </div>
    )
  }

  // ── Submit handler ───────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!firstName.trim() || !lastName.trim()) {
      toast.error("Please enter your first and last name.")
      return
    }
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters.")
      return
    }
    if (password !== confirm) {
      toast.error("Passwords do not match.")
      return
    }

    setSubmitting(true)
    try {
      // ── Single unified accept (B.6) ───────────────────────────────────────
      // One request: provision credential → create user → apply roles. The
      // account email is server-bound to the invite, so only the token +
      // password + profile are sent.
      const res = await fetch("/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          password,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        }),
      })

      const body = await res.json().catch(() => ({}))

      if (res.ok && body.success) {
        setResult({
          rolesAssigned: body.roles_assigned,
          organizationId: body.organization_id,
        })
        setDone(true)
        return
      }

      // ── Error surfacing ───────────────────────────────────────────────────
      const msg: string = body?.error?.message || body?.message || ""

      if (/expired/i.test(msg)) {
        toast.error(
          "This invitation link has expired. " +
            "Please ask your administrator to send a new invite.",
        )
      } else if (/already been used/i.test(msg) || /not found/i.test(msg)) {
        toast.error(
          "This invitation link is invalid or has already been used. " +
            "If you already completed setup, go to Login.",
        )
      } else if (/already exists/i.test(msg)) {
        toast.error(
          "An account for this email already exists. Please go to Login.",
        )
      } else {
        toast.error(
          msg ||
            "Failed to accept invitation. Please try again or contact your administrator.",
        )
      }
    } catch {
      toast.error("An unexpected error occurred. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  // ── Model B — choose the sign-up method from the invite's policy ──────────
  const policyAllowed = loginPolicy?.allowed ?? []
  const forced = loginPolicy?.forced
  const emailpassAllowed = forced
    ? forced === "emailpass"
    : policyAllowed.length === 0 || policyAllowed.includes("emailpass")
  const socialMethods = (forced ? [forced] : policyAllowed).filter(
    (m) => m in SOCIAL_PROVIDERS
  )
  const passkeyAllowed = forced
    ? forced === "passkey"
    : policyAllowed.includes("passkey")

  /**
   * Passkey sign-up (018 / Model B for passkey).
   *
   * Two server steps, because better-auth gates passkey registration behind a
   * session and the invitee has neither an account nor a session yet:
   *
   *   1. `POST /invitations/accept-passkey` — provisions the account with a
   *      generated hidden password, mints a better-auth session, applies the
   *      login policy, and returns the session cookie.
   *   2. the WebAuthn ceremony against `/better-auth/passkey/*`, which that
   *      session authorises.
   *
   * Step 1 consumes the invite, so it is skipped on retry (see
   * {@link passkeyAccountReady}) — otherwise a failed ceremony would strand the
   * user on "invitation already used".
   */
  const handlePasskey = async () => {
    if (!firstName.trim() || !lastName.trim()) {
      toast.error("Please enter your first and last name.")
      return
    }
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      toast.error(
        "This browser doesn't support passkeys. Try Chrome, Edge, or Safari."
      )
      return
    }

    setSubmitting(true)
    try {
      // ── 1. Provision account + session (once) ─────────────────────────────
      if (!passkeyAccountReady) {
        const res = await fetch("/invitations/accept-passkey", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            first_name: firstName.trim(),
            last_name: lastName.trim(),
          }),
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok || !body.success) {
          toast.error(
            body?.error?.message ||
              body?.message ||
              "Could not start passkey setup. Please try again."
          )
          return
        }
        setResult({
          rolesAssigned: body.roles_assigned,
          organizationId: body.organization_id,
        })
        setPasskeyAccountReady(true)
      }

      // ── 2. Fetch registration options (session-gated; GET, not POST) ──────
      // `authenticatorAttachment` is deliberately NOT pinned to "platform" —
      // that would exclude roaming authenticators (security keys, phones). The
      // browser's own picker offers whatever the device supports.
      const optionsRes = await fetch(
        "/better-auth/passkey/generate-register-options",
        { credentials: "include" }
      )
      if (!optionsRes.ok) {
        toast.error(
          "Your account was created, but passkey setup could not start. " +
            "Use “Try again” below."
        )
        return
      }
      const options = (await optionsRes.json()) as RegisterOptionsJSON

      // ── 3. Browser ceremony ───────────────────────────────────────────────
      const credential = (await navigator.credentials.create({
        publicKey: {
          ...options,
          challenge: b64urlToBuf(options.challenge),
          user: {
            ...options.user,
            id: b64urlToBuf(options.user.id),
          },
          excludeCredentials: options.excludeCredentials?.map((c) => ({
            ...c,
            id: b64urlToBuf(c.id),
          })),
        },
      })) as PublicKeyCredential | null

      if (!credential) {
        toast.error("Passkey setup was cancelled. Use “Try again” below.")
        return
      }
      const attestation = credential.response as AuthenticatorAttestationResponse

      // ── 4. Verify with the server ─────────────────────────────────────────
      const verifyRes = await fetch(
        "/better-auth/passkey/verify-registration",
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `${firstName.trim()}'s passkey`,
            response: {
              id: credential.id,
              rawId: bufToB64url(credential.rawId),
              type: credential.type,
              authenticatorAttachment:
                credential.authenticatorAttachment ?? undefined,
              clientExtensionResults: credential.getClientExtensionResults(),
              response: {
                clientDataJSON: bufToB64url(attestation.clientDataJSON),
                attestationObject: bufToB64url(attestation.attestationObject),
                transports:
                  typeof attestation.getTransports === "function"
                    ? attestation.getTransports()
                    : undefined,
              },
            },
          }),
        }
      )

      if (!verifyRes.ok) {
        const vb = await verifyRes.json().catch(() => ({}))
        toast.error(
          vb?.message ||
            "Could not register the passkey. Use “Try again” below."
        )
        return
      }

      setDone(true)
    } catch (err) {
      // A user-cancelled / timed-out ceremony surfaces as a DOMException.
      const name = err instanceof DOMException ? err.name : ""
      toast.error(
        name === "NotAllowedError"
          ? "Passkey setup was cancelled or timed out. Use “Try again” below."
          : "An unexpected error occurred during passkey setup."
      )
    } finally {
      setSubmitting(false)
    }
  }

  /** Kick off the OAuth round-trip for a social sign-up. */
  const handleSocial = async (provider: string) => {
    const callbackURL = `/app/accept-invite?token=${encodeURIComponent(
      token
    )}&complete=${provider}`
    const generic = SOCIAL_PROVIDERS[provider]?.generic
    const endpoint = generic
      ? "/better-auth/sign-in/oauth2"
      : "/better-auth/sign-in/social"
    const payload = generic
      ? { providerId: provider, callbackURL }
      : { provider, callbackURL }
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (data?.url) {
        // `assign()` rather than `location.href = …`: the lint rule treats the
        // href setter as an illegal mutation, and assign() is the equivalent
        // navigation with the same history behaviour.
        window.location.assign(data.url as string)
      } else {
        toast.error("Could not start sign-in. Please try again.")
      }
    } catch {
      toast.error("Could not start sign-in. Please try again.")
    }
  }

  // ── Success ───────────────────────────────────────────────────────────────
  if (done) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ui-bg-subtle p-4">
        <Container className="max-w-md p-8 text-center">
          <div className="mb-4 text-5xl">🎉</div>
          <Heading level="h1" className="mb-2">
            Account Created!
          </Heading>
          <Text className="text-ui-fg-subtle mb-6">
            Your account has been set up
            {typeof result?.rolesAssigned === "number" && result.rolesAssigned > 0
              ? ` with ${result.rolesAssigned} role${
                  result.rolesAssigned === 1 ? "" : "s"
                } assigned`
              : ""}
            {result?.organizationId
              ? " and your organization membership applied"
              : ""}
            . You can now log in.
          </Text>
          <Button onClick={() => (window.location.href = "/app/login")}>
            Go to Login
          </Button>
        </Container>
      </div>
    )
  }

  // ── Accept form ───────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen items-center justify-center bg-ui-bg-subtle p-4">
      <Toaster />
      <div className="w-full max-w-lg">
        {/* Gradient header */}
        <div className="rounded-t-xl bg-gradient-to-r from-indigo-600 to-purple-600 p-8 text-center">
          <Heading level="h1" className="text-white">
            Welcome to Cortex
          </Heading>
          <Text className="mt-1 text-indigo-100">
            You&apos;ve been invited — set up your account below
          </Text>
        </div>

        {/* Form */}
        <Container className="rounded-t-none p-6">
          {emailpassAllowed ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Heading level="h2" className="mb-4 text-base">
              Create your account
            </Heading>

            {/* Email — read-only, pre-populated from invite */}
            <div>
              <Label>Email</Label>
              <Input
                className="mt-1 bg-ui-bg-disabled"
                type="email"
                value={inviteEmail}
                readOnly
                disabled
              />
              <Text className="mt-1 text-xs text-ui-fg-muted">
                This is the email address the invitation was sent to.
              </Text>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>
                  First name <span className="text-red-500">*</span>
                </Label>
                <Input
                  className="mt-1"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Jane"
                  autoComplete="given-name"
                  required
                />
              </div>
              <div>
                <Label>
                  Last name <span className="text-red-500">*</span>
                </Label>
                <Input
                  className="mt-1"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Smith"
                  autoComplete="family-name"
                  required
                />
              </div>
            </div>

            <div>
              <Label>
                Password <span className="text-red-500">*</span>
              </Label>
              <Input
                className="mt-1"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                autoComplete="new-password"
                required
              />
            </div>

            <div>
              <Label>
                Confirm password <span className="text-red-500">*</span>
              </Label>
              <Input
                className="mt-1"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                autoComplete="new-password"
                required
              />
              {confirm && password !== confirm && (
                <Text className="mt-1 text-xs text-red-500">
                  Passwords do not match
                </Text>
              )}
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={submitting || (!!confirm && password !== confirm)}
            >
              {submitting
                ? "Creating account…"
                : "Create Account & Accept Invite"}
            </Button>

            <Text className="text-center text-xs text-ui-fg-muted">
              Already have an account?{" "}
              <a href="/app/login" className="text-indigo-600 hover:underline">
                Log in
              </a>
            </Text>
          </form>
          ) : passkeyAllowed ? (
            <div className="space-y-4">
              <Heading level="h2" className="mb-1 text-base">
                Create your account
              </Heading>

              <div>
                <Label>Email</Label>
                <Input
                  className="mt-1 bg-ui-bg-disabled"
                  type="email"
                  value={inviteEmail}
                  readOnly
                  disabled
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>
                    First name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    className="mt-1"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Jane"
                    autoComplete="given-name"
                    disabled={passkeyAccountReady}
                    required
                  />
                </div>
                <div>
                  <Label>
                    Last name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    className="mt-1"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Smith"
                    autoComplete="family-name"
                    disabled={passkeyAccountReady}
                    required
                  />
                </div>
              </div>

              <Text className="text-sm text-ui-fg-subtle">
                This invitation requires a passkey. You&apos;ll be prompted to
                use your device&apos;s fingerprint, face, screen lock, or
                security key — there&apos;s no password to remember.
              </Text>

              <Button
                type="button"
                className="w-full"
                onClick={handlePasskey}
                disabled={submitting}
              >
                {submitting
                  ? "Setting up your passkey…"
                  : passkeyAccountReady
                    ? "Try again"
                    : "Create Account & Add Passkey"}
              </Button>

              {passkeyAccountReady && (
                <Text className="text-center text-xs text-ui-fg-muted">
                  Your account was created — only the passkey step is left.
                </Text>
              )}

              <Text className="text-center text-xs text-ui-fg-muted">
                Already have an account?{" "}
                <a href="/app/login" className="text-indigo-600 hover:underline">
                  Log in
                </a>
              </Text>
            </div>
          ) : socialMethods.length > 0 ? (
            <div className="space-y-4">
              <Heading level="h2" className="mb-1 text-base">
                Create your account
              </Heading>
              <div>
                <Label>Email</Label>
                <Input
                  className="mt-1 bg-ui-bg-disabled"
                  type="email"
                  value={inviteEmail}
                  readOnly
                  disabled
                />
              </div>
              <Text className="text-sm text-ui-fg-subtle">
                This invitation requires you to sign up with{" "}
                {socialMethods
                  .map((m) => SOCIAL_PROVIDERS[m].label)
                  .join(" or ")}
                . Use the account for{" "}
                <span className="font-medium">{inviteEmail}</span>.
              </Text>
              {socialMethods.map((m) => (
                <Button
                  key={m}
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => handleSocial(m)}
                >
                  Continue with {SOCIAL_PROVIDERS[m].label}
                </Button>
              ))}
              <Text className="text-center text-xs text-ui-fg-muted">
                Already have an account?{" "}
                <a
                  href="/app/login"
                  className="text-indigo-600 hover:underline"
                >
                  Log in
                </a>
              </Text>
            </div>
          ) : (
            <div className="space-y-3 py-4 text-center">
              <div className="text-3xl">🔒</div>
              <Text className="text-sm text-ui-fg-subtle">
                This invitation&apos;s sign-in method isn&apos;t available here.
                Please contact your administrator.
              </Text>
            </div>
          )}
        </Container>
      </div>
    </div>
  )
}

export default AcceptInvitePage
