import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { X } from "lucide-react";
import type { Notice } from "@/lib/recent-orders";

interface Settings {
  is_enabled: boolean;
  interval_seconds: number;
  display_seconds: number;
}
const DEFAULTS: Settings = { is_enabled: true, interval_seconds: 45, display_seconds: 6 };

/**
 * Truthful replacement for the former FakeOrderPopup. Shows ONLY notices built from real orders
 * of the last 24 hours (see src/lib/recent-orders.ts); renders nothing when the store does not
 * have enough real orders. The admin on/off switch and timings (fake_order_settings) still apply;
 * the old fake names/districts lists are no longer used.
 */
export function RecentOrdersNotice() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isAdmin = pathname.startsWith("/kali_master");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [current, setCurrent] = useState<{ key: number; notice: Notice } | null>(null);
  const idx = useRef(0);
  const keyRef = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isAdmin) return;
    let cancelled = false;
    (async () => {
      const [{ data: s }, res] = await Promise.all([
        (supabase as any)
          .from("fake_order_settings")
          .select("is_enabled, interval_seconds, display_seconds")
          .limit(1)
          .maybeSingle(),
        fetch("/api/public/recent-orders")
          .then((r) => (r.ok ? r.json() : { notices: [] }))
          .catch(() => ({ notices: [] })),
      ]);
      if (cancelled) return;
      setSettings(s ? { ...DEFAULTS, ...s } : DEFAULTS);
      setNotices(Array.isArray(res?.notices) ? (res.notices as Notice[]) : []);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin || !settings?.is_enabled || notices.length === 0) return;
    const modalOpen = () =>
      !!document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
      );
    const showOne = () => {
      if (document.hidden || modalOpen()) return;
      const notice = notices[idx.current % notices.length];
      idx.current += 1;
      keyRef.current += 1;
      setCurrent({ key: keyRef.current, notice });
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(
        () => setCurrent(null),
        Math.max(2, settings.display_seconds) * 1000,
      );
    };
    const initial = setTimeout(showOne, 8000);
    const cycle = setInterval(showOne, Math.max(10, settings.interval_seconds) * 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(cycle);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [isAdmin, settings, notices]);

  useEffect(() => {
    if (!current) return;
    const check = () => {
      if (
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
        )
      )
        setCurrent(null);
    };
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.body, {
      subtree: true,
      attributes: true,
      childList: true,
      attributeFilter: ["data-state"],
    });
    return () => obs.disconnect();
  }, [current]);

  if (isAdmin || !current) return null;
  const n = current.notice;
  const body = (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card/95 backdrop-blur px-3 py-2.5 shadow-lg">
      {n.kind === "product" && n.image ? (
        <img
          src={n.image}
          alt=""
          loading="lazy"
          className="h-12 w-12 rounded-lg object-cover flex-shrink-0"
        />
      ) : null}
      <div className="flex-1 min-w-0">
        <p className="text-xs text-foreground leading-snug font-medium">{n.text}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5">Based on real recent orders</p>
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCurrent(null);
        }}
        className="text-muted-foreground hover:text-foreground flex-shrink-0"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
  return (
    <div
      key={current.key}
      className="fixed bottom-4 left-4 z-[60] max-w-[min(320px,calc(100vw-9.5rem))] animate-in slide-in-from-left-4 fade-in duration-500"
      role="status"
      aria-live="polite"
    >
      {n.kind === "product" && n.slug ? (
        <Link to="/products/$slug" params={{ slug: n.slug }} className="block">
          {body}
        </Link>
      ) : (
        body
      )}
    </div>
  );
}
