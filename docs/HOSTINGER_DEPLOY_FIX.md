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

## rev 28 — root cause of the EEXIST error and the 500 responses (verified)
Cause: during server start-up, something read `process.stdin`. On Hostinger that access throws `EEXIST`, and every
SSR request returned `{"status":500,"unhandled":true,"message":"HTTPError"}`.
Two sources were found in the server bundle:
1. `heic2any` (image HEIC conversion). Its Emscripten runtime reads `process.stdin` when evaluated. It is only
   used in the browser, so the SSR build now replaces it with `scripts/heic2any-server-stub.mjs`.
2. `import "node:process";` side-effect imports in ~160 server chunks (from the unenv polyfill). Node already has a
   global `process`, so `scripts/patch-node-process.mjs` removes these imports and fails the build if any remain.

Verification (reproduces Hostinger's error on purpose):
- Before rev 28: with `process.stdin` throwing EEXIST (preload), `/`, `/health`, `/blog` returned 500 and 9 EEXIST lines.
- After rev 28: the same condition gives `/`, `/health`, `/blog` = 200 and 0 EEXIST lines.
- Normal run: `/`, `/health`, `/sitemap.xml`, `/blog` = 200, unknown path = 404.
- Full test suite: 48 files / 560 tests pass. tsc: 0 errors.

Push for rev 28: scripts/heic2any-server-stub.mjs, scripts/patch-node-process.mjs, vite.config.ts,
src/test/hostinger-runtime-guards.test.ts, docs/HOSTINGER_DEPLOY_FIX.md (plus the rev 27 files).

## FINAL deploy checklist (this package)
1. Upload the whole project from the FINAL ZIP to GitHub (main), or replace the deployed commit.
2. Hostinger: Node.js 22.x; Build command `npm run build`; Entry file `start-server.mjs`; Start command `npm start`.
3. Environment variables: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY.
4. Redeploy and check: https://<domain>/health = 200, / = 200.
5. If the domain still returns 500: send the Hostinger build log AND the runtime log of the last request.
6. After the deploy, run supabase/proposed/20261111000000_revoke_authenticated_cost_columns.sql (cost columns closed to logged-in customers).

## Dependency security status (final package)
- Production audit: 18 -> see metadata above after the upgrades. Upgraded: seroval, qs, basic-ftp, body-parser,
  dompurify (direct), nitro (3.0.261103-rc). Build, server routes and all tests were re-verified after nitro upgrade.
- Known residual, no upstream fix available: @tanstack/zod-adapter, zod, xlsx (admin export only). Accepted and
  tracked; xlsx input from admins only, no public parsing. Revisit when fixes are published.
- Dev/build-only tooling (wrangler, @cloudflare/vite-plugin, terser, esbuild) is not part of the Node runtime.

## Windows install (fixes the ERESOLVE error)
The project ships `.npmrc` with `legacy-peer-deps=true` and a `package-lock.json` pinned to the verified tree.
Nitro is pinned to `3.0.260603-beta` because `@lovable.dev/vite-tanstack-config@2.7.6` peers on it.
    npm install
    npm run build
    npm run dev
Do not delete `package-lock.json`; a fresh resolution pulls newer TanStack and testing versions and breaks types/tests.

## Windows build fix (v35)
`vite.config.ts` and `scripts/patch-node-process.mjs` used `new URL(...).pathname`. On Windows this yields
`/C:/...`, so the heic2any stub path became `C:\C:\...` and the build failed with ENOENT. Both now use
`fileURLToPath(new URL(...))`. `src/test/windows-paths.test.ts` guards against regression.

## Homepage category cards (v36)
Cards linked to `/categories/<slug>`, but the route rejected every slug not in a hardcoded map
(electronics, beauty, fashion, home, gadgets, accessories, sports, books). Cards such as laptops, pcs or
clothing therefore led to a not-found page. The loader now accepts any category that exists in the
database, with fallback SEO text. Unknown slugs still return not-found.

## Header logo, chat popup (v37)
- Logo: the navbar pointed to /ar-prime-market-logo.png, which was never in public/. The file is now
  /ar-prime-market-logo.jpg (the AR Qudrix logo already in the repo). Replace it with your own file of the same name.
- Chat popup: `ai-support-chat` returned HTTP 500 when no Gemini key was configured, and the widget then showed a generic
  apology. It now returns a helpful reply with order-tracking instructions. To restore AI answers, set the Gemini key:
  Admin Panel -> API Keys -> Google Gemini AI, or the GEMINI_API_KEY secret on the Supabase project.
- Blog and Login: routes are registered and render (/blog and /login return 200 in the built server). If the link still
  does nothing on the live site, the live deploy is probably older than this package.

## Category cards, language switching, cron health (v38)
- Category cards: the whole card was one link, so every image opened the same page. The title and each image are
  now separate links. Each image links to its own category (`home_category_card_items.target_slug`, filled for all 24
  items), falling back to the card target.
- Language: Blog and Login pages did not use the translation hook, so they stayed English. Navbar "Blog", the Blog
  heading and the Login email/password labels now use `t()`. Added `email` and `password` keys (English and Bangla).
  Not yet done: about 500 other hardcoded English strings across storefront components (the remaining language gap).
- Cron (from supabase_logs.json): `zero-trust-monitor-5min` pointed at the old Lovable domain; now arprimemarket.shop.
  `agent-tick-every-minute` and `voice-agent-dispatch-every-minute` run every minute and time out at startup about 44%
  of the time, with repeated SSL connection drops. Consider running them every 5 minutes.
- WAL archive failed twice (15:47, 16:00 UTC). Check backups and point-in-time recovery in the Supabase dashboard.
