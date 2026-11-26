import { createFileRoute } from "@tanstack/react-router";
import { Header } from "@/components/betting/Header";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import { PredictWizard } from "@/components/predict/PredictWizard";

export const Route = createFileRoute("/predict")({
  head: () => ({
    meta: [
      { title: "Prediction Wizard — Form, Head-to-Head and Odds | OctoOdds" },
      {
        name: "description",
        content:
          "A statistical hint for one match from bookmaker odds, each team's recent form and their past meetings.",
      },
      { property: "og:title", content: "Prediction Wizard | OctoOdds" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PredictPage,
});

function PredictPage() {
  return (
    <AppShell>
      <Header />
      <ProtectedRoute>
        <PredictWizard />
      </ProtectedRoute>
    </AppShell>
  );
}
