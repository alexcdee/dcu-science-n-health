const list = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

/** True unless the variable is exactly "false". */
const enabledByDefault = (name: string) => process.env[name]?.trim().toLowerCase() !== "false";

export const requireVerification = () => enabledByDefault("REQUIRE_VERIFICATION");
export const faceValueCap = () => enabledByDefault("FACE_VALUE_CAP");

/** Also the committee allowlist for sign-in roles. */
export const committeeNotifyEmails = () => list(process.env.COMMITTEE_NOTIFY_EMAILS);
export const isCommittee = (email: string | null | undefined) =>
  !!email && committeeNotifyEmails().includes(email.trim().toLowerCase());

/** Where the agreement email goes. Falls back to the new-listing list. */
export const agreementRecipients = () => {
  const own = list(process.env.COMMITTEE_EMAIL);
  return own.length ? own : committeeNotifyEmails();
};

export function siteUrl(): string {
  const url = process.env.AUTH_URL?.trim().replace(/\/+$/, "");
  if (url) return url;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_URL is not set");
  return "http://localhost:3000";
}
export const pageUrl = (path: string) => `${siteUrl()}/tickets${path}`;
