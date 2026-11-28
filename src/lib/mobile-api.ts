// Shared plumbing for the plain-JSON endpoints the Android app calls
// (src/routes/api/mobile/*). They run the same server code as the web app's
// server functions, so API keys and access rules stay on the server.

/** The Supabase access token from `Authorization: Bearer <token>`. */
export const bearerToken = (request: Request): string =>
  (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** Runs a handler and turns thrown errors into `{ error }` JSON the app can show. */
export async function guarded(run: () => Promise<unknown>): Promise<Response> {
  try {
    return json(await run());
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Request failed." }, 400);
  }
}
