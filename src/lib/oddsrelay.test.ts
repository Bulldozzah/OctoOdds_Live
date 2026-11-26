import { describe, expect, it } from "vitest";
import {
  leagueOfCompetition,
  normalizeRelayEvents,
  toRelayFeedGames,
  type RawRelayEvent,
} from "./oddsrelay";

const book = (key: string, w?: number, d?: number, l?: number) => ({
  key,
  title: `${key.replace("_zm", "")} ZM`,
  markets: [
    {
      key: "h2h",
      outcomes: [
        { side: "draw", price: d },
        { side: "away", price: l },
        { side: "home", price: w },
      ],
    },
  ],
});

const event = (
  id: string,
  books: ReturnType<typeof book>[],
  competition = "soccer_zambia_super_league",
): RawRelayEvent => ({
  id,
  sport_key: "soccer_super_league",
  competition_key: competition,
  commence_time: "2026-11-26T13:00:00Z",
  home_team: "Zesco United",
  away_team: "Power Dynamos",
  bookmakers: books,
});

describe("oddsrelay normalisation", () => {
  it("reads 1X2 prices by side, whatever order the outcomes arrive in", () => {
    const [g] = normalizeRelayEvents([event("a", [book("betpawa_zm", 2.1, 3.2, 3.5)])]);
    expect(g!.books[0]).toMatchObject({ key: "betpawa", title: "betpawa", W: 2.1, D: 3.2, L: 3.5 });
  });

  it("drops bookmakers missing a side and events left with none", () => {
    const rows = normalizeRelayEvents([
      event("a", [book("betpawa_zm", 2.1, 3.2, 3.5), book("msport_zm", 2.2, undefined, 3.4)]),
      event("b", [book("msport_zm", 2.2, 3.1, undefined)]),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a"]);
    expect(rows[0]!.books.map((b) => b.key)).toEqual(["betpawa"]);
  });

  it("de-duplicates events and sorts by kickoff", () => {
    const late = {
      ...event("late", [book("betpawa_zm", 2, 3, 4)]),
      commence_time: "2026-11-27T10:00:00Z",
    };
    const rows = normalizeRelayEvents([late, event("a", [book("betpawa_zm", 2, 3, 4)]), late]);
    expect(rows.map((r) => r.id)).toEqual(["a", "late"]);
  });

  it("maps the feed's alternative competition keys onto one league", () => {
    expect(leagueOfCompetition("soccer_psl")?.title).toBe("South Africa PSL");
    expect(leagueOfCompetition("soccer_international_caf_champions_league")?.title).toBe(
      "CAF Champions League",
    );
    expect(leagueOfCompetition("soccer_unknown")).toBeUndefined();
  });

  it("converts to scanner games with every quote stamped with the read time", () => {
    const rows = normalizeRelayEvents([
      event("a", [book("betpawa_zm", 2.1, 3.2, 3.5)], "soccer_psl"),
    ]);
    const { games, bookTitles } = toRelayFeedGames(rows, 1234);
    expect(games[0]).toMatchObject({
      id: "a",
      leagueId: "soccer_south_africa_psl",
      league: "South Africa PSL",
    });
    expect(games[0]!.quotes["betpawa"]).toEqual({ W: 2.1, D: 3.2, L: 3.5, updatedAt: 1234 });
    expect(bookTitles["betpawa"]).toBe("betpawa");
  });
});
