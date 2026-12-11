import nodemailer from "nodemailer"
import type { Transporter } from "nodemailer"
import type { EmailOptions, EmailTemplate } from "./email"
import { errorMessage } from "../lib/errors"

/**
 * SMTP email service (Nodemailer).
 *
 * Supports any SMTP server:
 *   - Microsoft 365  (smtp.office365.com : 587)
 *   - Google Workspace / Gmail  (smtp.gmail.com : 587, use App Password)
 *   - AWS SES  (email-smtp.<region>.amazonaws.com : 587)
 *   - Custom / self-hosted Postfix / Exim
 *
 * Required env vars:
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS
 *
 * Optional:
 *   SMTP_SECURE=true   (use port 465 with TLS — leave false for STARTTLS on 587)
 *   SMTP_FROM_NAME     (sender display name, falls back to EMAIL_FROM_NAME)
 */
class SmtpEmailService {
  private transporter: Transporter | null = null
  private fromEmail: string = ""
  private fromName: string = ""
  private adminUrl: string = ""
  private devMode: boolean = false
  private initialized: boolean = false

  /**
   * Lazy initialisation — deferred to first use instead of import-time.
   * This guarantees that Medusa's loadEnv() has already populated process.env
   * with SMTP_HOST / SMTP_USER / SMTP_PASS before we read them.
   */
  private ensureInitialized() {
    if (this.initialized) return
    this.initialized = true

    this.fromEmail = process.env.EMAIL_FROM || "noreply@example.com"
    this.fromName =
      process.env.EMAIL_FROM_NAME || process.env.SMTP_FROM_NAME || "Cortex"
    this.adminUrl = process.env.ADMIN_URL || "http://localhost:9000/app"

    const host = process.env.SMTP_HOST
    const port = parseInt(process.env.SMTP_PORT || "587", 10)
    const user = process.env.SMTP_USER
    const pass = process.env.SMTP_PASS
    const secure = process.env.SMTP_SECURE === "true" // true only for port 465

    if (!host) {
      console.warn(
        "[SmtpEmailService] SMTP_HOST not set. " +
          "Emails will NOT be delivered — only logged to the console.",
      )
      this.devMode = true
      return
    }
    // SMTP_USER/SMTP_PASS are optional: a local catch-all such as MailHog
    // takes mail without authentication. Real relays need both.
    const auth = user && pass ? { user, pass } : undefined
    if (!auth) {
      console.warn(
        `[SmtpEmailService] No SMTP_USER/SMTP_PASS — sending to ${host}:${port} without authentication.`,
      )
    }

    // Gmail (and many consumer SMTP servers) require FROM to exactly match
    // the authenticated SMTP_USER. If there's a mismatch, auto-correct.
    const isGmailSmtp =
      host.includes("gmail") || host.includes("googlemail")
    if (isGmailSmtp && user && this.fromEmail !== user) {
      console.warn(
        `[SmtpEmailService] Gmail requires FROM to match SMTP_USER. ` +
          `Overriding EMAIL_FROM (${this.fromEmail}) → ${user}`,
      )
      this.fromEmail = user
    }

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      ...(auth ? { auth } : {}),
      // Increase timeouts for slow corporate SMTP servers
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    })

    // Verify so misconfiguration surfaces early
    this.transporter.verify((err) => {
      if (err) {
        console.error("[SmtpEmailService] SMTP connection failed:", errorMessage(err))
      } else {
        console.info(`[SmtpEmailService] SMTP ready — ${host}:${port}`)
      }
    })

    console.info(`[SmtpEmailService] Initialized — provider: SMTP (${host}:${port})`)
  }

  async send(
    options: EmailOptions,
  ): Promise<{ success: boolean; messageId?: string; error?: string }> {
    this.ensureInitialized()

    if (this.devMode || !this.transporter) {
      console.warn("[SmtpEmailService] SMTP not configured — email NOT sent:")
      console.warn(`  To:      ${options.to}`)
      console.warn(`  Subject: ${options.subject}`)
      if (options.text) {
        console.warn(`  Preview: ${options.text.substring(0, 120)}…`)
      }
      return {
        success: false,
        error:
          "SMTP not configured (SMTP_HOST, SMTP_USER, SMTP_PASS required). " +
          "Email was logged to console but not delivered.",
      }
    }

    try {
      const info = await this.transporter.sendMail({
        from: `"${this.fromName}" <${this.fromEmail}>`,
        to: Array.isArray(options.to) ? options.to.join(", ") : options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        replyTo: options.replyTo,
      })

      console.info(`[SmtpEmailService] Sent — messageId: ${info.messageId}`)
      return { success: true, messageId: info.messageId }
    } catch (err: unknown) {
      console.error("[SmtpEmailService] Send error:", errorMessage(err))
      return { success: false, error: errorMessage(err) }
    }
  }

  // ==================== HIGH-LEVEL HELPERS ====================
  // Identical interface to EmailService (Resend) so the factory can swap
  // transparently.

  async sendInvitation(params: {
    email: string
    inviteToken: string
    invitedByName: string
    roles: string[]
    department?: string
    reportingManager?: string
    message?: string
    expiresAt?: Date
    /** Accept link to use instead of the default `/invite?token=` one. */
    inviteUrl?: string
  }): Promise<{ success: boolean; error?: string }> {
    this.ensureInitialized()
    // Medusa's built-in /invite route is under PublicLayout (no auth required).
    // Custom admin routes (e.g. /accept-invite) are protected — unauthenticated
    // visitors get redirected to login and the token is lost.
    // The admin SPA is mounted at /app, so the public invite URL is /app/invite.
    const baseUrl = this.adminUrl.replace(/\/+$/, "") // trim any trailing slash
    const inviteUrl = params.inviteUrl ?? `${baseUrl}/invite?token=${params.inviteToken}`
    const expiryText = params.expiresAt
      ? params.expiresAt.toLocaleDateString("en-IN", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : "7 days from now"

    const template = this.invitationTemplate({
      inviteUrl,
      invitedByName: params.invitedByName,
      roles: params.roles,
      department: params.department,
      reportingManager: params.reportingManager,
      message: params.message,
      expiryText,
    })

    return this.send({ to: params.email, ...template })
  }

  async sendApprovalNotification(params: {
    email: string
    userName: string
    itemType: string
    itemId: string
    itemDescription: string
    amount?: number
    requesterName: string
    actionUrl: string
  }): Promise<{ success: boolean; error?: string }> {
    const template = this.approvalNotificationTemplate(params)
    return this.send({ to: params.email, ...template })
  }

  // ==================== TEMPLATES ====================
  // Shared with the Resend service — same HTML output.

  private invitationTemplate(params: {
    inviteUrl: string
    invitedByName: string
    roles: string[]
    department?: string
    reportingManager?: string
    message?: string
    expiryText: string
  }): EmailTemplate {
    const rolesHtml = params.roles
      .map(
        (r) =>
          `<span style="display:inline-block;background:#e0e7ff;color:#4338ca;padding:3px 10px;border-radius:12px;font-size:13px;margin:2px;">${r}</span>`,
      )
      .join(" ")
    const rolesText = params.roles.join(", ")

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f4f5;">
<table role="presentation" style="width:100%;border-collapse:collapse;">
  <tr><td align="center" style="padding:40px 20px;">
    <table role="presentation" style="width:100%;max-width:600px;border-collapse:collapse;">

      <!-- Header — solid colour (gradients are stripped by Gmail) -->
      <tr><td style="background:#6366f1;padding:40px;border-radius:12px 12px 0 0;text-align:center;">
        <h1 style="margin:0;color:#fff;font-size:26px;font-weight:700;">You're Invited!</h1>
        <p style="margin:8px 0 0;color:#c7d2fe;font-size:15px;">Cortex Access</p>
      </td></tr>

      <!-- Body -->
      <tr><td style="background:#fff;padding:36px;border-radius:0 0 12px 12px;border:1px solid #e5e7eb;">
        <p style="margin:0 0 18px;color:#374151;font-size:16px;line-height:1.6;">Hi there,</p>
        <p style="margin:0 0 18px;color:#374151;font-size:16px;line-height:1.6;">
          <strong>${params.invitedByName}</strong> has invited you to join the Cortex admin panel.
        </p>

        ${
          params.message
            ? `<div style="background:#f3f4f6;border-left:4px solid #6366f1;padding:14px 16px;margin:0 0 20px;border-radius:0 8px 8px 0;">
          <p style="margin:0;color:#4b5563;font-size:14px;font-style:italic;">"${params.message}"</p>
        </div>`
            : ""
        }

        <div style="background:#f9fafb;padding:18px;border-radius:8px;margin:0 0 24px;border:1px solid #e5e7eb;">
          <p style="margin:0 0 10px;color:#6b7280;font-size:13px;text-transform:uppercase;letter-spacing:.05em;font-weight:600;">Your Access</p>
          <div style="margin:0 0 8px;">${rolesHtml}</div>
          ${params.department ? `<p style="margin:8px 0 0;color:#6b7280;font-size:14px;">Department: <strong>${params.department}</strong></p>` : ""}
          ${params.reportingManager ? `<p style="margin:4px 0 0;color:#6b7280;font-size:14px;">Reporting to: <strong>${params.reportingManager}</strong></p>` : ""}
        </div>

        <!-- CTA button — table-based, solid bg colour for full email client support -->
        <table role="presentation" style="width:100%;border-collapse:collapse;">
          <tr><td align="center" style="padding:8px 0 28px;">
            <table role="presentation" style="border-collapse:collapse;">
              <tr><td style="background:#6366f1;border-radius:8px;text-align:center;">
                <a href="${params.inviteUrl}"
                   style="display:inline-block;color:#ffffff;text-decoration:none;padding:14px 36px;font-size:16px;font-weight:600;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;mso-padding-alt:0;">
                  Accept Invitation
                </a>
              </td></tr>
            </table>
          </td></tr>
        </table>

        <p style="margin:0 0 8px;color:#9ca3af;font-size:12px;text-align:center;">Or copy this link into your browser:</p>
        <p style="margin:0 0 24px;font-size:11px;word-break:break-all;text-align:center;background:#f3f4f6;padding:10px;border-radius:6px;color:#6366f1;">
          ${params.inviteUrl}
        </p>

        <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">
        <p style="margin:0;color:#9ca3af;font-size:12px;text-align:center;">
          This invitation expires on <strong>${params.expiryText}</strong>.<br>
          If you didn't expect this, you can safely ignore this email.
        </p>
      </td></tr>

      <tr><td style="padding:20px;text-align:center;">
        <p style="margin:0;color:#9ca3af;font-size:11px;">© ${new Date().getFullYear()} Cortex. All rights reserved.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`

    const text = `You're Invited to Cortex!

${params.invitedByName} has invited you to join the Cortex admin panel.

${params.message ? `Message: "${params.message}"\n` : ""}Role(s): ${rolesText}
${params.department ? `Department: ${params.department}` : ""}
${params.reportingManager ? `Reporting to: ${params.reportingManager}` : ""}

Accept your invitation:
${params.inviteUrl}

This invitation expires on ${params.expiryText}.
If you didn't expect this, you can safely ignore this email.`

    return { subject: `You're invited to join Cortex`, html, text: text.trim() }
  }

  private approvalNotificationTemplate(params: {
    userName: string
    itemType: string
    itemId: string
    itemDescription: string
    amount?: number
    requesterName: string
    actionUrl: string
  }): EmailTemplate {
    const amountText = params.amount
      ? `₹${params.amount.toLocaleString("en-IN")}`
      : ""

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f4f5;">
<table role="presentation" style="width:100%;border-collapse:collapse;">
  <tr><td align="center" style="padding:40px 20px;">
    <table role="presentation" style="width:100%;max-width:600px;border-collapse:collapse;">
      <tr><td style="background:#fff;padding:36px;border-radius:12px;box-shadow:0 4px 6px rgba(0,0,0,.1);">
        <div style="text-align:center;margin-bottom:20px;">
          <span style="display:inline-block;background:#fef3c7;color:#d97706;padding:6px 16px;border-radius:20px;font-size:13px;font-weight:600;">⏳ Pending Approval</span>
        </div>
        <h1 style="margin:0 0 20px;color:#111827;font-size:20px;text-align:center;">${params.itemType} Requires Your Approval</h1>
        <p style="margin:0 0 16px;color:#374151;font-size:16px;">Hi ${params.userName},</p>
        <p style="margin:0 0 20px;color:#374151;font-size:16px;line-height:1.6;">
          <strong>${params.requesterName}</strong> has submitted a ${params.itemType.toLowerCase()} that requires your approval.
        </p>
        <div style="background:#f9fafb;padding:18px;border-radius:8px;margin:0 0 24px;">
          <p style="margin:0 0 6px;color:#111827;font-size:15px;font-weight:600;">${params.itemId}</p>
          <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">${params.itemDescription}</p>
          ${amountText ? `<p style="margin:0;color:#059669;font-size:22px;font-weight:700;">${amountText}</p>` : ""}
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;">
          <tr><td align="center">
            <a href="${params.actionUrl}" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:16px;font-weight:600;">
              Review &amp; Approve
            </a>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`

    const text = `${params.itemType} Requires Your Approval

Hi ${params.userName},

${params.requesterName} has submitted a ${params.itemType.toLowerCase()} that requires your approval.

${params.itemId}
${params.itemDescription}
${amountText ? `Amount: ${amountText}` : ""}

Review and take action:
${params.actionUrl}`

    return {
      subject: `Action Required: ${params.itemType} pending your approval`,
      html,
      text: text.trim(),
    }
  }
}

export default SmtpEmailService
