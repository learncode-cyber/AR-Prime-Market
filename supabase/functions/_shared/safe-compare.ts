// Constant-time string comparison for secrets / signatures.
// Pure TypeScript with no Deno- or Node-specific APIs, so it runs in Supabase edge
// functions (Deno) and in the Vitest suite. It never returns early on a length
// mismatch or on the first differing character.
export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
