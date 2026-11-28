import { createFileRoute } from "@tanstack/react-router";

// African-leagues scan for the Android app. Full access only: every call
// spends the shared OddsRelay token quota.
export const Route = createFileRoute("/api/mobile/relay-scan")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { bearerToken, guarded } = await import("@/lib/mobile-api");
        return guarded(async () => {
          const { resolveAccess } = await import("@/lib/odds-server");
          const { loadRelayGames } = await import("@/lib/oddsrelay-server");
          const { RELAY_LEAGUES } = await import("@/lib/oddsrelay");
          const access = await resolveAccess(bearerToken(request));
          if (!access.full) throw new Error("The African leagues scanner is part of full access.");
          const body = (await request.json().catch(() => ({}))) as {
            leagues?: unknown;
            refresh?: unknown;
          };
          const known = new Set(RELAY_LEAGUES.map((l) => l.key));
          const leagues = (Array.isArray(body.leagues) ? body.leagues : []).filter(
            (k): k is string => typeof k === "string" && known.has(k),
          );
          if (leagues.length === 0) throw new Error("Select at least one league.");
          return loadRelayGames(leagues, body.refresh === true);
        });
      },
    },
  },
});
