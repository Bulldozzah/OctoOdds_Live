import { createFileRoute } from "@tanstack/react-router";

// Zoyk posts the final state of a mobile-money payment here (callback_url).
export const Route = createFileRoute("/api/zoyk-callback")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleCallback } = await import("@/lib/payments-server");
        const status = await handleCallback(await request.text());
        return new Response(status === 200 ? "OK" : "", { status });
      },
    },
  },
});
