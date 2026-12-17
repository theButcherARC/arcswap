/**
 * Transactional email for the password layer (Phase C2): email
 * verification codes and password reset codes.
 *
 * Provider: Resend over its HTTPS API, configured purely by env so
 * no provider account or key is invented in code:
 *   RESEND_API_KEY  API key from resend.com
 *   EMAIL_FROM      verified sender, for example
 *                   "VibeFlow <no-reply@yourdomain>"
 * Until both are set, emailConfigured() is false, sendMail is a
 * no-op that reports not-configured, and the UI says plainly that
 * email codes are not switched on yet. Codes are never logged.
 */

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendMail(data: {
  to: string;
  subject: string;
  text: string;
}): Promise<{ sent: boolean; configured: boolean }> {
  if (!emailConfigured()) return { sent: false, configured: false };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [data.to],
        subject: data.subject,
        text: data.text,
      }),
    });
    return { sent: res.ok, configured: true };
  } catch {
    return { sent: false, configured: true };
  }
}

export function codeEmailText(purpose: "verify" | "reset", code: string): string {
  const line =
    purpose === "verify"
      ? "Use this code to verify your email for VibeFlow:"
      : "Use this code to reset your VibeFlow password:";
  return [
    line,
    "",
    code,
    "",
    "The code expires in 15 minutes. If you did not ask for it, ignore this email. VibeFlow will never ask for this code anywhere else.",
  ].join("\n");
}
