import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

// Flattens {"A": {"b": "x"}} into ["A.b"]
function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v !== null && typeof v === "object" ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("messages", () => {
  it("fr has exactly the same keys as en", () => {
    expect(keys(fr).sort()).toEqual(keys(en).sort());
  });

  it("has no empty strings", () => {
    const empty = (o: object) =>
      keys(o).filter(
        (k) => k.split(".").reduce<unknown>((acc, part) => (acc as Record<string, unknown>)[part], o) === "",
      );
    expect(empty(en)).toEqual([]);
    expect(empty(fr)).toEqual([]);
  });
});
