/**
 * Email service factory.
 *
 * Uses Nodemailer SMTP. When SMTP_HOST/SMTP_USER/SMTP_PASS are set, emails are
 * delivered via SMTP. Otherwise the service logs emails to the console (dev mode).
 *
 * NOTE: SmtpEmailService uses lazy initialisation — it reads env vars on first
 * send(), not at import time. This avoids the race where the module is imported
 * before Medusa's loadEnv() populates process.env.
 *
 * Common SMTP configurations:
 *   Google Workspace: smtp.gmail.com       port 587  SMTP_SECURE=false  (App Password required)
 *   Microsoft 365:    smtp.office365.com   port 587  SMTP_SECURE=false
 *   AWS SES:          email-smtp.<region>.amazonaws.com  port 587
 *   Self-hosted:      your mail server address
 */

import SmtpEmailService from "./email-smtp"

export const emailService = new SmtpEmailService()
