import { z } from "zod";
import { normalizeContact } from "./contact";

const CONTACT_ERROR = "Enter a valid email address or phone number (100 characters at most).";

const contact = z.string(CONTACT_ERROR).transform((value, context) => {
  const normalized = normalizeContact(value);
  if (normalized) return normalized;
  context.addIssue({ code: "custom", message: CONTACT_ERROR });
  return z.NEVER;
});

const consent = z.literal(true, "Please tick the consent box.");
const turnstileToken = z.string("Please complete the human check.");

export const createPostSchema = z.object({
  type: z.enum(["buy", "sell"], "Choose Buying or Selling."),
  contact,
  consent,
  turnstileToken,
});
export const interestSchema = z.object({ contact, consent, turnstileToken });
export const revealSchema = z.object({ turnstileToken });
export const loginSchema = z.object({ password: z.string("Enter the password.").max(200) });
export const adminDeleteSchema = z.object({
  kind: z.enum(["post", "interest"], "Invalid request."),
  id: z.uuid("Invalid request."),
});
