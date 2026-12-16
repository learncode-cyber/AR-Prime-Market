import { createFileRoute } from "@tanstack/react-router";

/**
 * RFC 9116 security.txt  →  https://arprimemarket.shop/.well-known/security.txt
 *
 * MAINTENANCE: `Expires` is a FIXED date on purpose (a rolling "now + 1 year"
 * would never expire, which defeats the field). Renew it at least once a year; the
 * test in src/test/security/security-txt.test.ts fails once the date has passed.
 * To add a dedicated mailbox, add a `Contact: mailto:...` line ONLY if that
 * mailbox exists and is monitored.
 */
export const SECURITY_TXT = [
  "Contact: https://arprimemarket.shop/support",
  "Expires: 2027-06-30T23:59:59.000Z",
  "Preferred-Languages: en",
  "Canonical: https://arprimemarket.shop/.well-known/security.txt",
  "",
].join("\n");

export const Route = createFileRoute("/.well-known/security.txt")({
  server: {
    handlers: {
      GET: async () =>
        new Response(SECURITY_TXT, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=86400",
            "X-Content-Type-Options": "nosniff",
          },
        }),
    },
  },
});
