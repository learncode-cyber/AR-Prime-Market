import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { normalizePageViewPath } from "@/lib/pageview";

/** Sends one anonymous page-view beacon per client-side navigation. Honours Do Not Track. */
export function PageViewTracker() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    if (
      navigator.doNotTrack === "1" ||
      (window as unknown as { doNotTrack?: string }).doNotTrack === "1"
    )
      return;
    const path = normalizePageViewPath(pathname);
    if (!path || last.current === path) return;
    last.current = path;
    const payload = JSON.stringify({ path });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/public/pageview",
          new Blob([payload], { type: "application/json" }),
        );
      } else {
        void fetch("/api/public/pageview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        });
      }
    } catch {
      /* analytics must never break the page */
    }
  }, [pathname]);

  return null;
}
