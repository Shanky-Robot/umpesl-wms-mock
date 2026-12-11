export interface EmailOptions {
  to: string | string[]
  subject: string
  html: string
  text?: string
  replyTo?: string
}

export interface EmailTemplate {
  subject: string
  html: string
  text: string
}

/**
 * Legacy stub — kept for type exports only.
 * Email delivery is now handled by SmtpEmailService (email-smtp.ts) via the factory.
 */
class EmailService {
  private fromEmail: string
  private fromName: string
  private adminUrl: string

  constructor() {
    this.fromEmail = process.env.EMAIL_FROM || "noreply@example.com"
    this.fromName = process.env.EMAIL_FROM_NAME || "Cortex"
    this.adminUrl = process.env.ADMIN_URL || "http://localhost:9000/app"
    console.warn("[EmailService] Using legacy stub — use email-factory instead.")
  }

  async send(
    options: EmailOptions,
  ): Promise<{ success: boolean; messageId?: string; error?: string }> {
    console.log("[EmailService] Email (stub log mode):")
    console.log(`  To: ${options.to}`)
    console.log(`  Subject: ${options.subject}`)
    if (options.text) {
      console.log(`  Preview: ${options.text.substring(0, 120)}...`)
    }
    return { success: true, messageId: "stub-mode" }
  }

  // ==================== INVITATION ====================

  async sendInvitation(params: {
    email: string
    inviteToken: string
    invitedByName: string
    roles: string[]
    department?: string
    reportingManager?: string
    message?: string
    expiresAt?: Date
  }): Promise<{ success: boolean; error?: string }> {
    const inviteUrl = `${this.adminUrl}/accept-invite?token=${params.inviteToken}`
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

  // ==================== APPROVAL NOTIFICATION ====================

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

      <tr><td style="background:linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%);padding:40px;border-radius:12px 12px 0 0;text-align:center;">
        <h1 style="margin:0;color:#fff;font-size:26px;font-weight:700;">You're Invited! 🎉</h1>
        <p style="margin:8px 0 0;color:#c7d2fe;font-size:15px;">Cortex Access</p>
      </td></tr>

      <tr><td style="background:#fff;padding:36px;border-radius:0 0 12px 12px;box-shadow:0 4px 6px rgba(0,0,0,.1);">
        <p style="margin:0 0 18px;color:#374151;font-size:16px;line-height:1.6;">
          Hi there,
        </p>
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

        <div style="background:#f9fafb;padding:18px;border-radius:8px;margin:0 0 24px;">
          <p style="margin:0 0 10px;color:#6b7280;font-size:13px;text-transform:uppercase;letter-spacing:.05em;font-weight:600;">Your Access</p>
          <div style="margin:0 0 8px;">${rolesHtml}</div>
          ${params.department ? `<p style="margin:8px 0 0;color:#6b7280;font-size:14px;">Department: <strong>${params.department}</strong></p>` : ""}
          ${params.reportingManager ? `<p style="margin:4px 0 0;color:#6b7280;font-size:14px;">Reporting to: <strong>${params.reportingManager}</strong></p>` : ""}
        </div>

        <table role="presentation" style="width:100%;border-collapse:collapse;">
          <tr><td align="center" style="padding:8px 0 28px;">
            <a href="${params.inviteUrl}" style="display:inline-block;background:linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%);color:#fff;text-decoration:none;padding:14px 36px;border-radius:8px;font-size:16px;font-weight:600;box-shadow:0 4px 14px rgba(99,102,241,.4);">
              Accept Invitation
            </a>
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

    return {
      subject: `You're invited to join Cortex`,
      html,
      text: text.trim(),
    }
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

export default EmailService
