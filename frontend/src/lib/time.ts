// Pure time helpers. All values are unix seconds (chain time), never the PC clock.

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Margin added to the acceptance window for wallet signing and block inclusion (spec §7.4). */
export const START_MARGIN = 60;
/** Minimum margin still accepted when the user picks a start time by hand. */
export const MIN_START_MARGIN = 30;
/** Default match length after the start. */
export const DEFAULT_DURATION_2P = 24 * HOUR;
export const DEFAULT_DURATION_SOLO = 2 * HOUR;
/** A move button is disabled this long before roundDeadline (spec §7.4). */
export const MOVE_SAFETY_MARGIN = 15;

export const MOVE_TIMEOUT_PRESETS = [5 * MINUTE, 15 * MINUTE, HOUR, 24 * HOUR] as const;
export const ACCEPT_TIMEOUT_PRESETS = [2 * MINUTE, 15 * MINUTE, HOUR, 24 * HOUR] as const;
export const DEFAULT_MOVE_TIMEOUT = 15 * MINUTE;
export const DEFAULT_ACCEPT_TIMEOUT = 15 * MINUTE;

/** Chain "now": last block timestamp advanced by the local time elapsed since it was seen. */
export function chainNow(blockTimestamp: number, seenAtMs: number, nowMs: number): number {
  return blockTimestamp + Math.max(0, Math.floor((nowMs - seenAtMs) / 1000));
}

/**
 * Offset (ms) between the chain clock and this computer, from block reads: each read gives
 * sample = block timestamp - local time when the block was received. The latest block is 0 to 12 s
 * old when read, so every sample is at most the true offset: keep the largest. A sample more than
 * CLOCK_JUMP_MS away means the local clock was changed (NTP, manual): start again from it.
 */
export const CLOCK_JUMP_MS = 30_000;

export function mergeClockOffset(best: number | undefined, sample: number): number {
  if (best === undefined || Math.abs(sample - best) > CLOCK_JUMP_MS) return sample;
  return Math.max(best, sample);
}

/** Chain "now" in unix seconds from the local clock and the offset. */
export function chainNowFromOffset(localMs: number, offsetMs: number): number {
  return Math.floor((localMs + offsetMs) / 1000);
}

export function defaultStart(now: number, acceptTimeout: number): number {
  return now + acceptTimeout + START_MARGIN;
}

export function defaultEnd(start: number, solo: boolean): number {
  return start + (solo ? DEFAULT_DURATION_SOLO : DEFAULT_DURATION_2P);
}

/** Earliest start the form accepts (the contract needs start >= block.timestamp + acceptTimeout). */
export function earliestStart(now: number, acceptTimeout: number): number {
  return now + acceptTimeout + MIN_START_MARGIN;
}

export type DurationParts = { days: number; hours: number; minutes: number; seconds: number };

/** Splits a number of seconds (negative counts as 0). */
export function splitDuration(totalSeconds: number): DurationParts {
  const s = Math.max(0, Math.floor(totalSeconds));
  return {
    days: Math.floor(s / DAY),
    hours: Math.floor((s % DAY) / HOUR),
    minutes: Math.floor((s % HOUR) / MINUTE),
    seconds: s % MINUTE,
  };
}

/** "02:03:04" (hours:minutes:seconds, days excluded). */
export function formatClock({ hours, minutes, seconds }: DurationParts): string {
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
}

/** Largest whole unit of a preset duration, for labels like "15 min" or "24 h". */
export function durationUnit(seconds: number): { value: number; unit: "second" | "minute" | "hour" | "day" } {
  if (seconds >= HOUR && seconds % HOUR === 0) return { value: seconds / HOUR, unit: "hour" };
  if (seconds >= MINUTE && seconds % MINUTE === 0) return { value: seconds / MINUTE, unit: "minute" };
  return { value: seconds, unit: "second" };
}

/** Unix seconds -> value of an <input type="datetime-local"> in the browser time zone. */
export function toDateTimeLocal(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Value of an <input type="datetime-local"> (browser time zone) -> unix seconds, or null if empty/invalid. */
export function fromDateTimeLocal(value: string): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}
