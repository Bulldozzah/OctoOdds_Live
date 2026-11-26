/**
 * Client-safe half of the OddsRelay feed, used by the African-leagues scanner.
 * It holds the curated league list, turns the raw feed into 1X2 fixtures and
 * converts them to the odds-feed `Game` shape, so the Scanner/Edge math runs
 * on them unchanged. The key and the HTTP calls live in oddsrelay-server.ts.
 */
import type { Game, Quote } from "./odds-feed";

export interface RelayLeague {
  /** Competition key the feed filters on. */
  key: string;
  title: string;
  country: string;
  flag: string;
  /** Other competition keys the feed uses for the same league. */
  aliases?: string[];
}

/** Leagues The Odds API doesn't carry, with the Zambian bookmakers' prices. */
export const RELAY_LEAGUES: readonly RelayLeague[] = [
  {
    key: "soccer_zambia_super_league",
    title: "Zambia Super League",
    country: "Zambia",
    flag: "🇿🇲",
  },
  {
    key: "soccer_south_africa_psl",
    title: "South Africa PSL",
    country: "South Africa",
    flag: "🇿🇦",
    aliases: ["soccer_psl", "soccer_south_africa_premier_competition"],
  },
  {
    key: "soccer_caf_champions_league",
    title: "CAF Champions League",
    country: "Africa",
    flag: "🌍",
    aliases: ["soccer_international_caf_champions_league"],
  },
  {
    key: "soccer_caf_confederation_cup",
    title: "CAF Confederation Cup",
    country: "Africa",
    flag: "🌍",
  },
  {
    key: "soccer_kenyan_premier_league",
    title: "Kenyan Premier League",
    country: "Kenya",
    flag: "🇰🇪",
  },
  {
    key: "soccer_nigeria_premier_league",
    title: "Nigeria Premier League",
    country: "Nigeria",
    flag: "🇳🇬",
  },
  {
    key: "soccer_tanzania_premier_league",
    title: "Tanzania Premier League",
    country: "Tanzania",
    flag: "🇹🇿",
  },
  {
    key: "soccer_ugandan_premier_league",
    title: "Uganda Premier League",
    country: "Uganda",
    flag: "🇺🇬",
  },
  {
    key: "soccer_botswana_premier_league",
    title: "Botswana Premier League",
    country: "Botswana",
    flag: "🇧🇼",
  },
];

export const leagueOfCompetition = (competition: string): RelayLeague | undefined =>
  RELAY_LEAGUES.find((l) => l.key === competition || l.aliases?.includes(competition));

export interface RelayBook {
  /** Bookmaker id without the region suffix, e.g. "betpawa". */
  key: string;
  title: string;
  W: number;
  D: number;
  L: number;
}

export interface RelayGame {
  id: string;
  competition: string;
  competitionTitle: string;
  home: string;
  away: string;
  commence: string;
  books: RelayBook[];
}

interface RawOutcome {
  side?: string;
  price?: number | undefined;
}
interface RawBook {
  key: string;
  title?: string;
  markets?: { key: string; outcomes?: RawOutcome[] }[];
}
export interface RawRelayEvent {
  id: string;
  sport_title?: string;
  competition_key?: string;
  sport_key?: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: RawBook[];
}

const bookId = (key: string) => key.replace(/_[a-z]{2}$/, "");
const bookTitle = (title: string | undefined, key: string) =>
  (title ?? bookId(key)).replace(/\s+[A-Z]{2}$/, "");

/** Keeps events that have at least one bookmaker pricing home, draw and away. */
export function normalizeRelayEvents(events: RawRelayEvent[]): RelayGame[] {
  const seen = new Set<string>();
  const out: RelayGame[] = [];
  for (const e of events) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    const books: RelayBook[] = [];
    for (const b of e.bookmakers ?? []) {
      const market = b.markets?.find((m) => m.key === "h2h");
      const price = (side: string) => market?.outcomes?.find((o) => o.side === side)?.price ?? 0;
      const [W, D, L] = [price("home"), price("draw"), price("away")];
      if (W > 1 && D > 1 && L > 1)
        books.push({ key: bookId(b.key), title: bookTitle(b.title, b.key), W, D, L });
    }
    if (books.length === 0) continue;
    const competition = e.competition_key ?? e.sport_key ?? "";
    out.push({
      id: e.id,
      competition,
      competitionTitle: leagueOfCompetition(competition)?.title ?? e.sport_title ?? competition,
      home: e.home_team,
      away: e.away_team,
      commence: e.commence_time,
      books,
    });
  }
  return out.sort((a, b) => a.commence.localeCompare(b.commence));
}

/**
 * Feed fixtures -> odds-feed Games. Every price is stamped with the time the
 * feed was read: the feed drops a bookmaker it hasn't read within a couple of
 * minutes, so a price it serves is as fresh as that read.
 */
export function toRelayFeedGames(
  games: RelayGame[],
  fetchedAt: number,
): { games: Game[]; bookTitles: Record<string, string> } {
  const bookTitles: Record<string, string> = {};
  const out = games.map((g): Game => {
    const league = leagueOfCompetition(g.competition);
    const quotes: Record<string, Quote> = {};
    for (const b of g.books) {
      bookTitles[b.key] = b.title;
      quotes[b.key] = { W: b.W, D: b.D, L: b.L, updatedAt: fetchedAt };
    }
    return {
      id: g.id,
      leagueId: league?.key ?? g.competition,
      league: g.competitionTitle,
      flag: league?.flag ?? "🌍",
      home: g.home,
      away: g.away,
      kickoff: Date.parse(g.commence),
      fetchedAt,
      quotes,
    };
  });
  return { games: out, bookTitles };
}
