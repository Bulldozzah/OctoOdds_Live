// Server-only client for TheSportsDB (team search, recent results, past
// meetings) behind the Prediction wizard. The v1 API puts the key in the URL
// path, so the key and every request URL stay on the server and are never
// logged or returned to the browser.

import { createServerOnlyFn } from "@tanstack/react-start";
import type { MatchResult } from "./prediction";

const BASE = "https://www.thesportsdb.com/api/v1/json";
/** Team records barely change. */
const TEAM_TTL_MS = 24 * 60 * 60 * 1000;
/** Results only change when a match finishes. */
const RESULTS_TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 300;

const readKey = createServerOnlyFn(() => process.env["SPORTSDB_API_KEY"] ?? "");

export const sportsDbConfigured = (): boolean => readKey().length > 0;
/** The public key "123" works but returns one result per call. */
export const sportsDbFreeKey = (): boolean => readKey() === "123";

const memo = new Map<string, { value: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();

async function getJson<T>(path: string, ttlMs: number): Promise<T> {
  const hit = memo.get(path);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T>;
  const task = (async () => {
    const res = await fetch(`${BASE}/${readKey()}/${path}`);
    if (res.status === 429) throw new Error("The results feed is busy — try again in a minute.");
    if (!res.ok) throw new Error(`The results feed answered ${res.status}.`);
    const value = (await res.json()) as T;
    memo.set(path, { value, expiresAt: Date.now() + ttlMs });
    if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
    return value;
  })();
  inFlight.set(path, task);
  try {
    return await task;
  } finally {
    inFlight.delete(path);
  }
}

interface RawTeam {
  idTeam: string;
  strTeam: string;
  strTeamAlternate?: string | null;
  strSport?: string | null;
  strLeague?: string | null;
  strBadge?: string | null;
}

interface RawEvent {
  idEvent: string;
  dateEvent?: string | null;
  strHomeTeam?: string | null;
  strAwayTeam?: string | null;
  intHomeScore?: string | null;
  intAwayScore?: string | null;
  strLeague?: string | null;
}

export interface TeamInfo {
  id: string;
  name: string;
  league: string;
  badge: string | null;
}

/** TheSportsDB sport names for SCAN_SPORTS ids. */
const SPORT_NAMES: Record<string, string> = {
  soccer: "Soccer",
  icehockey: "Ice Hockey",
  rugbyunion: "Rugby",
  rugbyleague: "Rugby",
  handball: "Handball",
};

const toResult = (e: RawEvent): MatchResult | null => {
  if (!e.strHomeTeam || !e.strAwayTeam || !e.dateEvent) return null;
  if (e.intHomeScore == null || e.intAwayScore == null) return null;
  const hs = Number(e.intHomeScore);
  const as = Number(e.intAwayScore);
  if (!Number.isFinite(hs) || !Number.isFinite(as)) return null;
  return {
    id: e.idEvent,
    date: e.dateEvent,
    home: e.strHomeTeam,
    away: e.strAwayTeam,
    homeScore: hs,
    awayScore: as,
    ...(e.strLeague ? { league: e.strLeague } : {}),
  };
};

const slug = (s: string) => s.trim().replace(/\s+/g, "_");

/** Best match for a team name, preferring the given sport. Tries a shorter name if the full one misses. */
export async function findTeam(name: string, sport: string): Promise<TeamInfo | null> {
  const want = SPORT_NAMES[sport];
  const tries = [name, name.replace(/\b(FC|AFC|CF|SC)\b/g, "").trim()].filter(
    (t, i, a) => t && a.indexOf(t) === i,
  );
  for (const t of tries) {
    const data = await getJson<{ teams: RawTeam[] | null }>(
      `searchteams.php?t=${encodeURIComponent(slug(t))}`,
      TEAM_TTL_MS,
    );
    const teams = data.teams ?? [];
    const team = teams.find((x) => !want || x.strSport === want) ?? teams[0];
    if (team)
      return {
        id: team.idTeam,
        name: team.strTeam,
        league: team.strLeague ?? "",
        badge: team.strBadge ?? null,
      };
  }
  return null;
}

/** The team's latest finished matches (premium keys return 5). */
export async function lastResults(teamId: string): Promise<MatchResult[]> {
  const data = await getJson<{ results: RawEvent[] | null }>(
    `eventslast.php?id=${encodeURIComponent(teamId)}`,
    RESULTS_TTL_MS,
  );
  return (data.results ?? []).map(toResult).filter((r): r is MatchResult => r !== null);
}

/** Past meetings, looked up by event name in both directions. */
export async function meetings(home: string, away: string): Promise<MatchResult[]> {
  const both = await Promise.all(
    [`${home} vs ${away}`, `${away} vs ${home}`].map((e) =>
      getJson<{ event: RawEvent[] | null }>(
        `searchevents.php?e=${encodeURIComponent(slug(e))}`,
        RESULTS_TTL_MS,
      ),
    ),
  );
  const seen = new Set<string>();
  return both
    .flatMap((d) => d.event ?? [])
    .map(toResult)
    .filter((r): r is MatchResult => r !== null && !seen.has(r.id) && !!seen.add(r.id));
}

export interface MatchupData {
  home: TeamInfo | null;
  away: TeamInfo | null;
  homeResults: MatchResult[];
  awayResults: MatchResult[];
  meetings: MatchResult[];
}

export async function loadMatchup(home: string, away: string, sport: string): Promise<MatchupData> {
  const [h, a] = await Promise.all([findTeam(home, sport), findTeam(away, sport)]);
  const [homeResults, awayResults, met] = await Promise.all([
    h ? lastResults(h.id) : [],
    a ? lastResults(a.id) : [],
    h && a ? meetings(h.name, a.name) : [],
  ]);
  return { home: h, away: a, homeResults, awayResults, meetings: met };
}
