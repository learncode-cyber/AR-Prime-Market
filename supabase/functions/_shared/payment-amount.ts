// Pure helpers for charging / verifying a gateway amount in a local currency when
// the order total is stored in USD (orders.currency = 'USD', see create_order).
// No Deno/Node APIs: shared by edge functions and the Vitest suite.

/** USD -> local currency amount, rounded to 2 decimals. Null on any invalid input. */
export function usdToLocalAmount(usd: number, ratePerUsd: number): number | null {
  if (!Number.isFinite(usd) || usd <= 0) return null;
  if (!Number.isFinite(ratePerUsd) || ratePerUsd <= 0) return null;
  // Work in whole USD cents first so binary floating point cannot shave a cent
  // (e.g. 19.99 * 120.5 evaluates to 2408.7949999… rather than 2408.795).
  return Math.round(Math.round(usd * 100) * ratePerUsd) / 100;
}

/**
 * True when the amount a gateway reports as paid matches what we expect.
 * `relTol` absorbs FX-rate drift between "create" and "execute" (rates are synced
 * periodically); `absTol` absorbs rounding. Anything non-finite never matches.
 */
export function amountWithinTolerance(
  paid: number,
  expected: number,
  relTol = 0.03,
  absTol = 0.01,
): boolean {
  if (!Number.isFinite(paid) || !Number.isFinite(expected) || expected <= 0 || paid <= 0)
    return false;
  return Math.abs(paid - expected) <= Math.max(absTol, expected * relTol);
}
