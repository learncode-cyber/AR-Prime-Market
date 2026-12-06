# Hostinger deploy fix (rev 26)

Last log (commit f3d548b): build succeeded, then "ERROR: Entry file not found" because the panel
Entry file is still `server.js`, and the default build command produced the Cloudflare preset.

## Code changes
- `npm run build` now uses the Node target (DEPLOY_TARGET=node, node-server preset), same as `build:node`.
- `npm start` runs `start-server.mjs` (SSR server).
- `engines`: Node >= 20.
- No root `server.js`: Nitro treats it as its own handler and the build fails.

## Hostinger panel (must be changed in the panel)
- Node.js version: 22.x
- Build command: `npm run build`
- Application entry file: `start-server.mjs` (NOT server.js)
- Startup command: `npm start`
- Environment variables: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY

## Push
    git add package.json docs/HOSTINGER_DEPLOY_FIX.md
    git commit -m "Build Node target by default; SSR entry start-server.mjs"
    git push origin main

## Verified here
`npm run build` exits 0; nitro.json preset is node-server; no wrangler.json.
`npm start` serves: / 200, /health 200, /sitemap.xml 200.
Not verified: the Hostinger platform (no access from here).

## rev 27 — runtime fixes from the Hostinger log
1. `EEXIST` at startup: `vfile` (markdown/blog rendering) imports `node:process` by default. Importing the builtin
   enumerates its getters, and the `stdin` getter tries to open fd 0, which fails on Hostinger (fd 0 is a socket).
   Fix: `scripts/patch-node-process.mjs` runs after `vite build` and replaces that import with `globalThis.process`;
   it fails the build if any `node:process` import remains.
2. Homepage/unhandled 500: the same exception surfaced as `{"status":500,"unhandled":true,"message":"HTTPError"}`.
   Verified: with stdin closed (`0<&-`), `/`, `/health`, `/sitemap.xml`, `/blog` return 200 and `/unknown` returns 404.
3. Vulnerability scanner: `overrides` pin `cross-spawn` to 7.1.0 and `undici` to 7.30.4 (both exist in the registry).
   These come from build/test tooling (cross-env, eslint, miniflare, jsdom), not the server runtime.

Push for rev 27: package.json, scripts/patch-node-process.mjs, src/test/hostinger-runtime-guards.test.ts, docs/HOSTINGER_DEPLOY_FIX.md
Build memory: on Hostinger the default `npm run build` uses a 4096 MB heap. In a 4 GB sandbox the same build is
OOM-killed, so it was verified with a 2800 MB heap.
