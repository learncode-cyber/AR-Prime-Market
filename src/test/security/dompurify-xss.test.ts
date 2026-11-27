import { describe, it, expect } from "vitest";
import DOMPurify from "dompurify";

/**
 * The blog renders admin-authored HTML through DOMPurify before
 * `dangerouslySetInnerHTML`. This guards the pinned DOMPurify version against
 * the common XSS vectors, and documents that the options affected by recent
 * advisories (IN_PLACE) are not used anywhere in src/.
 */
const PAYLOADS: [string, string][] = [
  ["inline event handler", `<img src=x onerror=alert(1)>`],
  ["script tag", `<p>hi</p><script>alert(1)</script>`],
  ["javascript: href", `<a href="javascript:alert(1)">x</a>`],
  ["svg onload", `<svg onload=alert(1)></svg>`],
  ["iframe srcdoc", `<iframe srcdoc="<script>alert(1)</script>"></iframe>`],
  ["mXSS math/mglyph", `<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>`],
  ["nested noscript", `<noscript><p title="</noscript><img src=x onerror=alert(1)>">`],
  ["form action js", `<form action="javascript:alert(1)"><button>x</button></form>`],
  ["data: uri script", `<object data="data:text/html,<script>alert(1)</script>"></object>`],
];

describe("DOMPurify XSS guard", () => {
  it.each(PAYLOADS)("neutralises %s", (_name, html) => {
    const out = DOMPurify.sanitize(html);
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/\bon\w+\s*=/i);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toMatch(/<iframe|<object|<embed/i);
  });

  it("keeps ordinary rich text (headings, links, lists, Bangla)", () => {
    const html = `<h2>শিরোনাম</h2><p>Hello <strong>world</strong></p><ul><li>a</li></ul><a href="https://example.com">link</a>`;
    const out = DOMPurify.sanitize(html);
    expect(out).toContain("<h2>শিরোনাম</h2>");
    expect(out).toContain("<strong>world</strong>");
    expect(out).toContain(`href="https://example.com"`);
  });

  it("the IN_PLACE option (affected by recent advisories) is not used in src/", async () => {
    const { execSync } = await import("node:child_process");
    const hits = execSync(
      `grep -rn "IN_PLACE" src --include=*.ts --include=*.tsx | grep -v "src/test/" || true`,
      {
        cwd: process.cwd(),
      },
    )
      .toString()
      .trim();
    expect(hits).toBe("");
  });
});
