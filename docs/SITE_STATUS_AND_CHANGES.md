# Site status — rev 21

## Fixed in this round
1. **CSRF on server functions** (`src/start.ts`): TanStack's warning is resolved. Cross-site POSTs to server functions get 403; same-origin calls still reach the handler. Verified on the built server.
2. **Product card price row** (`src/components/ProductCard.tsx`): the price and crossed-out price no longer get squeezed under the Zap/cart buttons. The price row wraps; nothing is truncated. Covered by a regression test.
3. **Navbar logo** (`src/components/Navbar.tsx`): it pointed at a Lovable-only storage URL and showed a broken image outside Lovable. It now loads `/ar-prime-market-logo.png` from `public/`; if the file is missing, the icon is hidden and the text brand stays. **Owner action:** copy the real logo file to `public/ar-prime-market-logo.png`.
4. **Service-role warning** (`[recent-orders] / [pageview] Missing Supabase server environment variables`): not a code bug. The key is absent from `.env`. The server accepts `SUPABASE_SERVICE_ROLE_KEY`, `SB_SERVICE_ROLE_KEY` or `SERVICE_ROLE_KEY`. **Owner action:** add it (Supabase Dashboard -> Project Settings -> API -> service_role) to `.env` on the server only. Never prefix it with `VITE_`.

## Verification
tsc 0 errors · vitest 46 files / 552 tests PASS · lint 0 errors on changed files · `build:node` PASS · built server: homepage 200, logo 404 until the file is added, cross-site server-function POST 403.

## Still open
See the list in the chat reply (database migrations, security advisories, data sources, approval UI, scheduler, real-service testing).
