import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Regression guard for the bottom-right floating buttons (Ask AI pill, contact/avatar button,
 * scroll-to-top). They used to be positioned and sized independently in three files (sizes 44 / 48 / 56 px,
 * three different right offsets, a greeting bubble that covered the buttons above it). They now share one
 * set of CSS tokens in src/styles.css. The real layout was measured in Chromium at 265–1280 px wide:
 * identical heights (48 px phones / 56 px desktop), one right edge, 12 px gaps, no overlaps.
 */
const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const css = read("src/styles.css");
const whatsapp = read("src/components/FloatingWhatsApp.tsx");
const ai = read("src/components/ai/AiShoppingAgent.tsx");
const notice = read("src/components/RecentOrdersNotice.tsx");

describe("shared floating-button tokens (src/styles.css)", () => {
  it("defines one size, gap, edge and bottom token, larger on >= 640px", () => {
    expect(css).toMatch(/--fab-size:\s*3rem/);
    expect(css).toMatch(/--fab-gap:\s*0\.75rem/);
    expect(css).toMatch(/--fab-edge:\s*1rem/);
    expect(css).toMatch(/@media \(min-width: 640px\)[\s\S]*--fab-size:\s*3\.5rem/);
  });
  it("defines three vertical slots spaced by exactly one button plus one gap", () => {
    expect(css).toMatch(/\.fab-slot-1\s*\{\s*bottom:\s*max\(var\(--fab-bottom\)/);
    expect(css).toMatch(/\.fab-slot-2\s*\{[^}]*\+\s*var\(--fab-size\)\s*\+\s*var\(--fab-gap\)/);
    expect(css).toMatch(
      /\.fab-slot-3\s*\{[^}]*2\s*\*\s*\(var\(--fab-size\)\s*\+\s*var\(--fab-gap\)\)/,
    );
  });
  it("respects device safe areas (notches / home indicators)", () => {
    expect(css).toContain("env(safe-area-inset-bottom");
    expect(css).toContain("env(safe-area-inset-right");
  });
});

describe("components use the shared tokens (no private positions or sizes)", () => {
  it("Ask AI pill sits in slot 1, same height token, bubble beside it (not stacked above)", () => {
    expect(ai).toContain("fab fab-slot-1");
    expect(ai).toContain("fab-size");
    expect(ai).toMatch(/fab fab-slot-1[^"]*items-end/); // pill stays at the bottom even when the bubble is taller
    expect(ai).not.toMatch(/fixed bottom-6 right-6/);
    expect(ai).not.toMatch(/flex-col items-end gap-2/);
    expect(ai).toContain("max-[339px]:hidden"); // bubble hides when there is no room
  });
  it("avatar button sits in slot 2 and the scroll button in slot 3, both round with the shared size", () => {
    expect(whatsapp).toContain("fab fab-round fab-slot-2");
    expect(whatsapp).toContain("fab fab-round fab-slot-3");
    expect(whatsapp).not.toMatch(/bottom-\[8\.75rem\]|bottom-20 right-5|sm:bottom-24/);
    expect(whatsapp).not.toMatch(/h-11 w-11|sm:h-14 sm:w-14/);
  });
  it("the recent-orders notice cannot run under the Ask AI pill on narrow phones", () => {
    expect(notice).toContain("max-w-[min(320px,calc(100vw-9.5rem))]");
  });
});
