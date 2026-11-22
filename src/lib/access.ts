// Free vs full access. "Full" is the existing paid-access rule (paywall off,
// admin/superuser, or an active one-month plan); everyone else signed in is
// "free": every page is visible, but only the allowance below is usable.
// Pure logic only, so the browser and the server share one definition and the
// rules are unit-testable.

export type Tier = "full" | "free";

export const FREE_LIMITS = {
  /** Calculate / Balance / Balance win presses per rolling 24 hours. */
  calcsPer24h: 2,
  /** Highest event count the free calculator offers. */
  maxEvents: 2,
  /** Live scans (one league each) until the account pays; a payment resets them. */
  scansTotal: 3,
  /** Minimum hours between two free live scans. */
  scanGapHours: 24,
} as const;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Stored calculation times still inside the rolling 24-hour window. */
export function recentCalcs(raw: string | null, now: number): number[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list)
      ? list.filter((t): t is number => typeof t === "number" && t <= now && now - t < DAY)
      : [];
  } catch {
    return [];
  }
}

/** The value to store after one more calculation. */
export const bumpCalcs = (raw: string | null, now: number): string =>
  JSON.stringify([...recentCalcs(raw, now), now]);

export const calcsLeft = (used: number): number => Math.max(0, FREE_LIMITS.calcsPer24h - used);

/** When the oldest calculation in the window expires and frees a slot. */
export const nextCalcAt = (times: number[]): number | null =>
  times.length ? Math.min(...times) + DAY : null;

export interface FreeScanState {
  used: number;
  /** Epoch ms of the latest free scan, or null if none yet. */
  lastAt: number | null;
}

export type ScanVerdict =
  | { ok: true; left: number }
  | { ok: false; reason: "lifetime" }
  | { ok: false; reason: "cooldown"; nextAt: number; left: number };

/**
 * Mirrors consume_free_scan() in supabase/migrations: scans made before the
 * latest payment (`paidAt`) no longer count, then the cap, then the gap.
 */
export function scanVerdict(
  state: FreeScanState | null,
  now: number,
  paidAt: number | null = null,
): ScanVerdict {
  const reset = state?.lastAt != null && paidAt != null && paidAt > state.lastAt;
  const used = reset ? 0 : (state?.used ?? 0);
  const left = Math.max(0, FREE_LIMITS.scansTotal - used);
  if (left === 0) return { ok: false, reason: "lifetime" };
  if (!reset && state?.lastAt != null) {
    const nextAt = state.lastAt + FREE_LIMITS.scanGapHours * HOUR;
    if (nextAt > now) return { ok: false, reason: "cooldown", nextAt, left };
  }
  return { ok: true, left };
}

/** "5h 20m", "45m" — how long until something opens again. */
export function untilText(at: number, now: number): string {
  const mins = Math.max(1, Math.ceil((at - now) / 60_000));
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
}
