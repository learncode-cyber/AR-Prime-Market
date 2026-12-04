# Hostinger deploy fix (rev 25) — entry file "server.js" not found

Hostinger was configured with Application Entry File = `server.js`, which does not exist.

## Code changes
- `package.json`: `"start"` now runs `node start-server.mjs` (the SSR server). It previously ran `hostinger-server.js`, a static-only shim that cannot serve the SSR build.
- `package.json`: `"engines": { "node": ">=20" }`.
- No `server.js` is added. Nitro treats a root `server.js` as its own handler and the build fails (verified).

## Hostinger panel settings (required; cannot be fixed from code)
- Node.js version: 22.x
- Application entry file: `start-server.mjs`
- Startup command: `npm start`
- Build command: `npm run build:node`
- Environment variables: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY

## Push to main
    git add package.json docs/HOSTINGER_DEPLOY_FIX.md
    git commit -m "Fix Hostinger start: SSR entry start-server.mjs"
    git push origin main

## Verified here
`npm run build:node` exits 0. `npm start` serves: / 200, /health 200, /sitemap.xml 200, unknown path 404.
Not verified: the Hostinger platform itself (no access to it or to GitHub from here).
