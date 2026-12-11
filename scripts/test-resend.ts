/**
 * Resend configuration diagnostic script.
 *
 * Usage:
 *   npx ts-node --esm scripts/test-resend.ts
 *   # or, if ts-node isn't available:
 *   node --loader ts-node/esm scripts/test-resend.ts
 *
 * Reads from .env automatically.
 */

import { config } from "dotenv"
import { Resend } from "resend"

config()

async function main() {
  const apiKey = process.env.RESEND_API_KEY
  const fromEmail = process.env.EMAIL_FROM || "onboarding@resend.dev"
  const allowedEmail = process.env.RESEND_ALLOWED_EMAIL

  console.log("\n══════════════════════════════════════════")
  console.log("  RESEND DIAGNOSTIC")
  console.log("══════════════════════════════════════════")
  console.log("API key :", apiKey ? `${apiKey.substring(0, 10)}… (${apiKey.length} chars)` : "NOT SET ❌")
  console.log("From    :", fromEmail)
  console.log("Allowed :", allowedEmail || "NOT SET")

  if (!apiKey) {
    console.log("\n❌  RESEND_API_KEY is missing — add it to .env")
    process.exit(1)
  }

  if (!apiKey.startsWith("re_")) {
    console.log("\n❌  API key doesn't look like a Resend key (should start with 're_')")
    process.exit(1)
  }

  const resend = new Resend(apiKey)

  // ── 1. Verify key by listing domains ──────────────────────────────────────
  console.log("\n── Checking API key via domains list…")
  try {
    const { data, error } = await resend.domains.list()
    if (error) {
      console.log("❌  API key invalid:", error.message)
      process.exit(1)
    }
    const domains = data?.data ?? []
    console.log("✓  API key is valid")
    if (domains.length === 0) {
      console.log("⚠️  No domains verified. You can only send to your own email address.")
      console.log("   → https://resend.com/domains to add one.")
    } else {
      console.log(`✓  Verified domains (${domains.length}):`)
      for (const d of domains) {
        console.log(`     ${d.status === "verified" ? "✓" : "○"} ${d.name} (${d.status})`)
      }
    }
  } catch (err: any) {
    console.log("❌  Failed to list domains:", err.message)
    process.exit(1)
  }

  // ── 2. Determine effective recipient ──────────────────────────────────────
  const testRecipient = allowedEmail || "delivered@resend.dev"
  const usingDevSender = fromEmail === "onboarding@resend.dev"

  console.log("\n── Send test…")
  console.log("   From :", fromEmail)
  console.log("   To   :", testRecipient)
  if (usingDevSender && allowedEmail) {
    console.log("   (dev redirect active — original recipient shown in banner)")
  }

  try {
    const { data, error } = await resend.emails.send({
      from: `MO System Test <${fromEmail}>`,
      to: [testRecipient],
      subject: "✓ Resend diagnostic — config OK",
      html: `
        <div style="font-family:sans-serif;max-width:480px;padding:24px;">
          <h2 style="color:#6366f1;">Resend config looks good!</h2>
          <p>This test was sent at <strong>${new Date().toISOString()}</strong>.</p>
          <p><strong>From:</strong> ${fromEmail}</p>
          <p><strong>To:</strong> ${testRecipient}</p>
        </div>`,
      text: `Resend config OK. Sent at ${new Date().toISOString()}. From: ${fromEmail}, To: ${testRecipient}`,
    })

    if (error) {
      console.log("❌  Send failed:", error.message)
      diagnose(error.message, fromEmail)
    } else {
      console.log("✓  Sent! Message ID:", data?.id)
      console.log(`\n   Check inbox: ${testRecipient}`)
    }
  } catch (err: any) {
    console.log("❌  Exception:", err.message)
  }

  console.log("\n══════════════════════════════════════════\n")
}

function diagnose(msg: string, fromEmail: string) {
  const m = msg.toLowerCase()
  if (m.includes("testing emails") || m.includes("own email")) {
    console.log(`
  ┌─────────────────────────────────────────────────────────────┐
  │  FIX: sender onboarding@resend.dev is test-only              │
  │  It can only deliver to your own Resend account email.       │
  │                                                              │
  │  Option A — Dev workaround (immediate):                      │
  │    Add to .env:                                              │
  │      RESEND_ALLOWED_EMAIL=<your-resend-account-email>        │
  │    The email service will redirect all sends to that address.│
  │                                                              │
  │  Option B — Production (verify your domain):                 │
  │    1. https://resend.com/domains → Add Domain                │
  │    2. Add the DNS records Resend gives you                   │
  │    3. Change EMAIL_FROM=noreply@cidroy.com in .env           │
  └─────────────────────────────────────────────────────────────┘`)
  } else if (m.includes("unauthorized") || m.includes("api_key")) {
    console.log("  → API key is invalid. Regenerate at https://resend.com/api-keys")
  } else if (m.includes("rate") || m.includes("limit")) {
    console.log("  → Rate limit hit. Free tier: 100/day, 3000/month.")
  } else if (fromEmail !== "onboarding@resend.dev" && !m.includes("verified")) {
    console.log(`
  → The sender domain "${fromEmail.split("@")[1]}" may not be verified.
    Verify it at https://resend.com/domains, or switch back to:
    EMAIL_FROM=onboarding@resend.dev  (+ RESEND_ALLOWED_EMAIL for redirect)`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
