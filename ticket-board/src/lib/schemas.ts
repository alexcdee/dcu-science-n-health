import { z } from "zod";
import { MAX_NAME_LENGTH, MESSAGE_MAX_LENGTH } from "./config";

const turnstileToken = z.string("Please complete the human check.");
const name = z.string("Enter your name.").trim().min(1, "Enter your name.").max(MAX_NAME_LENGTH);
const email = z
  .string("Enter a valid email address.")
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address.").max(254));

const money = z
  .string("Enter an amount like 25 or 25.50.")
  .trim()
  .regex(/^\d{1,5}(\.\d{1,2})?$/, "Enter an amount like 25 or 25.50.")
  .transform((value) => Math.round(Number(value) * 100));

const today = () => new Date().toISOString().slice(0, 10);
const eventDate = z
  .string("Enter the event date.")
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the event date.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter the event date.")
  .refine((value) => value >= today(), "That event has already happened.");

export const signinSchema = z.object({
  email,
  next: z
    .string()
    .regex(/^\/[A-Za-z0-9/_-]*$/)
    .max(100)
    .optional(),
  turnstileToken,
});

export const listingSchema = z.object({
  yourName: name,
  event: z
    .string("Enter the event name.")
    .trim()
    .transform((value) => value.replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Enter the event name.").max(120)),
  eventDate,
  holderName: name,
  holderEmail: email,
  askingPrice: money,
  consent: z.literal(true, "Please tick the consent box."),
  turnstileToken,
});

export const priceSchema = z.object({ askingPrice: money });

export const requestSchema = z.object({ name, turnstileToken });

export const actionSchema = z.object({
  action: z.enum(["accept", "agree", "paid", "received", "got", "cancel"], "Invalid request."),
});

export const messageSchema = z.object({
  body: z
    .string("Write a message.")
    .trim()
    .min(1, "Write a message.")
    .max(MESSAGE_MAX_LENGTH, `Messages can be ${MESSAGE_MAX_LENGTH} characters at most.`),
});

export const reportSchema = z.object({ messageId: z.uuid("Invalid request.") });

export const decideTokenSchema = z.object({
  token: z.string().max(600),
  by: email.optional(),
});
export const removeSchema = z.object({ ticketId: z.uuid("Invalid request.") });

export const decideSchema = z.object({
  ticketId: z.uuid("Invalid request."),
  decision: z.enum(["verified", "rejected"], "Invalid request."),
});

export const loginSchema = z.object({ password: z.string("Enter the password.").max(200) });
export const adminActionSchema = z.object({
  kind: z.enum(["cancelDeal", "removeListing"], "Invalid request."),
  id: z.uuid("Invalid request."),
});
