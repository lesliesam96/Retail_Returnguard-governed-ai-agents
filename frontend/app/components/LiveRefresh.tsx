"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Re-reads the return from the server every few seconds while the case is still
 * moving, so the customer sees "under review" → "decided" → "refunded" without
 * pressing reload. Each tick is a real server fetch (router.refresh), not local
 * state. Stops once the case reaches a final state.
 */
export function LiveRefresh({
  active,
  everyMs = 4000,
}: {
  active: boolean;
  everyMs?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [active, everyMs, router]);
  return null;
}
