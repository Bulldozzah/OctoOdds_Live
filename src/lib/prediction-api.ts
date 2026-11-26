// Client-safe server functions for the Prediction wizard. The handler imports
// lib/sportsdb-server.ts dynamically so the key never enters the client bundle.
import { createServerFn } from "@tanstack/react-start";
import type { MatchupData } from "./sportsdb-server";

export interface MatchupRequest {
  accessToken: string;
  home: string;
  away: string;
  /** SCAN_SPORTS id, e.g. "soccer". */
  sport: string;
}

const statusFn = createServerFn({ method: "GET" }).handler(async () => {
  const { sportsDbConfigured, sportsDbFreeKey } = await import("./sportsdb-server");
  return { configured: sportsDbConfigured(), free: sportsDbFreeKey() };
});

const matchupFn = createServerFn({ method: "POST" })
  .inputValidator((d: MatchupRequest) => {
    const clean = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, 80) : "");
    return {
      accessToken: typeof d.accessToken === "string" ? d.accessToken : "",
      home: clean(d.home),
      away: clean(d.away),
      sport: clean(d.sport) || "soccer",
    };
  })
  .handler(async ({ data }): Promise<MatchupData> => {
    const { resolveAccess } = await import("./odds-server");
    const { loadMatchup, sportsDbConfigured } = await import("./sportsdb-server");
    const access = await resolveAccess(data.accessToken);
    if (!access.full) throw new Error("The Prediction wizard is part of full access.");
    if (!sportsDbConfigured()) throw new Error("The results feed isn't set up on the server yet.");
    if (!data.home || !data.away) throw new Error("Enter both teams.");
    return loadMatchup(data.home, data.away, data.sport);
  });

/** Whether the server holds a results-feed key, and whether it is the limited free one. */
export function fetchPredictionStatus(): Promise<{ configured: boolean; free: boolean }> {
  return statusFn();
}

export function fetchMatchup(req: MatchupRequest): Promise<MatchupData> {
  return matchupFn({ data: req });
}
