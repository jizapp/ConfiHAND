import { describe, expect, it } from "vitest";

import { DEFAULT_SEPOLIA_FALLBACKS, parseRpcList, rpcLabel } from "./rpcList";

describe("parseRpcList", () => {
  it("unset or empty: the defaults", () => {
    expect(parseRpcList("X", undefined, DEFAULT_SEPOLIA_FALLBACKS)).toEqual([...DEFAULT_SEPOLIA_FALLBACKS]);
    expect(parseRpcList("X", "  ", DEFAULT_SEPOLIA_FALLBACKS)).toEqual([...DEFAULT_SEPOLIA_FALLBACKS]);
  });
  it('"off": none', () => {
    expect(parseRpcList("X", "OFF", DEFAULT_SEPOLIA_FALLBACKS)).toEqual([]);
  });
  it("custom list, in order, spaces and empty items ignored", () => {
    expect(parseRpcList("X", " https://a.example/rpc , ,https://b.example ", [])).toEqual([
      "https://a.example/rpc",
      "https://b.example",
    ]);
  });
  it("rejects non-https and invalid URLs", () => {
    expect(() => parseRpcList("X", "http://a.example", [])).toThrow(/must use https/);
    expect(() => parseRpcList("X", "wss://a.example", [])).toThrow(/must use https/);
    expect(() => parseRpcList("X", "not a url", [])).toThrow(/not a URL/);
  });
  it("labels by host", () => {
    expect(rpcLabel("https://ethereum-sepolia-rpc.publicnode.com")).toBe("ethereum-sepolia-rpc.publicnode.com");
  });
});
