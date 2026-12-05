/**
 * Spreadsheet (CSV / XLSX) formula-injection protection for EXPORTS.
 *
 * Exported cells may contain user-controlled text (names, addresses, notes). If a
 * cell starts with `=`, `@`, `+`, `-`, TAB or CR, Excel / Sheets / LibreOffice can
 * interpret it as a formula (OWASP "CSV Injection"). We neutralise such strings by
 * prefixing a single quote, which spreadsheet apps treat as "text".
 *
 * Deliberate trade-offs:
 *  - Only strings are touched; numbers, booleans, dates and null are returned as-is.
 *  - Strings that look like plain numbers / phone numbers (digits, spaces, `()`, `.`,
 *    `-`, optional leading `+`/`-`) are left alone so values such as "+8801712345678"
 *    or "-5" stay intact. They contain no letters, so they cannot call functions.
 *  - Unicode text (e.g. Bangla) is never altered.
 */

const ALWAYS_DANGEROUS = /^[=@\t\r]/;
const SIGNED = /^[+-]/;
const PLAIN_NUMBERISH = /^[+-]?[\d\s().,-]+$/;

export function neutralizeFormula(value: unknown): unknown {
  if (typeof value !== "string" || value.length === 0) return value;
  if (ALWAYS_DANGEROUS.test(value)) return `'${value}`;
  if (SIGNED.test(value) && !PLAIN_NUMBERISH.test(value)) return `'${value}`;
  return value;
}

/** Returns a copy of the rows with every top-level string cell neutralised. */
export function sanitizeRowsForExport<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row ?? {})) out[k] = neutralizeFormula(v);
    return out as T;
  });
}
