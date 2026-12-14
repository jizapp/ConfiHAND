import {
  BaseError,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  encodeAbiParameters,
  encodeErrorResult,
  UserRejectedRequestError,
} from "viem";
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

import { ccWethAbi } from "@/abi/ccWETH";
import { rpsMatchAbi } from "@/abi/rpsMatch";

import { ccWethErrorName, ERROR_KEYS, errorToKey, revertReasonToKey } from "./errors";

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
    // confidential claim (RPSMatch v2)
    ["confidential claim off", "confidentialClaimOff"],
    ["not winner", "noRewards"],
    ["no rewards", "noRewards"],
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

/** claimRewardsConfidential reverting with a CcWETH custom error: RPSMatch's ABI cannot decode it. */
function nestedWrapperError(errorName: "NotMultipleOfRate" | "ZeroAmount" | "TotalSupplyOverflow") {
  const data =
    errorName === "NotMultipleOfRate"
      ? encodeErrorResult({ abi: ccWethAbi, errorName, args: [5n] })
      : encodeErrorResult({ abi: ccWethAbi, errorName });
  const cause = new ContractFunctionRevertedError({
    abi: rpsMatchAbi,
    functionName: "claimRewardsConfidential",
    data,
  });
  return new ContractFunctionExecutionError(cause, { abi: rpsMatchAbi, functionName: "claimRewardsConfidential" });
}

/** A direct CcWETH call reverting with one of its custom errors. */
function ccWethError(
  errorName: "InvalidUnwrapRequest" | "EthTransferFailed" | "ERC7984ZeroBalance",
  functionName: "finalizeUnwrap" | "wrap",
) {
  const data =
    errorName === "InvalidUnwrapRequest"
      ? encodeErrorResult({ abi: ccWethAbi, errorName, args: [`0x${"11".repeat(32)}`] })
      : errorName === "EthTransferFailed"
        ? encodeErrorResult({ abi: ccWethAbi, errorName, args: ["0x1111111111111111111111111111111111111111", 1n] })
        : encodeErrorResult({ abi: ccWethAbi, errorName, args: ["0x1111111111111111111111111111111111111111"] });
  const cause = new ContractFunctionRevertedError({ abi: ccWethAbi, functionName, data });
  const args =
    functionName === "wrap" ? ["0x1111111111111111111111111111111111111111"] : [`0x${"11".repeat(32)}`, 1n, "0x"];
  return new ContractFunctionExecutionError(cause, { abi: ccWethAbi, functionName, args });
}

describe("confidential prize errors", () => {
  it("maps the confidential-claim revert string", () => {
    expect(errorToKey(revertError("confidential claim off"))).toBe("confidentialClaimOff");
  });

  it.each(["NotMultipleOfRate", "ZeroAmount", "TotalSupplyOverflow"] as const)(
    "decodes a wrapper %s inside the claim with the CcWETH ABI -> wrapperUnavailable",
    (name) => {
      expect(errorToKey(nestedWrapperError(name))).toBe("wrapperUnavailable");
    },
  );

  it.each([
    ["InvalidUnwrapRequest", "finalizeUnwrap", "withdrawalAlreadyDone"],
    ["EthTransferFailed", "finalizeUnwrap", "transferFailed"],
    ["ERC7984ZeroBalance", "wrap", "nothingToWithdraw"],
  ] as const)("maps CcWETH %s -> %s", (errorName, fn, key) => {
    expect(errorToKey(ccWethError(errorName, fn))).toBe(key);
  });

  it("ccWethErrorName ignores data that is not a CcWETH error", () => {
    expect(ccWethErrorName(undefined)).toBeUndefined();
    expect(ccWethErrorName("0x")).toBeUndefined();
    expect(ccWethErrorName("0xdeadbeef")).toBeUndefined();
  });

  it("maps a Zama SDK signature rejection", () => {
    const e = Object.assign(new Error("rejected"), { name: "SigningRejectedError" });
    expect(errorToKey(e)).toBe("userRejected");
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
