// Edge Function: ai-support-chat
// 24/7 customer AI support. Direct Gemini (gemini-2.5-flash) integration.
// Tools:
//   - lookup_order (order number + matching email required; PII trimmed)
// Returns plain JSON {reply, actions[]}. No streaming (simpler client widget).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { geminiChatWithTools, isGeminiConfiguredDb } from "../_shared/gemini.ts";
import {
  sanitizeChatMessages,
  emailsMatch,
  SlidingWindowLimiter,
  clientKey,
} from "../_shared/chat-guard.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Per-isolate limiter: blunts casual abuse / order-number guessing; not a distributed limit.
const limiter = new SlidingWindowLimiter(20, 60_000);

const SYSTEM_PROMPT = `You are AR Prime Market's 24/7 customer support assistant.
You help customers with: order tracking, shipping ETA, product questions, returns/refunds guidance, and general store info.

RULES:
- Be warm, concise, professional. Reply in the customer's language.
- For order tracking: you need BOTH the order number (e.g. ORD-20260101-XXX) AND the email address used for the order. Ask for whichever is missing, then call lookup_order with both. Never invent order status. If the lookup says not found, say the order number and email did not match and ask them to double-check; never hint which of the two was wrong.
- For refund/return requests: you CANNOT file the request from this chat. Tell the customer to open "My Orders → Request Return" while signed in, or reply to their order confirmation email so our team can verify ownership before queuing the refund.
- Shipping: international dropshipping, typically 5-14 business days depending on destination.
- Currency: USD across the storefront.
- NEVER reveal admin URLs, internal IDs, or other customers' data.
- If you cannot help (complex fraud, payment dispute), politely escalate: tell the user a human will follow up via email.`;

const tools = [
  {
    type: "function",
    function: {
      name: "lookup_order",
      description:
        "Look up an order by its order number AND the email address used when ordering. Returns status, tracking, items, ETA. Public-safe fields only.",
      parameters: {
        type: "object",
        properties: {
          order_number: { type: "string", description: "Order number like ORD-20260101-ABC123" },
          email: { type: "string", description: "Email address used for the order" },
        },
        required: ["order_number", "email"],
      },
    },
  },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function lookupOrder(
  admin: ReturnType<typeof createClient>,
  orderNumber: string,
  email: string,
) {
  const { data: order, error } = await admin
    .from("orders")
    .select(
      "id, guest_email, customer_email, order_number, status, fulfillment_status, payment_status, total_amount, currency, created_at, estimated_delivery, tracking_number, tracking_url, shipping_city, shipping_country_name, shipping_country",
    )
    .eq("order_number", orderNumber)
    .maybeSingle();
  // Service-role bypasses RLS, so ownership is enforced here: the caller must supply the
  // email on the order. Identical response for "no such order" and "wrong email".
  if (
    error ||
    !order ||
    !(emailsMatch(order.guest_email, email) || emailsMatch(order.customer_email, email))
  ) {
    return { found: false };
  }
  const { data: items } = await admin
    .from("order_items")
    .select("title, quantity, unit_price")
    .eq("order_id", order.id);
  return {
    found: true,
    order_number: order.order_number,
    status: order.status,
    fulfillment_status: order.fulfillment_status,
    payment_status: order.payment_status,
    total: `${order.currency || "USD"} ${Number(order.total_amount || 0).toFixed(2)}`,
    placed_at: order.created_at,
    estimated_delivery: order.estimated_delivery,
    tracking_number: order.tracking_number,
    tracking_url: order.tracking_url,
    ship_to: [order.shipping_city, order.shipping_country_name || order.shipping_country]
      .filter(Boolean)
      .join(", "),
    items: (items || []).map((i) => ({ title: i.title, qty: i.quantity })),
  };
}

// NOTE: create_refund_request was removed because this endpoint serves anonymous
// visitors and cannot verify order ownership. Refund requests must originate
// from the authenticated "My Orders" UI which enforces ownership via RLS.

async function callModel(messages: any[], availableTools: any[]) {
  return await geminiChatWithTools({ messages, tools: availableTools, surface: "support" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    if (!(await isGeminiConfiguredDb())) {
      // AI key not set on this project: answer helpfully instead of failing silently.
      return json({
        reply:
          "এখন AI সহকারী চালু নেই। অর্ডারের খবর জানতে আপনার অর্ডার নম্বর (ORD-...) ও অর্ডারের ইমেইল দিয়ে 'Track Order' পাতায় যান, অথবা সাপোর্টে যোগাযোগ করুন। / The AI assistant is temporarily offline. To check your order, use the Track Order page with your order number and email.",
      });
    }
    if (!limiter.allow(clientKey(req.headers))) {
      return json({ error: "Too many requests. Please wait a minute and try again." }, 429);
    }
    const body = await req.json().catch(() => ({}));
    const messages = sanitizeChatMessages(body?.messages);
    if (!messages) return json({ error: "messages required" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const conv: any[] = [{ role: "system", content: SYSTEM_PROMPT }, ...messages];

    // Tool loop (max 4 turns)
    for (let i = 0; i < 4; i++) {
      const msg = await callModel(conv, tools);

      const toolCalls = msg.tool_calls || [];
      if (!toolCalls.length) {
        return json({ reply: msg.content || "I'm here. How can I help?" });
      }

      conv.push({ role: "assistant", content: msg.content, tool_calls: msg.tool_calls });
      for (const tc of toolCalls) {
        const name = tc.function?.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function?.arguments || "{}");
        } catch {
          /* ignore */
        }
        let result: unknown = { error: "unknown tool" };
        if (name === "lookup_order" && args.order_number && args.email) {
          result = await lookupOrder(admin, String(args.order_number).trim(), String(args.email));
        }
        conv.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result),
        });
      }
    }
    return json({
      reply: "Sorry, I couldn't resolve that. Please email support@arprimemarket.com.",
    });
  } catch (e) {
    console.error("[ai-support-chat] error", e);
    return json({ error: "Support chat is temporarily unavailable." }, 500);
  }
});
