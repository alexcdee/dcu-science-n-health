import nodemailer from "nodemailer";

const TIMEOUT_MS = 10_000;

/** Plain text only, so nothing a user typed can be turned into markup. Sent through Gmail. */
export async function sendEmail(input: { to: string[]; subject: string; text: string }): Promise<void> {
  const user = process.env.GMAIL_USER?.trim();
  // Google shows app passwords in groups of four with spaces; the spaces are not part of it.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!user || !pass) throw new Error("GMAIL_USER or GMAIL_APP_PASSWORD is not set");
  if (input.to.length === 0) throw new Error("No email recipients");

  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  try {
    await transport.sendMail({ from: `Ticket board <${user}>`, ...input });
  } catch (error) {
    // The code only: the full message can echo addresses.
    throw new Error(`Gmail refused the email (${(error as { code?: string }).code ?? "unknown"})`);
  }
}

/** For notices where failing must not break the request that triggered them. */
export async function sendEmailQuietly(input: Parameters<typeof sendEmail>[0]): Promise<boolean> {
  try {
    await sendEmail(input);
    return true;
  } catch (error) {
    console.error("Email not sent:", (error as Error).message);
    return false;
  }
}
