import { createFileRoute } from "@tanstack/react-router";

// API quota levels for the Android admin screen. Administrators only.
export const Route = createFileRoute("/api/mobile/usage")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { bearerToken, guarded } = await import("@/lib/mobile-api");
        return guarded(async () => {
          const { resolveAccess } = await import("@/lib/odds-server");
          const { assertAdmin, loadApiUsage } = await import("@/lib/usage-server");
          const token = bearerToken(request);
          const access = await resolveAccess(token);
          await assertAdmin(access.client, token);
          return loadApiUsage();
        });
      },
    },
  },
});
