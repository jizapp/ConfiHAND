import { parseEther, zeroAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";

import { Mode } from "@/config/enums";

import { deriveArgs, maxWinsNeeded, validateCreateForm, type CreateForm, type FactoryParams } from "./createMatch";
import { HOUR, MINUTE } from "./time";

const ME = "0x1111111111111111111111111111111111111111" as Address;
const FRIEND = "0x2222222222222222222222222222222222222222" as Address;
const OTHER = "0x3333333333333333333333333333333333333333" as Address;
const NOW = 1_800_000_000;

const factory: FactoryParams = {
  isActive: true,
  creationFee: parseEther("0.001"),
  frictionFeeBps: 500,
  maxRounds: 25,
  minTimeout: 5 * MINUTE,
  maxTimeout: 24 * HOUR,
  minAcceptTimeout: 30,
  maxAcceptTimeout: 7 * 24 * HOUR,
  minContribution: parseEther("0.001"),
};

const base: CreateForm = {
  opponent: "friend",
  organize: false,
  me: ME,
  playerA: undefined,
  playerB: FRIEND,
  mode: Mode.Enjoy,
  seedWei: 0n,
  winsNeeded: 3,
  moveTimeout: 15 * MINUTE,
  acceptTimeout: 15 * MINUTE,
  startOverride: null,
  endOverride: null,
};

const validate = (patch: Partial<CreateForm>, f: Partial<FactoryParams> = {}) =>
  validateCreateForm({ ...base, ...patch }, { ...factory, ...f }, NOW);

describe("maxWinsNeeded", () => {
  it("is floor((maxRounds + 1) / 2), capped at 255 (uint8)", () => {
    expect(maxWinsNeeded(25)).toBe(13);
    expect(maxWinsNeeded(24)).toBe(12);
    expect(maxWinsNeeded(1)).toBe(1);
    expect(maxWinsNeeded(60_000)).toBe(255);
  });
});

describe("deriveArgs", () => {
  it("2-player: me as playerA, default start and end", () => {
    const a = deriveArgs(base, factory, NOW);
    expect(a.playerA).toBe(ME);
    expect(a.playerB).toBe(FRIEND);
    expect(a.start).toBe(NOW + 15 * MINUTE + 60);
    expect(a.end).toBe(a.start + 24 * HOUR);
    expect(a.value).toBe(factory.creationFee);
  });

  it("Solo played by me: playerB = 0, moveTimeout 0, acceptTimeout = MIN_ACCEPT_TIMEOUT, end = start + 2 h", () => {
    const a = deriveArgs({ ...base, opponent: "blockchain", acceptTimeout: HOUR }, factory, NOW);
    expect(a.playerB).toBe(zeroAddress);
    expect(a.moveTimeout).toBe(0);
    expect(a.acceptTimeout).toBe(30);
    expect(a.soloSelf).toBe(true);
    expect(a.start).toBe(NOW + 30 + 60);
    expect(a.end).toBe(a.start + 2 * HOUR);
  });

  it("Solo organized for someone else keeps the chosen acceptance window", () => {
    const a = deriveArgs({ ...base, opponent: "blockchain", organize: true, playerA: OTHER }, factory, NOW);
    expect(a.playerA).toBe(OTHER);
    expect(a.acceptTimeout).toBe(15 * MINUTE);
    expect(a.soloSelf).toBe(false);
  });

  it("Friction: value = creationFee + seed; Enjoy ignores the seed", () => {
    const seed = parseEther("0.05");
    expect(deriveArgs({ ...base, mode: Mode.Friction, seedWei: seed }, factory, NOW).value).toBe(
      factory.creationFee + seed,
    );
    expect(deriveArgs({ ...base, mode: Mode.Enjoy, seedWei: seed }, factory, NOW).value).toBe(factory.creationFee);
  });

  it("end follows a custom start when not set by hand", () => {
    const start = NOW + 10 * HOUR;
    expect(deriveArgs({ ...base, startOverride: start }, factory, NOW).end).toBe(start + 24 * HOUR);
  });
});

describe("validateCreateForm", () => {
  it("accepts the defaults (2-player and Solo)", () => {
    expect(validate({})).toEqual({});
    expect(validate({ opponent: "blockchain", playerB: undefined })).toEqual({});
  });

  it("factory paused", () => {
    expect(validate({}, { isActive: false }).factory).toBe("paused");
  });

  it("players", () => {
    expect(validate({ me: undefined }).playerA).toBe("notConnected");
    expect(validate({ playerB: undefined }).playerB).toBe("playerMissing");
    expect(validate({ playerB: zeroAddress }).playerB).toBe("playerInvalid");
    expect(validate({ playerB: ME }).playerB).toBe("samePlayer");
    expect(validate({ organize: true, playerA: undefined }).playerA).toBe("playerMissing");
    expect(validate({ organize: true, playerA: FRIEND, playerB: FRIEND }).playerB).toBe("samePlayer");
    expect(validate({ organize: true, playerA: OTHER, playerB: FRIEND })).toEqual({});
  });

  it("Friction seed: 0 or >= MIN_CONTRIBUTION", () => {
    expect(validate({ mode: Mode.Friction, seedWei: 0n })).toEqual({});
    expect(validate({ mode: Mode.Friction, seedWei: parseEther("0.001") })).toEqual({});
    expect(validate({ mode: Mode.Friction, seedWei: parseEther("0.0005") }).seed).toBe("seedTooSmall");
    expect(validate({ mode: Mode.Friction, seedWei: null }).seed).toBe("seedInvalid");
    expect(validate({ mode: Mode.Enjoy, seedWei: null })).toEqual({}); // seed hidden in Enjoy
  });

  it("wins needed within 1..floor((maxRounds+1)/2)", () => {
    expect(validate({ winsNeeded: 0 }).winsNeeded).toBe("winsOutOfRange");
    expect(validate({ winsNeeded: 13 })).toEqual({});
    expect(validate({ winsNeeded: 14 }).winsNeeded).toBe("winsOutOfRange");
    expect(validate({ winsNeeded: 2.5 }).winsNeeded).toBe("winsOutOfRange");
  });

  it("durations within the factory limits (move timeout ignored in Solo)", () => {
    expect(validate({ moveTimeout: 4 * MINUTE }).moveTimeout).toBe("durationOutOfRange");
    expect(validate({ moveTimeout: 25 * HOUR }).moveTimeout).toBe("durationOutOfRange");
    expect(validate({ opponent: "blockchain", moveTimeout: 1 })).toEqual({});
    expect(validate({ acceptTimeout: 8 * 24 * HOUR }).acceptTimeout).toBe("durationOutOfRange");
  });

  it("start after the acceptance window, end after start", () => {
    expect(validate({ startOverride: NOW + 10 * MINUTE }).start).toBe("startTooEarly");
    expect(validate({ startOverride: NOW + 15 * MINUTE + 30 })).toEqual({});
    const start = NOW + HOUR;
    expect(validate({ startOverride: start, endOverride: start }).end).toBe("endBeforeStart");
  });
});
