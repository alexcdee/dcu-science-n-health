import { parsePhoneNumberFromString } from "libphonenumber-js";
import { z } from "zod";
import { CONTACT_MAX_LENGTH } from "./config";

const email = z.email();
const PHONE_CHARACTERS = /^\+?[\d\s().-]+$/;

/** Returns the canonical form of an email or phone number, or null if it is neither. */
export function normalizeContact(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > CONTACT_MAX_LENGTH) return null;

  if (value.includes("@")) {
    const lowered = value.toLowerCase();
    return email.safeParse(lowered).success ? lowered : null;
  }

  if (!PHONE_CHARACTERS.test(value)) return null;
  const phone = parsePhoneNumberFromString(value, { defaultCountry: "IE", extract: false });
  return phone?.isValid() ? phone.number : null;
}
