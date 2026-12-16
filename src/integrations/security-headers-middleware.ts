import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { SECURITY_HEADERS } from "../../scripts/security-headers.mjs";

/**
 * Global request middleware: adds the baseline security headers to every SSR
 * response. The same header set is applied by the static Express shim
 * (hostinger-server.js) via scripts/security-headers.mjs.
 */
export const securityHeaders = createMiddleware({ type: "request" }).server(async ({ next }) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    setResponseHeader(name as Parameters<typeof setResponseHeader>[0], value);
  }
  return next();
});
