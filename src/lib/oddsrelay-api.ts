// Client-safe server functions for the African-leagues scanner. Handlers import
// oddsrelay-server.ts dynamically so the key never enters the client bundle.
import { createServerFn } from "@tanstack/react-start";
import { RELAY_LEAGUES, type RelayGame } from "./oddsrelay";

export interface RelayRequest {
  accessToken: string;
  /** Competition keys from RELAY_LEAGUES. */
  leagues: string[];
  /** Skip the shared cache and spend tokens on a live read. */
  refresh?: boolean;
}

export interface RelayScan {
  games: RelayGame[];
  fetchedAt: number;
  remaining: string | null;
  cached: boolean;
}

const statusFn = createServerFn({ method: "GET" }).handler(async () => {
  const { relayKeyConfigured } = await import("./oddsrelay-server");
  return { configured: relayKeyConfigured() };
});

const scanFn = createServerFn({ method: "POST" })
  .inputValidator((d: RelayRequest) => ({
    accessToken: typeof d.accessToken === "string" ? d.accessToken : "",
    leagues: Array.isArray(d.leagues) ? d.leagues.filter((k) => typeof k === "string") : [],
    refresh: d.refresh === true,
  }))
  .handler(async ({ data }): Promise<RelayScan> => {
    const { resolveAccess } = await import("./odds-server");
    const { loadRelayGames } = await import("./oddsrelay-server");
    // Every call spends a shared paid quota, so it is a full-access feature.
    const access = await resolveAccess(data.accessToken);
    if (!access.full) throw new Error("The African leagues scanner is part of full access.");
    const known = new Set(RELAY_LEAGUES.map((l) => l.key));
    const leagues = data.leagues.filter((k) => known.has(k));
    if (leagues.length === 0) throw new Error("Select at least one league.");
    return loadRelayGames(leagues, data.refresh);
  });

export async function fetchRelayConfigured(): Promise<boolean> {
  return (await statusFn()).configured;
}

export function fetchRelayScan(req: RelayRequest): Promise<RelayScan> {
  return scanFn({ data: req });
}
