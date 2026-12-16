// Server-side stand-in for `heic2any`.
// heic2any bundles an Emscripten runtime that reads `process.stdin` as soon as it is evaluated.
// On Hostinger that access throws EEXIST, which turned every SSR request into a 500.
// HEIC conversion only runs in the browser (see src/lib/image-prepare.ts), so the server never calls this.
export default async function heic2any() {
  throw new Error("HEIC conversion is available in the browser only");
}
