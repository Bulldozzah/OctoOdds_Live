import { createFileRoute } from "@tanstack/react-router";

// Team form and past meetings for the Android Prediction wizard. Full access only.
export const Route = createFileRoute("/api/mobile/matchup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { bearerToken, guarded } = await import("@/lib/mobile-api");
        return guarded(async () => {
          const { resolveAccess } = await import("@/lib/odds-server");
          const { loadMatchup, sportsDbConfigured, sportsDbFreeKey } =
            await import("@/lib/sportsdb-server");
          const access = await resolveAccess(bearerToken(request));
          if (!access.full) throw new Error("The Prediction wizard is part of full access.");
          if (!sportsDbConfigured())
            throw new Error("The results feed isn't set up on the server yet.");
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const clean = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");
          const home = clean(body["home"]);
          const away = clean(body["away"]);
          if (!home || !away) throw new Error("Enter both teams.");
          const data = await loadMatchup(home, away, clean(body["sport"]) || "soccer");
          return { ...data, freeKey: sportsDbFreeKey() };
        });
      },
    },
  },
});
