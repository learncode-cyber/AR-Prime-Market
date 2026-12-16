import { describe, it, expect } from "vitest";
import { isSafeWebhookUrl, looksLikeIp } from "../../../supabase/functions/_shared/url-safety";

describe("isSafeWebhookUrl", () => {
  it.each([
    "https://hooks.example.com/path",
    "https://api.partner.io/v1/in?x=1",
    "https://sub.domain.example.co.uk:443/a",
  ])("allows public https %s", (u) => expect(isSafeWebhookUrl(u).ok).toBe(true));
  it.each([
    "http://example.com/hook",
    "ftp://example.com",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "https://user:pw@example.com/",
    "https://example.com:8443/",
    "https://localhost/hook",
    "https://app.localhost/hook",
    "https://printer.local/",
    "https://db.internal/",
    "https://intranet/",
    "https://127.0.0.1/",
    "https://127.1/",
    "https://2130706433/",
    "https://0x7f000001/",
    "https://0177.0.0.1/",
    "https://10.0.0.5/",
    "https://172.16.0.1/",
    "https://172.31.255.255/",
    "https://192.168.1.1/",
    "https://169.254.169.254/latest/meta-data/",
    "https://100.64.0.1/",
    "https://0.0.0.0/",
    "https://224.0.0.1/",
    "https://8.8.8.8/",
    "https://[::1]/",
    "https://[fe80::1]/",
    "https://[2001:db8::1]/",
    "",
    "not a url",
  ])("blocks %s", (u) => expect(isSafeWebhookUrl(u).ok).toBe(false));
  it("rejects non-strings and oversized urls", () => {
    for (const v of [null, undefined, 5, {}, "a".repeat(3000)])
      expect(isSafeWebhookUrl(v).ok).toBe(false);
  });
  it("does not block public 172.x / 192.x outside private ranges by hostname confusion", () => {
    expect(isSafeWebhookUrl("https://172.example.com/").ok).toBe(true);
    expect(isSafeWebhookUrl("https://notlocalhost.example.com/").ok).toBe(true);
  });
});

describe("looksLikeIp", () => {
  it.each(["1.2.3.4", "255.255.255.255", "::1", "2001:db8::1", "fe80::1"])("accepts %s", (v) =>
    expect(looksLikeIp(v)).toBe(true),
  );
  it.each([
    "",
    "1.2.3",
    "256.1.1.1",
    "1.2.3.4/../x",
    "a.b.c.d",
    "1.2.3.4?x=1",
    "../../etc",
    null,
    5,
  ])("rejects %j", (v) => expect(looksLikeIp(v)).toBe(false));
});
