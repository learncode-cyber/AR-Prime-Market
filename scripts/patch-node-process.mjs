// Post-build fix for the Node server bundle.
// vfile does `import minproc from "node:process"`. Importing the builtin `process` module enumerates
// its getters, and the `stdin` getter tries to open fd 0, which fails on Hostinger with "EEXIST".
// The import is only used for `minproc.cwd()`, so it is replaced by the same process object.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../.output/server", import.meta.url).pathname;
const pattern = /import\s+(\w+)\s+from\s+["']node:process["'];?/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith(".mjs") || full.endsWith(".js")) out.push(full);
  }
  return out;
}

let patched = 0;
for (const file of walk(root)) {
  const src = readFileSync(file, "utf8");
  if (!pattern.test(src)) {
    pattern.lastIndex = 0;
    continue;
  }
  pattern.lastIndex = 0;
  writeFileSync(
    file,
    src.replace(pattern, (_m, name) => `const ${name} = globalThis.process;`),
  );
  patched++;
}

const left = walk(root).filter((f) => /from\s+["']node:process["']/.test(readFileSync(f, "utf8")));
if (left.length) {
  console.error("[patch-node-process] still importing node:process:", left);
  process.exit(1);
}
console.log(`[patch-node-process] patched ${patched} file(s); no node:process imports remain`);
