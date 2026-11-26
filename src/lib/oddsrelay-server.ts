// Server-only client for OddsRelay (African leagues the main odds feed lacks).
// The key and every call stay here. A call spends tokens from a shared quota,
// so identical requests inside the cache window are answered from memory and
// concurrent ones are coalesced into a single upstream call.

import { createServerOnlyFn } from "@tanstack/react-start";
import { normalizeRelayEvents, type RawRelayEvent, type RelayGame } from "./oddsrelay";

const BASE = "https://api.oddsrelay.io";
/** Zambian bookmakers' prices; the other regions need a plan that serves them. */
const REGION = "zm";
const TTL_MS = 3 * 60 * 1000;
const MAX_PAGES = 4;
const MAX_ENTRIES = 50;

const readKey = createServerOnlyFn(() => process.env["ODDSRELAY_API_KEY"] ?? "");

export const relayKeyConfigured = (): boolean => readKey().length > 0;

export interface RelayResult {
  games: RelayGame[];
  /** When the feed was read upstream (ms). */
  fetchedAt: number;
  /** Tokens left this period, if the feed said. */
  remaining: string | null;
  cached: boolean;
}

const memo = new Map<string, { value: Omit<RelayResult, "cached">; expiresAt: number }>();
const inFlight = new Map<string, Promise<Omit<RelayResult, "cached">>>();

async function failure(res: Response): Promise<Error> {
  if (res.status === 402) return new Error("The African odds feed has run out of tokens.");
  if (res.status === 429) return new Error("The African odds feed is busy — try again shortly.");
  if (res.status === 401 || res.status === 403)
    return new Error("The server's African odds key was rejected.");
  let detail = "";
  try {
    detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? "";
  } catch {
    // body wasn't JSON
  }
  return new Error(`The African odds feed answered ${res.status}${detail ? `: ${detail}` : ""}.`);
}

async function fetchBoard(competitions: string[]): Promise<Omit<RelayResult, "cached">> {
  const events: RawRelayEvent[] = [];
  let remaining: string | null = null;
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({
      region: REGION,
      sports: competitions.join(","),
      markets: "h2h",
    });
    if (cursor) q.set("cursor", cursor);
    const res = await fetch(`${BASE}/v2/odds/raw?${q}`, {
      headers: { Authorization: `Bearer ${readKey()}`, "Accept-Encoding": "gzip" },
    });
    if (!res.ok) throw await failure(res);
    remaining = res.headers.get("x-tokens-remaining") ?? remaining;
    const body = (await res.json()) as {
      data?: RawRelayEvent[];
      meta?: { next_cursor?: string | null };
    };
    events.push(...(body.data ?? []));
    cursor = body.meta?.next_cursor ?? null;
    if (!cursor) break;
  }
  return { games: normalizeRelayEvents(events), fetchedAt: Date.now(), remaining };
}

/** Upcoming 1X2 fixtures for the given competition keys, cached for a few minutes. */
export async function loadRelayGames(competitions: string[], force = false): Promise<RelayResult> {
  if (!readKey()) throw new Error("The African odds feed isn't set up on the server yet.");
  const key = [...competitions].sort().join(",");
  const hit = memo.get(key);
  if (!force && hit && hit.expiresAt > Date.now()) return { ...hit.value, cached: true };
  const pending = inFlight.get(key);
  if (pending) return { ...(await pending), cached: true };
  const task = fetchBoard(competitions);
  inFlight.set(key, task);
  try {
    const value = await task;
    memo.set(key, { value, expiresAt: Date.now() + TTL_MS });
    if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
    return { ...value, cached: false };
  } finally {
    inFlight.delete(key);
  }
}
