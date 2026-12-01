import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { toPublicReview } from "@/lib/public-reviews";

const base = {
  id: "r1",
  rating: 4,
  review_text: "  Good product  ",
  created_at: "2026-11-01T00:00:00Z",
};

describe("toPublicReview", () => {
  it("trims the text and keeps the rating", () => {
    expect(toPublicReview(base)).toEqual({
      id: "r1",
      rating: 4,
      text: "Good product",
      createdAt: "2026-11-01T00:00:00Z",
    });
  });
  it("drops reviews with empty or missing text", () => {
    expect(toPublicReview({ ...base, review_text: "   " })).toBeNull();
    expect(toPublicReview({ ...base, review_text: null })).toBeNull();
  });
  it("clamps ratings to 1..5 and treats missing ratings as 1", () => {
    expect(toPublicReview({ ...base, rating: 9 })?.rating).toBe(5);
    expect(toPublicReview({ ...base, rating: -3 })?.rating).toBe(1);
    expect(toPublicReview({ ...base, rating: null })?.rating).toBe(1);
  });
  it("never carries a name, email or user id", () => {
    const out = toPublicReview({ ...base, user_id: "u-secret" } as typeof base & {
      user_id: string;
    });
    expect(JSON.stringify(out)).not.toMatch(/u-secret|user_id|email|name/i);
  });
});

describe("CustomerReviews source", () => {
  const src = readFileSync(resolve(__dirname, "../components/CustomerReviews.tsx"), "utf8");
  it("contains no hard-coded testimonials", () => {
    expect(src).not.toMatch(/Sarah K\.|Ahmed R\.|Priya M\.|Tanvir H\./);
  });
  it("reads only approved rows and renders nothing when there are none", () => {
    expect(src).toContain('.eq("is_approved", true)');
    expect(src).toMatch(/if \(reviews\.length === 0\) return null;/);
  });
});
