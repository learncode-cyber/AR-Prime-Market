import { describe, it, expect } from "vitest";
import {
  checkWebhookSecret,
  isAllowedAdmin,
} from "../../../supabase/functions/_shared/telegram-auth";

describe("checkWebhookSecret", () => {
  it("accepts only the exact configured secret", () => {
    expect(checkWebhookSecret("s3cret_A-z", "s3cret_A-z")).toBe("ok");
    expect(checkWebhookSecret("s3cret_A-z", "s3cret_A-Z")).toBe("bad");
    expect(checkWebhookSecret("s3cret", "s3cret ")).toBe("bad");
    expect(checkWebhookSecret("s3cret", "")).toBe("bad");
    expect(checkWebhookSecret("s3cret", null)).toBe("bad");
  });
  it("fails CLOSED when no secret is configured (never skips the check)", () => {
    expect(checkWebhookSecret("", "anything")).toBe("not_configured");
    expect(checkWebhookSecret("", "")).toBe("not_configured");
    expect(checkWebhookSecret("", null)).toBe("not_configured");
  });
  it("an empty header never matches a configured secret", () => {
    expect(checkWebhookSecret("x", "")).not.toBe("ok");
  });
});

describe("isAllowedAdmin", () => {
  it("authorises listed ids, as number or string", () => {
    expect(isAllowedAdmin(["123", "456"], "123")).toBe(true);
    expect(isAllowedAdmin(["123", "456"], 456)).toBe(true);
  });
  it("rejects unlisted, empty and missing ids", () => {
    expect(isAllowedAdmin(["123"], "999")).toBe(false);
    expect(isAllowedAdmin(["123"], "")).toBe(false);
    expect(isAllowedAdmin(["123"], null)).toBe(false);
    expect(isAllowedAdmin(["123"], undefined)).toBe(false);
  });
  it("fails CLOSED on an empty allowlist (the sourcing-callback hole)", () => {
    expect(isAllowedAdmin([], "123")).toBe(false);
    expect(isAllowedAdmin([], "")).toBe(false);
  });
  it("does not match by substring or prefix", () => {
    expect(isAllowedAdmin(["12345"], "123")).toBe(false);
    expect(isAllowedAdmin(["123"], "12345")).toBe(false);
  });
});
