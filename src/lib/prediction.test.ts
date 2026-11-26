import { describe, expect, it } from "vitest";
import { BASE_PROBS, formOf, h2hOf, predict, sameTeam, type MatchResult } from "./prediction";

const m = (date: string, home: string, hs: number, as: number, away: string): MatchResult => ({
  id: `${date}-${home}`,
  date,
  home,
  away,
  homeScore: hs,
  awayScore: as,
});

const results = [
  m("2026-11-01", "Arsenal", 2, 0, "Spurs"),
  m("2026-11-08", "Chelsea", 1, 1, "Arsenal"),
  m("2026-11-15", "Arsenal", 0, 1, "Everton"),
  m("2026-11-22", "Leeds", 0, 3, "Arsenal"),
];

describe("prediction wizard", () => {
  it("matches team names loosely", () => {
    expect(sameTeam("Arsenal FC", "arsenal")).toBe(true);
    expect(sameTeam("Atlético Madrid", "Atletico Madrid")).toBe(true);
    expect(sameTeam("Arsenal", "Chelsea")).toBe(false);
  });

  it("summarises form newest first", () => {
    const f = formOf("Arsenal", results);
    expect(f.letters).toBe("WLDW");
    expect([f.won, f.drawn, f.lost]).toEqual([2, 1, 1]);
    expect(f.goalsFor).toBe(6);
    expect(f.ppg).toBeCloseTo(7 / 4, 9);
  });

  it("counts meetings from the fixture's home side, on either ground", () => {
    const h = h2hOf("Chelsea", "Arsenal", [
      m("2025-01-01", "Arsenal", 0, 2, "Chelsea"),
      m("2025-05-01", "Chelsea", 1, 1, "Arsenal"),
      m("2025-09-01", "Chelsea", 0, 1, "Arsenal"),
      m("2025-10-01", "Chelsea", 5, 0, "Spurs"),
    ]);
    expect(h).toEqual({ played: 3, homeWins: 1, draws: 1, awayWins: 1 });
  });

  it("falls back to the base split with no data, and says so", () => {
    const empty = formOf("X", []);
    const p = predict({
      home: "A",
      away: "B",
      homeForm: empty,
      awayForm: empty,
      h2h: h2hOf("A", "B", []),
    });
    expect(p.probs.W).toBeCloseTo(BASE_PROBS.W, 9);
    expect(p.reasons.map((r) => r.text).join(" ")).toMatch(/results only/);
  });

  it("leans towards the side in better form", () => {
    const strong = formOf(
      "A",
      [1, 2, 3, 4, 5].map((d) => m(`2026-0${d}-01`, "A", 2, 0, "Z")),
    );
    const weak = formOf(
      "B",
      [1, 2, 3, 4, 5].map((d) => m(`2026-0${d}-01`, "B", 0, 2, "Z")),
    );
    const p = predict({
      home: "A",
      away: "B",
      homeForm: strong,
      awayForm: weak,
      h2h: h2hOf("A", "B", []),
    });
    expect(p.probs.W).toBeGreaterThan(BASE_PROBS.W);
    expect(p.probs.L).toBeLessThan(BASE_PROBS.L);
    expect(p.pick).toBe("W");
  });

  it("leans mostly on the market when odds are available", () => {
    const empty = formOf("X", []);
    const market = { W: 0.2, D: 0.25, L: 0.55 };
    const p = predict({
      home: "A",
      away: "B",
      homeForm: empty,
      awayForm: empty,
      h2h: h2hOf("A", "B", []),
      market,
    });
    expect(p.pick).toBe("L");
    expect(p.probs.W + p.probs.D + p.probs.L).toBeCloseTo(1, 9);
    expect(p.probs.L).toBeCloseTo(0.7 * 0.55 + 0.3 * BASE_PROBS.L, 9);
  });
});
