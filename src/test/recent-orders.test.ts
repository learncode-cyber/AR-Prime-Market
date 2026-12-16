import { describe, it, expect } from "vitest";
import {
  buildNotices,
  isCountableOrder,
  relativeAge,
  MIN_ORDERS_TO_SHOW,
  MAX_NOTICES,
  WINDOW_MS,
  type RecentOrderRow,
} from "@/lib/recent-orders";

const NOW = Date.parse("2026-10-25T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 3_600_000;
const row = (over: Partial<RecentOrderRow> & { age: number }): RecentOrderRow => {
  const { age, ...rest } = over;
  return {
    created_at: ago(age),
    status: "processing",
    payment_status: "paid",
    product_id: `p${age}`,
    product_title: `Product ${age}`,
    ...rest,
  };
};

describe("truthfulness", () => {
  it("shows NOTHING when there are fewer real orders than the minimum", () => {
    expect(buildNotices([], NOW)).toEqual([]);
    expect(buildNotices([row({ age: 10 * MIN }), row({ age: 20 * MIN })], NOW)).toEqual([]);
  });

  it("never shows orders that were cancelled, refunded or whose payment failed", () => {
    const rows = [
      row({ age: 10 * MIN, status: "cancelled" }),
      row({ age: 20 * MIN, payment_status: "failed" }),
      row({ age: 30 * MIN, status: "refunded" }),
      row({ age: 40 * MIN, payment_status: "refunded" }),
      row({ age: 50 * MIN }),
    ];
    expect(buildNotices(rows, NOW)).toEqual([]); // only 1 real order
  });

  it("ignores orders older than 24 hours and orders dated in the future", () => {
    const rows = [
      row({ age: WINDOW_MS + MIN }),
      row({ age: 30 * HOUR }),
      row({ age: -5 * MIN }),
      row({ age: 10 * MIN }),
    ];
    expect(buildNotices(rows, NOW)).toEqual([]);
  });

  it("the count equals the real number of orders", () => {
    const rows = [5, 10, 15, 20, 25].map((m) => row({ age: m * MIN }));
    const n = buildNotices(rows, NOW);
    expect(n[0]).toEqual({ kind: "count", text: "5 orders placed in the last 24 hours" });
  });

  it("contains no customer data: no name, district, email or phone fields can appear", () => {
    const rows = [
      {
        ...row({ age: 10 * MIN }),
        customer_name: "Rahim",
        shipping_city: "Dhaka",
        customer_email: "r@x.com",
      },
      row({ age: 20 * MIN }),
      row({ age: 30 * MIN }),
    ] as RecentOrderRow[];
    const json = JSON.stringify(buildNotices(rows, NOW));
    expect(json).not.toMatch(/Rahim|Dhaka|r@x\.com|customer_name|shipping_city/);
    expect(json).toContain("A customer ordered");
  });

  it("ages are real and rounded DOWN, never fresher than the order", () => {
    expect(relativeAge(59 * MIN + 59_000)).toBe("59 minutes ago");
    expect(relativeAge(61 * MIN)).toBe("1 hour ago");
    expect(relativeAge(119 * MIN)).toBe("1 hour ago");
    expect(relativeAge(5 * HOUR + 59 * MIN)).toBe("5 hours ago");
    expect(relativeAge(0)).toBe("1 minute ago");
    const n = buildNotices(
      [10, 90, 200].map((m) => row({ age: m * MIN })),
      NOW,
    );
    expect(n.map((x) => x.text)).toEqual([
      "3 orders placed in the last 24 hours",
      "A customer ordered Product 600000 — 10 minutes ago",
      "A customer ordered Product 5400000 — 1 hour ago",
      "A customer ordered Product 12000000 — 3 hours ago",
    ]);
  });
});

describe("counting", () => {
  it("counts distinct ORDERS, not items: three items in one order is one order", () => {
    const rows = [1, 2, 3].map((i) =>
      row({ age: 10 * MIN, order_id: "o1", product_id: `p${i}`, product_title: `P${i}` }),
    );
    expect(buildNotices(rows, NOW)).toEqual([]);
    const two = [
      ...rows,
      row({ age: 20 * MIN, order_id: "o2" }),
      row({ age: 30 * MIN, order_id: "o3" }),
    ];
    expect(buildNotices(two, NOW)[0].text).toBe("3 orders placed in the last 24 hours");
  });
});

describe("selection", () => {
  it("skips an order newer than the minimum age but still counts it", () => {
    const rows = [row({ age: 30_000 }), row({ age: 10 * MIN }), row({ age: 20 * MIN })];
    const n = buildNotices(rows, NOW);
    expect(n[0].text).toBe("3 orders placed in the last 24 hours");
    expect(n.filter((x) => x.kind === "product")).toHaveLength(2);
  });
  it("one notice per product and a cap on the number of notices", () => {
    const same = [10, 20, 30].map((m) =>
      row({ age: m * MIN, product_id: "same", product_title: "Mug" }),
    );
    expect(buildNotices(same, NOW).filter((x) => x.kind === "product")).toHaveLength(1);
    const many = Array.from({ length: 30 }, (_, i) => row({ age: (i + 3) * MIN }));
    expect(buildNotices(many, NOW)).toHaveLength(MAX_NOTICES);
  });
  it("newest first, skips rows without a product title, tolerates bad dates", () => {
    const rows = [
      row({ age: 50 * MIN }),
      row({ age: 5 * MIN }),
      row({ age: 20 * MIN, product_title: "  " }),
      { created_at: "not-a-date", product_title: "X" } as RecentOrderRow,
      row({ age: 70 * MIN }),
    ];
    const products = buildNotices(rows, NOW).filter((x) => x.kind === "product");
    expect(products.map((p) => p.productTitle)).toEqual([
      "Product 300000",
      "Product 3000000",
      "Product 4200000",
    ]);
  });
  it("passes slug and image for linking, and exposes the minimum as a constant", () => {
    const rows = [
      row({ age: 10 * MIN, slug: "mug", image_url: "https://x/y.jpg" }),
      row({ age: 20 * MIN }),
      row({ age: 30 * MIN }),
    ];
    expect(buildNotices(rows, NOW)[1]).toMatchObject({ slug: "mug", image: "https://x/y.jpg" });
    expect(MIN_ORDERS_TO_SHOW).toBeGreaterThanOrEqual(3);
  });
});

describe("isCountableOrder", () => {
  it("is case-insensitive and treats unknown/empty status as a real order", () => {
    expect(isCountableOrder({ status: "CANCELLED" })).toBe(false);
    expect(isCountableOrder({ payment_status: "Failed" })).toBe(false);
    expect(isCountableOrder({ status: "delivered", payment_status: "paid" })).toBe(true);
    expect(isCountableOrder({})).toBe(true);
  });
});
