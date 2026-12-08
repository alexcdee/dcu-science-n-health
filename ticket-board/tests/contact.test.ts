import { describe, expect, it } from "vitest";
import { normalizeContact } from "@/lib/contact";

describe("normalizeContact", () => {
  it("trims and lowercases an email", () => {
    expect(normalizeContact("  Seller@Example.COM ")).toBe("seller@example.com");
  });

  it.each(["087 123 4567", "087-123-4567", "+353 87 123 4567", "00353871234567"])(
    "converts %s to one international form",
    (input) => expect(normalizeContact(input)).toBe("+353871234567"),
  );

  it("keeps a non-Irish number", () => {
    expect(normalizeContact("+44 7911 123456")).toBe("+447911123456");
  });

  it.each(["", "   ", "hello", "a@b", "123", "call me on 0871234567", "<script>@x.com"])(
    "rejects %j",
    (input) => expect(normalizeContact(input)).toBeNull(),
  );

  it("rejects more than 100 characters", () => {
    expect(normalizeContact(`${"a".repeat(90)}@example.com`)).toBeNull();
  });
});
