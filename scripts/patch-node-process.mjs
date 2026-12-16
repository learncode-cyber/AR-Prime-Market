// Post-build fix for the Node server bundle.
// Importing the builtin `process` module enumerates its getters, and the `stdin` getter tries to open
// fd 0, which fails on Hostinger with "EEXIST" (every SSR request then returns 500).
// Node already exposes `process` as a global, so the server bundle never needs the builtin import:
//   import minproc from "node:process";  ->  const minproc = globalThis.process;
//   import "node:process";               ->  (removed)
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../.output/server", import.meta.url));
const DEFAULT_IMPORT = /import\s+(\w+)\s+from\s+["']node:process["'];?/g;
const SIDE_EFFECT_IMPORT = /import\s+["']node:process["'];?/g;
const ANY_REFERENCE = /["']node:process["']/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(m?js|cjs)$/.test(full)) out.push(full);
  }
  return out;
}

let patched = 0;
for (const file of walk(root)) {
  const src = readFileSync(file, "utf8");
  if (!ANY_REFERENCE.test(src)) continue;
  const next = src
    .replace(DEFAULT_IMPORT, (_m, name) => `const ${name} = globalThis.process;`)
    .replace(
      SIDE_EFFECT_IMPORT,
      "/* node:process side-effect import removed: process is global */",
    );
  if (next !== src) {
    writeFileSync(file, next);
    patched++;
  }
}

const left = walk(root).filter((f) => ANY_REFERENCE.test(readFileSync(f, "utf8")));
if (left.length) {
  console.error("[patch-node-process] still referencing node:process:", left);
  process.exit(1);
}
console.log(`[patch-node-process] patched ${patched} file(s); no node:process references remain`);
