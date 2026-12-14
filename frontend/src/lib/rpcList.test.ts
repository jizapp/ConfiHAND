import { describe, expect, it } from "vitest";

import { parseRpcList, rpcLabel } from "./rpcList";

describe("parseRpcList", () => {
  it("unset or empty: an error naming the variable", () => {
    expect(() => parseRpcList("X", undefined)).toThrow(/Missing X/);
    expect(() => parseRpcList("X", "  ")).toThrow(/Missing X/);
  });
  it('"off": none', () => {
    expect(parseRpcList("X", "OFF")).toEqual([]);
  });
  it("custom list, in order, spaces and empty items ignored", () => {
    expect(parseRpcList("X", " https://a.example/rpc , ,https://b.example ")).toEqual([
      "https://a.example/rpc",
      "https://b.example",
    ]);
  });
  it("rejects non-https and invalid URLs", () => {
    expect(() => parseRpcList("X", "http://a.example")).toThrow(/must use https/);
    expect(() => parseRpcList("X", "wss://a.example")).toThrow(/must use https/);
    expect(() => parseRpcList("X", "not a url")).toThrow(/not a URL/);
  });
  it("labels by host", () => {
    expect(rpcLabel("https://ethereum-sepolia-rpc.publicnode.com")).toBe("ethereum-sepolia-rpc.publicnode.com");
  });
});
