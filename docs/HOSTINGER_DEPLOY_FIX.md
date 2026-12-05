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
