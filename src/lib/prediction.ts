/**
 * Prediction wizard math: a transparent hint for one fixture built from the
 * market's margin-free chances, each side's recent form and their past
 * meetings. Pure functions only — the page fetches, this module decides.
 */
import type { Odds3 } from "./scanner";

/** One finished match, as the results feed reports it. */
export interface MatchResult {
  id: string;
  date: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  league?: string;
}

export interface FormSummary {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  /** Points per game on a 3/1/0 scale. */
  ppg: number;
  /** Most recent first, e.g. "WDLWW". */
  letters: string;
}

export interface H2HSummary {
  played: number;
  /** Wins for the fixture's home side, whichever ground the meeting was on. */
  homeWins: number;
  draws: number;
  awayWins: number;
}

export interface Reason {
  text: string;
  /** Which outcome the reason pushes towards. */
  leans: "W" | "D" | "L" | "none";
}

export interface Prediction {
  probs: Odds3;
  /** Stats-only chances before blending with the market. */
  statsProbs: Odds3;
  market: Odds3 | null;
  pick: "W" | "D" | "L";
  confidence: "low" | "medium" | "high";
  reasons: Reason[];
}

/** Average split for a football fixture with home advantage, used without a market. */
export const BASE_PROBS: Odds3 = { W: 0.45, D: 0.27, L: 0.28 };
/** How much of the final hint the market carries when it is available. */
export const MARKET_WEIGHT = 0.7;
/** Largest shift form can make to the home/away chances. */
const FORM_SHIFT = 0.12;
/** Largest shift past meetings can make. */
const H2H_SHIFT = 0.06;
/** Form counts fully from this many games; fewer games count proportionally less. */
const FULL_SAMPLE = 5;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|afc|cf|sc)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const sameTeam = (a: string, b: string) => norm(a) === norm(b);

/** Form of `team` over the given results, newest first, capped at `last`. */
export function formOf(team: string, results: MatchResult[], last = 5): FormSummary {
  const own = results
    .filter((r) => sameTeam(r.home, team) || sameTeam(r.away, team))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, last);
  const f: FormSummary = {
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    ppg: 0,
    letters: "",
  };
  for (const r of own) {
    const atHome = sameTeam(r.home, team);
    const gf = atHome ? r.homeScore : r.awayScore;
    const ga = atHome ? r.awayScore : r.homeScore;
    f.played++;
    f.goalsFor += gf;
    f.goalsAgainst += ga;
    if (gf > ga) {
      f.won++;
      f.letters += "W";
    } else if (gf === ga) {
      f.drawn++;
      f.letters += "D";
    } else {
      f.lost++;
      f.letters += "L";
    }
  }
  f.ppg = f.played ? (3 * f.won + f.drawn) / f.played : 0;
  return f;
}

/** Past meetings of the two sides, from the fixture's home side's point of view. */
export function h2hOf(home: string, away: string, results: MatchResult[], last = 6): H2HSummary {
  const meetings = results
    .filter(
      (r) =>
        (sameTeam(r.home, home) && sameTeam(r.away, away)) ||
        (sameTeam(r.home, away) && sameTeam(r.away, home)),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, last);
  const h: H2HSummary = { played: 0, homeWins: 0, draws: 0, awayWins: 0 };
  for (const r of meetings) {
    const homeGoals = sameTeam(r.home, home) ? r.homeScore : r.awayScore;
    const awayGoals = sameTeam(r.home, home) ? r.awayScore : r.homeScore;
    h.played++;
    if (homeGoals > awayGoals) h.homeWins++;
    else if (homeGoals === awayGoals) h.draws++;
    else h.awayWins++;
  }
  return h;
}

const normalize = (p: Odds3): Odds3 => {
  const c = { W: Math.max(p.W, 0.02), D: Math.max(p.D, 0.02), L: Math.max(p.L, 0.02) };
  const s = c.W + c.D + c.L;
  return { W: c.W / s, D: c.D / s, L: c.L / s };
};

/** Moves `amount` of probability from L to W (negative moves it the other way). */
const lean = (p: Odds3, amount: number): Odds3 => ({ W: p.W + amount, D: p.D, L: p.L - amount });

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function predict(input: {
  home: string;
  away: string;
  homeForm: FormSummary;
  awayForm: FormSummary;
  h2h: H2HSummary;
  market?: Odds3 | null;
}): Prediction {
  const { home, away, homeForm, awayForm, h2h } = input;
  const market = input.market ?? null;
  const reasons: Reason[] = [];
  let stats = { ...BASE_PROBS };

  if (homeForm.played && awayForm.played) {
    const sample = Math.min(homeForm.played, awayForm.played, FULL_SAMPLE) / FULL_SAMPLE;
    const diff = (homeForm.ppg - awayForm.ppg) / 3;
    stats = lean(stats, FORM_SHIFT * diff * sample);
    reasons.push({
      text: `Form: ${home} ${homeForm.ppg.toFixed(1)} points per game (${homeForm.letters}) vs ${away} ${awayForm.ppg.toFixed(1)} (${awayForm.letters}).`,
      leans: Math.abs(diff) < 0.1 ? "none" : diff > 0 ? "W" : "L",
    });
  } else {
    reasons.push({ text: "Not enough recent results to judge form.", leans: "none" });
  }

  if (h2h.played) {
    const sample = Math.min(h2h.played, FULL_SAMPLE) / FULL_SAMPLE;
    const diff = (h2h.homeWins - h2h.awayWins) / h2h.played;
    stats = lean(stats, H2H_SHIFT * diff * sample);
    const drawRate = h2h.draws / h2h.played;
    stats = { ...stats, D: stats.D + H2H_SHIFT * (drawRate - BASE_PROBS.D) * sample };
    reasons.push({
      text: `Last ${h2h.played} meetings: ${home} ${h2h.homeWins} wins, ${h2h.draws} draws, ${away} ${h2h.awayWins} wins.`,
      leans:
        drawRate >= 0.5
          ? "D"
          : h2h.homeWins === h2h.awayWins
            ? "none"
            : h2h.homeWins > h2h.awayWins
              ? "W"
              : "L",
    });
  } else {
    reasons.push({ text: "No past meetings found.", leans: "none" });
  }

  const statsProbs = normalize(stats);
  const probs = market
    ? normalize({
        W: MARKET_WEIGHT * market.W + (1 - MARKET_WEIGHT) * statsProbs.W,
        D: MARKET_WEIGHT * market.D + (1 - MARKET_WEIGHT) * statsProbs.D,
        L: MARKET_WEIGHT * market.L + (1 - MARKET_WEIGHT) * statsProbs.L,
      })
    : statsProbs;

  if (market) {
    const fav = (["W", "D", "L"] as const).reduce((a, b) => (market[b] > market[a] ? b : a));
    reasons.unshift({
      text: `Bookmakers (margin removed): ${home} ${pct(market.W)}, draw ${pct(market.D)}, ${away} ${pct(market.L)}.`,
      leans: fav,
    });
  } else {
    reasons.unshift({
      text: "No odds for this match, so the hint uses results only and is less reliable.",
      leans: "none",
    });
  }

  const ranked = (["W", "D", "L"] as const).slice().sort((a, b) => probs[b] - probs[a]);
  const gap = probs[ranked[0]!] - probs[ranked[1]!];
  const confidence = gap >= 0.2 ? "high" : gap >= 0.08 ? "medium" : "low";
  return { probs, statsProbs, market, pick: ranked[0]!, confidence, reasons };
}
