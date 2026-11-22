import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "./auth";
import { supabase } from "./supabase";
import {
  FREE_LIMITS,
  bumpCalcs,
  calcsLeft,
  nextCalcAt,
  recentCalcs,
  scanVerdict,
  untilText,
  type FreeScanState,
  type ScanVerdict,
} from "./access";

/**
 * The free tier's calculation allowance (rolling 24 hours). Kept in this
 * browser per user: calculating costs nothing to serve, so a soft limit is
 * enough — the scan limit, which costs real money, is enforced on the server.
 */
export function useCalcAllowance() {
  const { user, tier } = useAuth();
  const storageKey = user ? `octoodds.free-calcs.${user.id}` : null;
  const [times, setTimes] = useState<number[]>([]);

  const read = useCallback(
    () => (storageKey ? recentCalcs(localStorage.getItem(storageKey), Date.now()) : []),
    [storageKey],
  );
  useEffect(() => {
    setTimes(read());
    // A slot frees up as the oldest calculation turns 24 hours old.
    const id = setInterval(() => setTimes(read()), 60_000);
    return () => clearInterval(id);
  }, [read]);

  const free = tier === "free";
  const left = free ? calcsLeft(times.length) : Infinity;
  const nextAt = nextCalcAt(times);

  /** Spends one calculation. Returns false (and says why) when none are left. */
  const tryUse = useCallback((): boolean => {
    if (!free || !storageKey) return true;
    const now = Date.now();
    const current = read();
    if (current.length >= FREE_LIMITS.calcsPer24h) {
      setTimes(current);
      const at = nextCalcAt(current);
      toast.error("Free calculations used", {
        description: `Free accounts get ${FREE_LIMITS.calcsPer24h} every 24 hours${
          at ? ` — next one in ${untilText(at, now)}` : ""
        }. Pay for full access for unlimited.`,
      });
      return false;
    }
    localStorage.setItem(storageKey, bumpCalcs(localStorage.getItem(storageKey), now));
    setTimes(read());
    return true;
  }, [free, storageKey, read]);

  return { free, left, nextAt, limit: FREE_LIMITS.calcsPer24h, tryUse };
}

interface UsageRow {
  scans_used: number;
  last_scan_at: string | null;
}

/** The signed-in free account's scan allowance, read under row-level security. */
export function useFreeScans(): {
  state: FreeScanState | null;
  verdict: ScanVerdict | null;
  refresh: () => Promise<void>;
} {
  const { user, profile, tier } = useAuth();
  const [state, setState] = useState<FreeScanState | null>(null);
  const [ready, setReady] = useState(false);
  const free = tier === "free" && !!user;
  const uid = user?.id;
  const paidAt = profile?.subscription_started_at
    ? new Date(profile.subscription_started_at).getTime()
    : null;

  const refresh = useCallback(async () => {
    if (!free || !uid) return;
    const { data } = await supabase
      .from("free_scan_usage")
      .select("scans_used,last_scan_at")
      .eq("user_id", uid)
      .maybeSingle();
    const row = data as UsageRow | null;
    setState(
      row
        ? {
            used: row.scans_used,
            lastAt: row.last_scan_at ? new Date(row.last_scan_at).getTime() : null,
          }
        : { used: 0, lastAt: null },
    );
    setReady(true);
  }, [free, uid]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    state,
    verdict: free && ready ? scanVerdict(state, Date.now(), paidAt) : null,
    refresh,
  };
}
