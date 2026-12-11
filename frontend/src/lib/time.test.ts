import { describe, expect, it } from "vitest";

import {
  chainNow,
  DAY,
  defaultEnd,
  defaultStart,
  durationUnit,
  earliestStart,
  formatClock,
  fromDateTimeLocal,
  HOUR,
  MINUTE,
  splitDuration,
  toDateTimeLocal,
} from "./time";

describe("chainNow", () => {
  it("advances the block timestamp by whole elapsed seconds", () => {
    expect(chainNow(1000, 50_000, 50_000)).toBe(1000);
    expect(chainNow(1000, 50_000, 52_999)).toBe(1002);
  });
  it("never goes back in time if the PC clock jumps backwards", () => {
    expect(chainNow(1000, 50_000, 40_000)).toBe(1000);
  });
});

describe("default times", () => {
  it("start = now + acceptTimeout + 60 s", () => {
    expect(defaultStart(1_000, 15 * MINUTE)).toBe(1_000 + 900 + 60);
  });
  it("end = start + 24 h in 2-player, + 2 h in Solo", () => {
    expect(defaultEnd(5_000, false)).toBe(5_000 + 24 * HOUR);
    expect(defaultEnd(5_000, true)).toBe(5_000 + 2 * HOUR);
  });
  it("earliest accepted start keeps a 30 s margin after the acceptance window", () => {
    expect(earliestStart(1_000, 30)).toBe(1_060);
  });
});

describe("splitDuration / formatClock", () => {
  it("splits days, hours, minutes, seconds", () => {
    expect(splitDuration(DAY + 2 * HOUR + 3 * MINUTE + 4)).toEqual({ days: 1, hours: 2, minutes: 3, seconds: 4 });
  });
  it("treats negative durations as zero", () => {
    expect(splitDuration(-5)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
  it("formats hh:mm:ss", () => {
    expect(formatClock(splitDuration(3 * HOUR + 5 * MINUTE + 9))).toBe("03:05:09");
  });
});

describe("durationUnit", () => {
  it.each([
    [2 * MINUTE, { value: 2, unit: "minute" }],
    [15 * MINUTE, { value: 15, unit: "minute" }],
    [HOUR, { value: 1, unit: "hour" }],
    [24 * HOUR, { value: 24, unit: "hour" }],
    [30, { value: 30, unit: "second" }],
  ])("%i s", (seconds, expected) => {
    expect(durationUnit(seconds)).toEqual(expected);
  });
});

describe("datetime-local conversion", () => {
  it("round-trips to the minute in the local time zone", () => {
    const t = Math.floor(new Date(2026, 11, 24, 18, 30, 0).getTime() / 1000);
    expect(toDateTimeLocal(t)).toBe("2026-12-24T18:30");
    expect(fromDateTimeLocal("2026-12-24T18:30")).toBe(t);
  });
  it("returns null for empty or invalid input", () => {
    expect(fromDateTimeLocal("")).toBeNull();
    expect(fromDateTimeLocal("not a date")).toBeNull();
  });
});
