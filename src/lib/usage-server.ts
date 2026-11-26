// Server-only: reads how much of each paid feed's quota is left. Both reads are
// free upstream (The Odds API's /sports and OddsRelay's /v2/usage spend nothing),
// and only an administrator may ask, so quota levels never reach ordinary users.

import { createServerOnlyFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

const readOddsKey = createServerOnlyFn(() => process.env["ODDS_API_KEY"] ?? "");
const readRelayKey = createServerOnlyFn(() => process.env["ODDSRELAY_API_KEY"] ?? "");

export interface FeedUsage {
  name: string;
  configured: boolean;
  remaining: number | null;
  used: number | null;
  limit: number | null;
  /** ISO time the quota resets, when the feed says. */
  resetsAt: string | null;
  plan: string | null;
  error: string | null;
}

export interface ApiUsage {
  checkedAt: number;
  feeds: FeedUsage[];
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number.parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

const empty = (name: string, configured: boolean): FeedUsage => ({
  name,
  configured,
  remaining: null,
  used: null,
  limit: null,
  resetsAt: null,
  plan: null,
  error: null,
});

/** Throws unless the caller's profile is an administrator. */
export async function assertAdmin(client: SupabaseClient, accessToken: string): Promise<void> {
  const { data: auth, error } = await client.auth.getUser(accessToken);
  if (error || !auth.user) throw new Error("Your session has expired — sign in again.");
  const { data: profile } = await client
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .single();
  if (profile?.role !== "admin") throw new Error("Only administrators can see API usage.");
}

async function oddsApiUsage(): Promise<FeedUsage> {
  const key = readOddsKey();
  const u = empty("The Odds API (credits)", key.length > 0);
  if (!key) return u;
  try {
    // /sports costs nothing but still reports the quota in its headers.
    const res = await fetch(`https://api.the-odds-api.com/v4/sports/?apiKey=${key}`);
    if (!res.ok) throw new Error(`answered ${res.status}`);
    u.remaining = num(res.headers.get("x-requests-remaining"));
    u.used = num(res.headers.get("x-requests-used"));
    if (u.remaining != null && u.used != null) u.limit = u.remaining + u.used;
  } catch (e) {
    u.error = `Couldn't read usage (${(e as Error).message}).`;
  }
  return u;
}

async function relayUsage(): Promise<FeedUsage> {
  const key = readRelayKey();
  const u = empty("OddsRelay (tokens)", key.length > 0);
  if (!key) return u;
  try {
    const res = await fetch("https://api.oddsrelay.io/v2/usage", {
      headers: { Authorization: `Bearer ${key}`, "Accept-Encoding": "gzip" },
    });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    const d = (await res.json()) as {
      plan?: string;
      tokens?: { used?: number; remaining?: number; limit?: number; resets_at?: string };
    };
    u.remaining = num(d.tokens?.remaining);
    u.used = num(d.tokens?.used);
    u.limit = num(d.tokens?.limit);
    u.resetsAt = d.tokens?.resets_at ?? null;
    u.plan = d.plan ?? null;
  } catch (e) {
    u.error = `Couldn't read usage (${(e as Error).message}).`;
  }
  return u;
}

export async function loadApiUsage(): Promise<ApiUsage> {
  const feeds = await Promise.all([oddsApiUsage(), relayUsage()]);
  return { checkedAt: Date.now(), feeds };
}
