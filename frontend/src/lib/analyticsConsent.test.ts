import { describe, expect, it } from "vitest";

import { CONSENT_KEY, readConsent } from "./analyticsConsent";

const storage = (value: string | null) => ({ getItem: (k: string) => (k === CONSENT_KEY ? value : null) });

describe("readConsent", () => {
  it("returns the saved choice", () => {
    expect(readConsent(storage("granted"))).toBe("granted");
    expect(readConsent(storage("denied"))).toBe("denied");
  });

  it("returns null when not asked yet or the value is unknown", () => {
    expect(readConsent(storage(null))).toBeNull();
    expect(readConsent(storage("yes"))).toBeNull();
  });

  it("returns null when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(readConsent(blocked)).toBeNull();
  });
});
