import { createFileRoute } from "@tanstack/react-router";
import { Header } from "@/components/betting/Header";
import { AppShell } from "@/components/layout/AppShell";
import { PayPage } from "@/components/pay/PayPage";

export const Route = createFileRoute("/pay")({
  head: () => ({
    meta: [
      { title: "Get Full Access — One Month, One Payment | OctoOdds" },
      {
        name: "description",
        content:
          "Unlock every OctoOdds analytics tool for one month with a single payment. No auto-renewal.",
      },
      { property: "og:title", content: "Get full access | OctoOdds" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PayRoute,
});

function PayRoute() {
  return (
    <AppShell>
      <Header />
      <PayPage />
    </AppShell>
  );
}
