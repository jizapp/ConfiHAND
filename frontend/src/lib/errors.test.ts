import {
  BaseError,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  encodeAbiParameters,
  UserRejectedRequestError,
} from "viem";
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

import { ERROR_KEYS, errorToKey, revertReasonToKey } from "./errors";

const abi = [{ type: "function", name: "createMatch", inputs: [], outputs: [], stateMutability: "payable" }] as const;

/** The error viem throws when a simulation reverts with Error(reason). */
function revertError(reason: string) {
  const data = `0x08c379a0${encodeAbiParameters([{ type: "string" }], [reason]).slice(2)}` as const;
  const cause = new ContractFunctionRevertedError({ abi, functionName: "createMatch", data });
  return new ContractFunctionExecutionError(cause, { abi, functionName: "createMatch" });
}

describe("revertReasonToKey", () => {
  it.each([
    ["factory not active", "factoryNotActive"],
    ["pay the creation fee", "wrongAmount"],
    ["no prize pool in this mode", "wrongAmount"],
    ["same player twice", "checkPlayers"],
    ["accept timeout out of range", "durationOutOfRange"],
    ["start must be after acceptance window", "startTooEarly"],
    ["winsNeeded too high", "winsOutOfRange"],
    ["stale", "alreadyRevealed"],
    ["need exactly one move", "noTimeout"],
    ["already over", "notAvailableYet"],
    ["treasury rejected", "nothingToSweep"],
    // strings the spec table does not list
    ["not open", "notOpen"],
    ["refund failed", "transferFailed"],
    ["fee transfer failed", "transferFailed"],
    ["not owner", "notOwner"],
    ["maxRounds must be at least 1", "invalidAdminValue"],
  ])("%s -> %s", (reason, key) => {
    expect(revertReasonToKey(reason)).toBe(key);
  });

  it("returns undefined for an unknown reason", () => {
    expect(revertReasonToKey("something else")).toBeUndefined();
  });
});

describe("errorToKey", () => {
  it("maps a simulated revert", () => {
    expect(errorToKey(revertError("too late"))).toBe("tooLate");
  });

  it("maps a Zama custom error", () => {
    const cause = new ContractFunctionRevertedError({ abi, functionName: "createMatch" });
    Object.defineProperty(cause, "data", { value: { errorName: "InvalidKMSSignatures", args: [] } });
    expect(errorToKey(new ContractFunctionExecutionError(cause, { abi, functionName: "createMatch" }))).toBe(
      "invalidProof",
    );
  });

  it("detects a wallet rejection anywhere in the cause chain", () => {
    const rejected = new UserRejectedRequestError(new Error("User denied"));
    expect(errorToKey(new BaseError("write failed", { cause: rejected }))).toBe("userRejected");
    expect(errorToKey({ code: 4001, message: "rejected" })).toBe("userRejected");
  });

  it("reads the reason from the message text when there is no structured data", () => {
    expect(errorToKey(new Error("execution reverted: already moved"))).toBe("alreadyMoved");
    expect(
      errorToKey(new Error('The contract function "fund" reverted with the following reason:\ncontribution too small')),
    ).toBe("contributionTooSmall");
  });

  it("never returns raw text: unknown errors map to 'unknown'", () => {
    expect(errorToKey(new Error("boom"))).toBe("unknown");
    expect(errorToKey(undefined)).toBe("unknown");
    expect(errorToKey(revertError("a reason we do not know"))).toBe("unknown");
  });
});

describe("error messages", () => {
  it("every error key has an English and a French message", () => {
    for (const key of ERROR_KEYS) {
      expect(en.Errors[key], key).toBeTruthy();
      expect(fr.Errors[key], key).toBeTruthy();
    }
  });
});
