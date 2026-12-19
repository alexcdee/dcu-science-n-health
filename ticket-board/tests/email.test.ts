import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async () => ({})));
const create = vi.hoisted(() => vi.fn(() => ({ sendMail: send })));
vi.mock("nodemailer", () => ({ default: { createTransport: create } }));

import { sendEmail, sendEmailQuietly } from "@/lib/email";

beforeEach(() => {
  send.mockClear();
  create.mockClear();
  vi.stubEnv("GMAIL_USER", "society@gmail.com");
  vi.stubEnv("GMAIL_APP_PASSWORD", "abcd efgh ijkl mnop");
});
afterEach(() => vi.unstubAllEnvs());

describe("email", () => {
  it("sends plain text through Gmail, with the app password's spaces removed", async () => {
    await sendEmail({ to: ["a@example.com", "b@example.com"], subject: "Hi", text: "Body" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ host: "smtp.gmail.com", secure: true, auth: { user: "society@gmail.com", pass: "abcdefghijklmnop" } }),
    );
    expect(send).toHaveBeenCalledWith({
      from: "Ticket board <society@gmail.com>", to: ["a@example.com", "b@example.com"], subject: "Hi", text: "Body",
    });
  });

  it("fails without leaking the server's message, and the quiet version just says no", async () => {
    send.mockRejectedValueOnce(Object.assign(new Error("550 nobody@secret.example rejected"), { code: "EENVELOPE" }));
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(sendEmail({ to: ["a@example.com"], subject: "s", text: "t" })).rejects.toThrow("Gmail refused the email (EENVELOPE)");
    send.mockRejectedValueOnce(new Error("550 nobody@secret.example rejected"));
    expect(await sendEmailQuietly({ to: ["a@example.com"], subject: "s", text: "t" })).toBe(false);
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret.example");
  });

  it("refuses to send when not configured or with nobody to send to", async () => {
    await expect(sendEmail({ to: [], subject: "s", text: "t" })).rejects.toThrow("No email recipients");
    vi.stubEnv("GMAIL_APP_PASSWORD", "");
    await expect(sendEmail({ to: ["a@example.com"], subject: "s", text: "t" })).rejects.toThrow("not set");
  });
});
