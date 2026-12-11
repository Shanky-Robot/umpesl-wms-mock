import * as dotenv from "dotenv"
import nodemailer from "nodemailer"
import * as path from "path"

// Load .env from project root
dotenv.config({ path: path.resolve(__dirname, "../.env") })

async function testGmailSmtp() {
  console.log("\n╔════════════════════════════════════════════════════════╗")
  console.log("║           GMAIL SMTP TEST                              ║")
  console.log("╚════════════════════════════════════════════════════════╝\n")

  const config = {
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT || "587"),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
  }

  console.log("Configuration:")
  console.log(`  Host:   ${config.host}`)
  console.log(`  Port:   ${config.port}`)
  console.log(`  Secure: ${config.secure}`)
  console.log(`  User:   ${config.user || "(NOT SET)"}`)
  console.log(
    `  Pass:   ${config.pass ? "*".repeat(Math.max(0, config.pass.length - 4)) + config.pass.slice(-4) : "(NOT SET)"}`,
  )
  console.log("")

  if (!config.user || !config.pass) {
    console.error("❌ SMTP_USER and SMTP_PASS must be set in .env")
    process.exit(1)
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  })

  // Step 1: Verify connection
  console.log("Step 1: Verifying SMTP connection...")
  try {
    await transporter.verify()
    console.log("  ✅ Connection verified!\n")
  } catch (error: any) {
    console.log(`  ❌ Connection failed: ${error.message}\n`)

    if (
      error.message.includes("Invalid login") ||
      error.message.includes("Username and Password not accepted")
    ) {
      console.log("  💡 Check that:")
      console.log(
        "     - You're using an App Password, not your regular Gmail password",
      )
      console.log("     - 2-Step Verification is enabled on your Google account")
      console.log(
        "     - Generate one at: https://myaccount.google.com/apppasswords",
      )
    }
    process.exit(1)
  }

  // Step 2: Send test email
  const testEmail = process.argv[2] || config.user
  console.log("Step 2: Sending test email...")
  console.log(`  To:   ${testEmail}`)
  console.log(`  From: ${config.user}`)

  try {
    const info = await transporter.sendMail({
      from: `"MO System Test" <${config.user}>`,
      to: testEmail,
      subject: "✅ Gmail SMTP Test - It Works!",
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #22c55e;">✅ Success!</h1>
          <p>Your Gmail SMTP configuration is working correctly.</p>
          <p>Sent at: <strong>${new Date().toLocaleString()}</strong></p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
          <p style="color: #6b7280; font-size: 12px;">
            SMTP Host: ${config.host}<br>
            SMTP Port: ${config.port}<br>
            From: ${config.user}
          </p>
        </div>
      `,
      text: "Your Gmail SMTP configuration is working correctly!",
    })

    console.log(`  ✅ Email sent!`)
    console.log(`  Message ID: ${info.messageId}`)
    console.log(`  Response:   ${info.response}`)
    console.log("")
    console.log("📬 Check your inbox (and spam folder) for the test email!")
  } catch (error: any) {
    console.log(`  ❌ Send failed: ${error.message}`)
    process.exit(1)
  }

  console.log(
    "\n════════════════════════════════════════════════════════════\n",
  )
}

testGmailSmtp()
