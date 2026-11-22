import { describe, expect, it } from "vitest";
import {
  FREE_LIMITS,
  bumpCalcs,
  calcsLeft,
  nextCalcAt,
  recentCalcs,
  scanVerdict,
  untilText,
} from "./access";

const T = Date.UTC(2026, 10, 21, 10, 0, 0);
const HOUR = 3_600_000;

describe("rolling 24-hour calculation allowance", () => {
  it("counts calculations inside the window", () => {
    expect(recentCalcs(null, T)).toEqual([]);
    const two = bumpCalcs(bumpCalcs(null, T), T + HOUR);
    expect(recentCalcs(two, T + HOUR)).toHaveLength(2);
    expect(calcsLeft(2)).toBe(0);
    expect(calcsLeft(0)).toBe(FREE_LIMITS.calcsPer24h);
  });

  it("frees a slot 24 hours after each calculation, not at midnight", () => {
    const two = bumpCalcs(bumpCalcs(null, T), T + HOUR);
    expect(recentCalcs(two, T + 23 * HOUR)).toHaveLength(2);
    expect(recentCalcs(two, T + 24 * HOUR)).toEqual([T + HOUR]);
    expect(nextCalcAt(recentCalcs(two, T + 2 * HOUR))).toBe(T + 24 * HOUR);
  });

  it("ignores corrupt storage", () => {
    expect(recentCalcs("not json", T)).toEqual([]);
    expect(recentCalcs('{"day":"x"}', T)).toEqual([]);
  });
});

describe("free scan allowance", () => {
  it("allows the first scan", () => {
    expect(scanVerdict(null, T)).toEqual({ ok: true, left: 3 });
  });

  it("blocks a second scan inside 24 hours, then reopens", () => {
    const state = { used: 1, lastAt: T };
    expect(scanVerdict(state, T + 23 * HOUR)).toEqual({
      ok: false,
      reason: "cooldown",
      nextAt: T + 24 * HOUR,
      left: 2,
    });
    expect(scanVerdict(state, T + 24 * HOUR)).toEqual({ ok: true, left: 2 });
  });

  it("stops after three scans until the account pays", () => {
    const spent = { used: 3, lastAt: T - 100 * HOUR };
    expect(scanVerdict(spent, T)).toEqual({ ok: false, reason: "lifetime" });
    expect(scanVerdict(spent, T, T - 200 * HOUR)).toEqual({ ok: false, reason: "lifetime" });
    expect(scanVerdict(spent, T, T - 50 * HOUR)).toEqual({ ok: true, left: 3 });
  });

  it("formats the wait", () => {
    expect(untilText(T + 5 * HOUR + 20 * 60_000, T)).toBe("5h 20m");
    expect(untilText(T + 45 * 60_000, T)).toBe("45m");
  });
});
