import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2, Search, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { consensusProbs } from "@/lib/edge";
import { SCAN_SPORTS, sportOfLeague } from "@/lib/live-odds";
import type { Game } from "@/lib/odds-feed";
import { fetchMatchup, fetchPredictionStatus } from "@/lib/prediction-api";
import { formOf, h2hOf, predict, type FormSummary, type MatchResult } from "@/lib/prediction";
import { loadScannerState } from "@/lib/scanner-store";
import type { Odds3 } from "@/lib/scanner";
import type { MatchupData, TeamInfo } from "@/lib/sportsdb-server";
import { fmtDay, hhmm } from "@/components/scanner/ComboCard";

interface Pick {
  home: string;
  away: string;
  sport: string;
  label: string;
  market: Odds3 | null;
}

const STEPS = ["Pick a match", "Check the data", "Your hint"] as const;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const OUTCOME = { W: "Home win", D: "Draw", L: "Away win" } as const;
const newestFirst = (rs: MatchResult[], n: number) =>
  rs
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, n);

export function PredictWizard() {
  const { session } = useAuth();
  const token = session?.access_token ?? "";
  const [step, setStep] = useState(0);
  const [feed, setFeed] = useState<{ configured: boolean; free: boolean } | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<Pick | null>(null);
  const [manual, setManual] = useState({ home: "", away: "", sport: "soccer" });
  const [data, setData] = useState<MatchupData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const now = Date.now();
    setGames(
      (loadScannerState().scan?.games ?? [])
        .filter((g) => g.kickoff > now)
        .sort((a, b) => a.kickoff - b.kickoff),
    );
    fetchPredictionStatus()
      .then(setFeed)
      .catch(() => setFeed({ configured: false, free: false }));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? games.filter((g) => `${g.home} ${g.away} ${g.league}`.toLowerCase().includes(q))
      : games;
    return list.slice(0, 40);
  }, [games, query]);

  const load = async (p: Pick) => {
    setPick(p);
    setStep(1);
    setData(null);
    setError("");
    setLoading(true);
    try {
      setData(
        await fetchMatchup({ accessToken: token, home: p.home, away: p.away, sport: p.sport }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the results.");
    } finally {
      setLoading(false);
    }
  };

  const fromGame = (g: Game) =>
    load({
      home: g.home,
      away: g.away,
      sport: sportOfLeague(g.leagueId)?.id ?? "soccer",
      label: `${g.league} · ${fmtDay(g.kickoff)} ${hhmm(g.kickoff)}`,
      market: Object.keys(g.quotes).length ? consensusProbs(g) : null,
    });

  const summary = useMemo(() => {
    if (!data || !pick) return null;
    const homeName = data.home?.name ?? pick.home;
    const awayName = data.away?.name ?? pick.away;
    const homeForm = formOf(homeName, data.homeResults);
    const awayForm = formOf(awayName, data.awayResults);
    const h2h = h2hOf(homeName, awayName, data.meetings);
    const prediction = predict({
      home: homeName,
      away: awayName,
      homeForm,
      awayForm,
      h2h,
      market: pick.market,
    });
    return { homeName, awayName, homeForm, awayForm, h2h, prediction };
  }, [data, pick]);

  return (
    <main className="mx-auto max-w-[900px] space-y-3 px-2 py-3 sm:px-3">
      <section className="overflow-hidden rounded-md bg-card shadow-card">
        <div className="bg-gradient-header px-4 py-3 text-header-foreground">
          <h1 className="font-display text-xl font-black uppercase italic tracking-tight">
            <span className="text-cta">Prediction</span> wizard
          </h1>
          <p className="text-xs text-header-muted">
            A statistical hint for one match from bookmaker odds, recent form and past meetings. It
            is a guide, not a guarantee.
          </p>
        </div>

        <ol className="grid grid-cols-3 gap-1 px-3 pt-3">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                disabled={i > step || (i === 2 && !summary)}
                onClick={() => setStep(i)}
                className="w-full text-left disabled:cursor-default"
              >
                <span
                  className={`block h-1.5 rounded-full ${i <= step ? "bg-primary" : "bg-muted"}`}
                />
                <span
                  className={`mt-1 block text-[11px] font-bold uppercase ${i === step ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {i + 1}. {s}
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="p-3 sm:p-4">
          {feed?.configured && feed.free && (
            <p className="mb-3 flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-xs text-secondary-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-gold" />
              Running on the free results feed: only the latest home result per team and one past
              meeting each way, so the hint leans almost entirely on the odds.
            </p>
          )}
          {feed?.configured === false && (
            <p className="mb-3 flex items-center gap-2 rounded-md bg-gold/15 px-3 py-2 text-xs text-secondary-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-gold" />
              The results feed isn't set up on the server yet, so hints can't load.
            </p>
          )}

          {step === 0 && (
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-sm font-semibold">From your last scan</p>
                {games.length === 0 ? (
                  <p className="rounded-md bg-muted px-3 py-3 text-xs text-muted-foreground">
                    No upcoming games cached. Run a scan in the Scanner or the African scanner, or
                    type the teams below.
                  </p>
                ) : (
                  <>
                    <label className="mb-2 flex items-center gap-2 rounded-md border border-input bg-card px-2">
                      <Search className="h-4 w-4 text-muted-foreground" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Filter by team or league"
                        className="h-9 w-full bg-transparent text-sm outline-none"
                      />
                    </label>
                    <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
                      {shown.map((g) => (
                        <li key={g.id}>
                          <button
                            type="button"
                            onClick={() => void fromGame(g)}
                            className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                          >
                            <span className="min-w-0 flex-1 truncate font-semibold">
                              {g.home} <span className="text-muted-foreground">vs</span> {g.away}
                            </span>
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {g.league} · {fmtDay(g.kickoff)} {hhmm(g.kickoff)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              <form
                className="space-y-2 border-t pt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void load({ ...manual, label: "Entered by hand", market: null });
                }}
              >
                <p className="text-sm font-semibold">Or type the teams</p>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_160px]">
                  {(["home", "away"] as const).map((k) => (
                    <input
                      key={k}
                      value={manual[k]}
                      onChange={(e) => setManual({ ...manual, [k]: e.target.value })}
                      placeholder={k === "home" ? "Home team" : "Away team"}
                      className="h-9 rounded-md border border-input bg-card px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                    />
                  ))}
                  <select
                    value={manual.sport}
                    onChange={(e) => setManual({ ...manual, sport: e.target.value })}
                    aria-label="Sport"
                    className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  >
                    {SCAN_SPORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={!manual.home.trim() || !manual.away.trim()}
                  className="btn-cta h-9 px-4 text-xs disabled:opacity-50"
                >
                  Look up <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}

          {step === 1 && pick && (
            <div className="space-y-3">
              <p className="text-sm">
                <b>{pick.home}</b> vs <b>{pick.away}</b>{" "}
                <span className="text-muted-foreground">· {pick.label}</span>
              </p>
              {loading && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading results…
                </p>
              )}
              {error && (
                <p className="rounded-md bg-down/10 px-3 py-2 text-sm text-down">{error}</p>
              )}
              {summary && data && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TeamCard
                      side="Home"
                      asked={pick.home}
                      found={data.home}
                      form={summary.homeForm}
                      results={data.homeResults}
                    />
                    <TeamCard
                      side="Away"
                      asked={pick.away}
                      found={data.away}
                      form={summary.awayForm}
                      results={data.awayResults}
                    />
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-[11px] font-bold uppercase text-secondary-foreground">
                      Past meetings · {summary.h2h.played}
                    </p>
                    {data.meetings.length === 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        None found in the results feed.
                      </p>
                    ) : (
                      <ResultList results={newestFirst(data.meetings, 6)} />
                    )}
                  </div>
                  {!pick.market && (
                    <p className="text-xs text-muted-foreground">
                      No odds for this match, so the hint will use results only. Pick the match from
                      a scan to include the bookmakers' view.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {step === 2 && summary && (
            <Hint home={summary.homeName} away={summary.awayName} prediction={summary.prediction} />
          )}
        </div>

        <div className="flex justify-between border-t px-3 py-3">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
            className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-xs font-bold uppercase disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          {step === 1 && (
            <button
              type="button"
              disabled={!summary}
              onClick={() => setStep(2)}
              className="btn-cta h-9 px-4 text-xs disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" /> Show my hint
            </button>
          )}
          {step === 2 && (
            <button type="button" onClick={() => setStep(0)} className="btn-cta h-9 px-4 text-xs">
              Another match
            </button>
          )}
        </div>
      </section>
    </main>
  );
}

function TeamCard({
  side,
  asked,
  found,
  form,
  results,
}: {
  side: string;
  asked: string;
  found: TeamInfo | null;
  form: FormSummary;
  results: MatchResult[];
}) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-[11px] font-bold uppercase text-secondary-foreground">{side}</p>
      {found ? (
        <div className="mt-1 flex items-center gap-2">
          {found.badge && <img src={`${found.badge}/tiny`} alt="" className="h-6 w-6" />}
          <div className="min-w-0">
            <p className="truncate font-semibold">{found.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{found.league}</p>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-sm text-down">
          “{asked}” wasn't found. Go back and type the club's usual name.
        </p>
      )}
      {form.played > 0 ? (
        <>
          <p className="mt-2 flex gap-1">
            {[...form.letters].map((l, i) => (
              <span
                key={i}
                className={`grid h-6 w-6 place-items-center rounded text-[11px] font-black text-white ${l === "W" ? "bg-up" : l === "D" ? "bg-muted-foreground" : "bg-down"}`}
              >
                {l}
              </span>
            ))}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {form.ppg.toFixed(1)} points per game · goals {form.goalsFor}–{form.goalsAgainst}
          </p>
          <ResultList results={newestFirst(results, 5)} />
        </>
      ) : (
        found && (
          <p className="mt-2 text-xs text-muted-foreground">No recent results in the feed.</p>
        )
      )}
    </div>
  );
}

function ResultList({ results }: { results: MatchResult[] }) {
  return (
    <ul className="mt-2 space-y-0.5 text-[12px]">
      {results.map((r) => (
        <li key={r.id} className="flex gap-2">
          <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{r.date}</span>
          <span className="min-w-0 truncate">
            {r.home}{" "}
            <b className="tabular-nums">
              {r.homeScore}–{r.awayScore}
            </b>{" "}
            {r.away}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Hint({
  home,
  away,
  prediction,
}: {
  home: string;
  away: string;
  prediction: ReturnType<typeof predict>;
}) {
  const { probs, pick, confidence, reasons, market } = prediction;
  const rows = [
    { k: "W" as const, label: home },
    { k: "D" as const, label: "Draw" },
    { k: "L" as const, label: away },
  ];
  return (
    <div className="space-y-4">
      <div className="rounded-md bg-muted/60 p-3 text-center">
        <p className="text-[11px] font-bold uppercase text-secondary-foreground">
          Most likely outcome
        </p>
        <p className="font-display text-2xl font-black uppercase">
          {pick === "D" ? "Draw" : pick === "W" ? home : away}
        </p>
        <p className="text-xs text-muted-foreground">
          {OUTCOME[pick]} · {pct(probs[pick])} · {confidence} confidence
        </p>
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.k}>
            <div className="flex justify-between text-xs">
              <span className="font-semibold">{r.label}</span>
              <span className="tabular-nums">{pct(probs[r.k])}</span>
            </div>
            <div className="mt-0.5 h-2.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${r.k === pick ? "bg-cta" : "bg-primary/60"}`}
                style={{ width: `${probs[r.k] * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div>
        <p className="mb-1 text-[11px] font-bold uppercase text-secondary-foreground">Why</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {reasons.map((r) => (
            <li key={r.text}>{r.text}</li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {market
            ? "The hint is 70% the bookmakers' margin-free odds and 30% recent form and past meetings."
            : "Without odds, the hint starts from a typical home/draw/away split and adjusts it for form and past meetings."}{" "}
          Matches are unpredictable. This is information, not advice or a promise of any result.
        </p>
      </div>
    </div>
  );
}
