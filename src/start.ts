import { createStart, createCsrfMiddleware } from "@tanstack/react-start";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { securityHeaders } from "@/integrations/security-headers-middleware";

// Server functions are same-origin RPC endpoints: reject cross-site requests to them.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, securityHeaders],
  functionMiddleware: [attachSupabaseAuth],
}));
