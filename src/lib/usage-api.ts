// Client-safe server function behind the admin dashboard's API usage card.
import { createServerFn } from "@tanstack/react-start";
import type { ApiUsage } from "./usage-server";

export type { ApiUsage, FeedUsage } from "./usage-server";

const usageFn = createServerFn({ method: "POST" })
  .inputValidator((d: { accessToken: string }) => ({
    accessToken: typeof d.accessToken === "string" ? d.accessToken : "",
  }))
  .handler(async ({ data }): Promise<ApiUsage> => {
    const { resolveAccess } = await import("./odds-server");
    const { assertAdmin, loadApiUsage } = await import("./usage-server");
    const access = await resolveAccess(data.accessToken);
    await assertAdmin(access.client, data.accessToken);
    return loadApiUsage();
  });

export function fetchApiUsage(accessToken: string): Promise<ApiUsage> {
  return usageFn({ data: { accessToken } });
}
