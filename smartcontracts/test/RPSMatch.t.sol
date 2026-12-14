// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { Vm } from "forge-std/Vm.sol";
import { FhevmTest } from "forge-fhevm/src/FhevmTest.sol";
import { fhevmExecutorAdd } from "@fhevm/host-contracts/addresses/FHEVMHostAddresses.sol";
import { externalEuint8 } from "encrypted-types/EncryptedTypes.sol";
import { FHE, euint16, euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { FHEVMExecutor } from "@fhevm/host-contracts/contracts/FHEVMExecutor.sol";

import { IRPSFactory } from "../src/IRPSFactory.sol";
import { RPSFactory } from "../src/RPSFactory.sol";
import { RPSMatch } from "../src/RPSMatch.sol";
import { CcWETH } from "../src/CcWETH.sol";
import { Rejecter, FailingWrapper } from "./mocks/TestHelpers.sol";

// Builds the handle returned by the mocked fheRand (see _mockRand). One call does both steps, because forge clears
// transient storage between top-level calls: the transient grant from trivialEncrypt must be used in the same call.
contract MockRandSource {
    constructor() {
        FHE.setCoprocessor(ZamaConfig.getEthereumCoprocessorConfig());
    }

    function make(uint16 raw, address user) external returns (bytes32) {
        euint16 h = FHE.asEuint16(raw); // trivial encryption: transient grant to this contract
        FHE.allow(h, user); // persistent grant to the match
        return euint16.unwrap(h);
    }
}

// Local tests: forge-fhevm deploys the real FHEVM host contracts (chain id 31337) and tracks plaintexts.
contract RPSMatchTest is FhevmTest {
    uint8 constant ROCK = 0;
    uint8 constant PAPER = 1;
    uint8 constant SCISSORS = 2;

    uint8 constant WINS_NEEDED = 3;
    uint32 constant MOVE_TIMEOUT = 10 minutes;
    uint32 constant ACCEPT_TIMEOUT = 1 hours;

    RPSFactory factory;
    RPSMatch template;
    CcWETH ccweth;
    MockRandSource randSource;

    address owner = makeAddr("owner");
    address treasury = makeAddr("treasury");
    address creator = makeAddr("creator");
    address alice = makeAddr("alice"); // playerA
    address bob = makeAddr("bob"); // playerB

    function setUp() public override {
        super.setUp(); // deploys FHEVMExecutor, ACL, InputVerifier, KMSVerifier

        vm.startPrank(owner);
        factory = new RPSFactory(treasury);
        ccweth = new CcWETH();
        template = new RPSMatch(address(factory), address(ccweth)); // v2: confidential claim on
        factory.setTemplate(address(template));
        vm.stopPrank();

        vm.deal(creator, 10 ether);
        vm.deal(alice, 1 ether); // Solo: alice may create her own match (pays the creation fee)
        randSource = new MockRandSource(); // builds mocked randomness (_mockRand)
    }

    // ---------------------------------------------------------------- helpers

    function _createMatch(IRPSFactory.Mode mode, uint256 seed) internal returns (RPSMatch m) {
        uint64 start = uint64(block.timestamp) + ACCEPT_TIMEOUT;
        uint64 end = start + 1 days;
        uint256 fee = factory.creationFee(); // read before prank: a call in the arguments would use up the prank
        vm.prank(creator);
        address addr = factory.createMatch{ value: fee + seed }(
            mode, alice, bob, WINS_NEEDED, MOVE_TIMEOUT, ACCEPT_TIMEOUT, start, end
        );
        m = RPSMatch(payable(addr));
    }

    function _acceptAndStart(RPSMatch m) internal {
        vm.prank(alice);
        m.accept();
        vm.prank(bob);
        m.accept();
        vm.warp(m.matchStartTime());
    }

    function _move(RPSMatch m, address player, uint8 move) internal {
        (externalEuint8 enc, bytes memory proof) = encryptUint8(move, player, address(m));
        vm.prank(player);
        m.submitMove(enc, proof);
    }

    // decrypts both moves through the public decryption flow and calls resolveRound
    function _resolve(RPSMatch m, uint8 expectedA, uint8 expectedB) internal {
        bytes32[] memory handles = _roundHandles();
        (uint256[] memory clear,) = publicDecrypt(handles); // reverts if not publicly decryptable
        assertEq(clear[0], expectedA, "decrypted move A");
        assertEq(clear[1], expectedB, "decrypted move B");

        // resolveRound decodes (uint8, uint8): sign exactly that encoding
        bytes memory cleartexts = abi.encode(uint8(clear[0]), uint8(clear[1]));
        bytes memory proof = buildDecryptionProof(handles, cleartexts);
        m.resolveRound(m.round(), cleartexts, proof);
    }

    // handles come from the RoundReady event of the last submitMove
    bytes32 lastHandleA;
    bytes32 lastHandleB;

    function _roundHandles() internal view returns (bytes32[] memory handles) {
        handles = new bytes32[](2);
        handles[0] = lastHandleA;
        handles[1] = lastHandleB;
    }

    function _playRound(RPSMatch m, uint8 a, uint8 b) internal {
        _move(m, alice, a);
        _move(m, bob, b);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.AwaitingReveal), "awaiting reveal");
        (lastHandleA, lastHandleB) = _findRoundReady();
        _resolve(m, a, b);
    }

    // FhevmTest records logs from setUp and drains them in publicDecrypt/decrypt. Reading them here drains the
    // buffer too, so feed the FHE executor events to the plaintext DB ourselves while looking for RoundReady.
    function _findRoundReady() internal returns (bytes32 hA, bytes32 hB) {
        bytes32 sig = keccak256("RoundReady(uint16,bytes32,bytes32)");
        bool found;
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter == fhevmExecutorAdd) {
                _dispatchFheEvent(logs[i]);
            } else if (logs[i].topics.length > 0 && logs[i].topics[0] == sig) {
                (hA, hB) = abi.decode(logs[i].data, (bytes32, bytes32));
                found = true;
            }
        }
        require(found, "RoundReady not emitted");
    }

    // ---------------------------------------------------------------- tests

    function test_createMatch_threeWinsNeeded() public {
        uint256 treasuryBefore = treasury.balance;
        RPSMatch m = _createMatch(IRPSFactory.Mode.Enjoy, 0);

        assertEq(m.factory(), address(factory));
        assertEq(m.creator(), creator);
        assertEq(m.playerA(), alice);
        assertEq(m.playerB(), bob);
        assertEq(m.winsNeeded(), WINS_NEEDED);
        assertEq(m.moveTimeout(), MOVE_TIMEOUT);
        assertEq(m.maxRounds(), factory.maxRounds());
        assertEq(m.feeBps(), factory.frictionFeeBps());
        assertEq(m.treasury(), treasury);
        assertEq(uint8(m.mode()), uint8(IRPSFactory.Mode.Enjoy));
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Open));
        assertEq(m.acceptDeadline(), block.timestamp + ACCEPT_TIMEOUT);
        assertFalse(m.acceptedA());
        assertFalse(m.acceptedB());
        assertEq(m.round(), 0);
        assertEq(m.pool(), 0);
        assertEq(treasury.balance - treasuryBefore, factory.creationFee(), "creation fee paid");

        // clone is locked: nobody can initialize it again
        vm.expectRevert(bytes("init"));
        m.initialize(creator, IRPSFactory.Mode.Enjoy, alice, bob, 3, MOVE_TIMEOUT, ACCEPT_TIMEOUT, 0, 0, 0, treasury, 25);
    }

    function test_bothAccept_startsRoundOne() public {
        RPSMatch m = _createMatch(IRPSFactory.Mode.Enjoy, 0);
        _acceptAndStart(m);

        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active));
        assertEq(m.round(), 1);
        assertEq(m.roundStart(), m.matchStartTime());
    }

    function test_playerA_winsThreeStraight() public {
        RPSMatch m = _createMatch(IRPSFactory.Mode.Enjoy, 0);
        _acceptAndStart(m);

        _playRound(m, PAPER, ROCK); // A
        assertEq(m.winsA(), 1);
        assertEq(m.round(), 2);
        _playRound(m, ROCK, SCISSORS); // A
        assertEq(m.winsA(), 2);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active), "not over at 2 wins");
        _playRound(m, SCISSORS, PAPER); // A

        assertEq(m.winsA(), 3);
        assertEq(m.winsB(), 0);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Finished));
        assertEq(m.winner(), alice);
    }

    function test_fullMatch_withDraws_playerBWins() public {
        RPSMatch m = _createMatch(IRPSFactory.Mode.Enjoy, 0);
        _acceptAndStart(m);

        _playRound(m, ROCK, PAPER); //    B  0-1
        _playRound(m, ROCK, ROCK); //     draw
        _playRound(m, PAPER, ROCK); //    A  1-1
        _playRound(m, SCISSORS, ROCK); // B  1-2
        _playRound(m, PAPER, PAPER); //   draw
        _playRound(m, ROCK, SCISSORS); // A  2-2
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active));
        _playRound(m, PAPER, SCISSORS); // B 2-3

        assertEq(m.winsA(), 2);
        assertEq(m.winsB(), 3);
        assertEq(m.round(), 7);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Finished));
        assertEq(m.winner(), bob);
    }

    function test_friction_winnerClaimsPoolMinusFee() public {
        uint256 seed = 1 ether;
        RPSMatch m = _createMatch(IRPSFactory.Mode.Friction, seed);
        assertEq(m.pool(), seed);
        assertEq(m.contributions(creator), seed);

        _acceptAndStart(m);
        _playRound(m, PAPER, ROCK);
        _playRound(m, PAPER, ROCK);
        _playRound(m, PAPER, ROCK);
        assertEq(m.winner(), alice);

        uint256 treasuryBefore = treasury.balance;
        uint256 aliceBefore = alice.balance;
        uint256 fee = seed * m.feeBps() / 10_000;
        vm.prank(alice);
        m.claimRewards();

        assertEq(alice.balance - aliceBefore, seed - fee);
        assertEq(treasury.balance - treasuryBefore, fee);
        assertEq(m.pool(), 0);
    }

    function test_invalidMove_losesMatch() public {
        RPSMatch m = _createMatch(IRPSFactory.Mode.Enjoy, 0);
        _acceptAndStart(m);

        _playRound(m, 7, ROCK); // A sends an invalid move

        assertEq(uint8(m.state()), uint8(RPSMatch.State.Finished));
        assertEq(m.winner(), bob);
    }

    function test_twoPlayers_checksStillApply() public {
        uint64 start = uint64(block.timestamp) + ACCEPT_TIMEOUT;
        uint256 fee = factory.creationFee();

        vm.prank(creator);
        vm.expectRevert(bytes("same player twice"));
        factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, alice, alice, WINS_NEEDED, MOVE_TIMEOUT, ACCEPT_TIMEOUT, start, start + 1 days
        );

        // the moveTimeout range is only skipped in Solo
        vm.prank(creator);
        vm.expectRevert(bytes("timeout out of range"));
        factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, alice, bob, WINS_NEEDED, 1, ACCEPT_TIMEOUT, start, start + 1 days
        );
    }

    function test_acceptTimeout_minimumThirtySeconds() public {
        uint256 fee = factory.creationFee();
        uint64 start = uint64(block.timestamp) + 30 seconds; // earliest start allowed with the minimum window

        vm.prank(creator);
        vm.expectRevert(bytes("accept timeout out of range"));
        factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, alice, bob, WINS_NEEDED, MOVE_TIMEOUT, 29 seconds, start, start + 1 days
        );

        vm.prank(creator);
        vm.expectRevert(bytes("start must be after acceptance window"));
        factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, alice, bob, WINS_NEEDED, MOVE_TIMEOUT, 30 seconds, start - 1, start + 1 days
        );

        // Solo created by playerA, 30 s window: Active now, round 1 opens 30 s after creation
        vm.prank(alice);
        RPSMatch m = RPSMatch(payable(factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, alice, address(0), WINS_NEEDED, 0, 30 seconds, start, start + 1 days
        )));
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active));
        assertEq(m.roundStart(), block.timestamp + 30 seconds);
    }

    // ================================================================ Solo (playerB == address(0))

    // ---------------------------------------------------------------- Solo helpers

    // any moveTimeout is accepted in Solo: pass an out-of-range one to prove it is ignored
    uint32 constant SOLO_ODD_TIMEOUT = 1;

    function _createSolo(address by, IRPSFactory.Mode mode, uint256 seed) internal returns (RPSMatch m) {
        uint64 start = uint64(block.timestamp) + ACCEPT_TIMEOUT;
        uint256 fee = factory.creationFee();
        vm.prank(by);
        address addr = factory.createMatch{ value: fee + seed }(
            mode, alice, address(0), WINS_NEEDED, SOLO_ODD_TIMEOUT, ACCEPT_TIMEOUT, start, start + 1 days
        );
        m = RPSMatch(payable(addr));
    }

    // Solo created by a non-player: alice accepts, then round 1 opens
    function _soloAcceptAndStart(RPSMatch m) internal {
        vm.prank(alice);
        m.accept();
        vm.warp(m.matchStartTime());
    }

    // Mock of FHE.randEuint16(): the executor's fheRand returns a handle we built, whose plaintext is `raw`.
    // The match still runs FHE.rem(raw, 3) and the cast itself, so the blockchain's move is raw % 3.
    // The handle is a trivial encryption: the plaintext DB learns it from the TrivialEncrypt event, and the
    // match gets a persistent ACL grant on it (the real fheRand gives the caller a transient one).
    function _mockRand(RPSMatch m, uint16 raw) internal {
        bytes32 h = randSource.make(raw, address(m));
        vm.mockCall(fhevmExecutorAdd, abi.encodeWithSelector(FHEVMExecutor.fheRand.selector), abi.encode(h));
    }

    // one Solo round: mock the blockchain's draw, alice moves, both moves revealed and resolved
    function _playSoloRound(RPSMatch m, uint8 a, uint8 b) internal {
        _mockRand(m, b);
        _move(m, alice, a);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.AwaitingReveal), "awaiting reveal");
        (lastHandleA, lastHandleB) = _findRoundReady();
        _resolve(m, a, b);
    }

    // ---------------------------------------------------------------- Solo: creation

    function test_solo_zeroPlayerA_reverts() public {
        uint64 start = uint64(block.timestamp) + ACCEPT_TIMEOUT;
        uint256 fee = factory.creationFee();

        vm.prank(creator);
        vm.expectRevert(bytes("invalid player"));
        factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, address(0), bob, WINS_NEEDED, MOVE_TIMEOUT, ACCEPT_TIMEOUT, start, start + 1 days
        );

        // both zero: fails on the playerA check too
        vm.prank(creator);
        vm.expectRevert(bytes("invalid player"));
        factory.createMatch{ value: fee }(
            IRPSFactory.Mode.Enjoy, address(0), address(0), WINS_NEEDED, MOVE_TIMEOUT, ACCEPT_TIMEOUT, start,
            start + 1 days
        );
    }

    function test_solo_createdByPlayerA_activeAtOnce() public {
        uint256 treasuryBefore = treasury.balance;
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);

        assertTrue(m.isSolo());
        assertEq(m.creator(), alice);
        assertEq(m.playerA(), alice);
        assertEq(m.playerB(), address(0));
        assertEq(m.moveTimeout(), 0, "moveTimeout ignored, stored as 0");
        assertTrue(m.acceptedA());
        assertTrue(m.acceptedB());
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active), "Active at creation");
        assertEq(m.round(), 1);
        assertEq(m.roundStart(), m.matchStartTime());
        assertEq(m.roundDeadline(), 0);
        assertEq(treasury.balance - treasuryBefore, factory.creationFee(), "creation fee paid");

        // already active: nothing left to accept
        vm.prank(alice);
        vm.expectRevert(bytes("not open"));
        m.accept();
    }

    function test_solo_createdByOther_needsAccept() public {
        RPSMatch m = _createSolo(creator, IRPSFactory.Mode.Enjoy, 0);

        assertTrue(m.isSolo());
        assertEq(m.moveTimeout(), 0);
        assertFalse(m.acceptedA());
        assertTrue(m.acceptedB(), "the blockchain needs no acceptance");
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Open));

        vm.prank(bob);
        vm.expectRevert(bytes("not a player"));
        m.accept();

        vm.prank(alice);
        m.accept();
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active));
        assertEq(m.round(), 1);
    }

    function test_solo_enjoy_requiresExactFee() public {
        uint64 start = uint64(block.timestamp) + ACCEPT_TIMEOUT;
        uint256 fee = factory.creationFee();
        vm.prank(creator);
        vm.expectRevert(bytes("no prize pool in this mode"));
        factory.createMatch{ value: fee + 1 ether }(
            IRPSFactory.Mode.Enjoy, alice, address(0), WINS_NEEDED, 0, ACCEPT_TIMEOUT, start, start + 1 days
        );
    }

    // ---------------------------------------------------------------- Solo: moves

    // real (unmocked) randomness: the draw is 0..2, readable by the contract only, then made public with move A
    function test_solo_move_drawsRandomMove() public {
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);
        vm.warp(m.matchStartTime());

        (externalEuint8 enc, bytes memory proof) = encryptUint8(ROCK, alice, address(m));
        vm.expectEmit(true, true, false, false, address(m));
        emit RPSMatch.MoveSubmitted(1, alice);
        vm.expectEmit(true, true, false, false, address(m));
        emit RPSMatch.MoveSubmitted(1, address(0)); // the blockchain moved, same tx
        vm.prank(alice);
        m.submitMove(enc, proof);

        assertTrue(m.movedA());
        assertTrue(m.movedB());
        assertEq(uint8(m.state()), uint8(RPSMatch.State.AwaitingReveal));
        assertEq(m.roundDeadline(), 0, "no round deadline in Solo");

        (bytes32 hA, bytes32 hB) = _findRoundReady();
        assertTrue(_acl.isAllowed(hB, address(m)), "contract can use its move");
        assertFalse(_acl.isAllowed(hB, alice), "player never gets the blockchain's move");
        assertTrue(_acl.isAllowedForDecryption(hA));
        assertTrue(_acl.isAllowedForDecryption(hB));

        lastHandleA = hA;
        lastHandleB = hB;
        (uint256[] memory clear,) = publicDecrypt(_roundHandles());
        assertEq(clear[0], ROCK);
        assertLt(clear[1], 3, "blockchain move is 0..2");

        _resolve(m, ROCK, uint8(clear[1]));
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Active));
    }

    function test_solo_mockedRand_isReducedModThree() public {
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);
        vm.warp(m.matchStartTime());

        _mockRand(m, 65534); // 65534 % 3 == 2: SCISSORS
        _move(m, alice, ROCK);
        (lastHandleA, lastHandleB) = _findRoundReady();
        _resolve(m, ROCK, SCISSORS);

        assertEq(m.winsA(), 1);
        assertEq(m.round(), 2);
    }

    function test_solo_onlyPlayerACanMove() public {
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);
        vm.warp(m.matchStartTime());

        (externalEuint8 enc, bytes memory proof) = encryptUint8(ROCK, bob, address(m));
        vm.prank(bob);
        vm.expectRevert(bytes("not a player"));
        m.submitMove(enc, proof);
    }

    function test_solo_noMoveTimeout() public {
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);
        vm.warp(m.matchStartTime());

        vm.expectRevert(bytes("no timeout in Solo"));
        m.claimTimeout();

        // much later than any move timeout, still before matchEndTime: the move is accepted
        vm.warp(m.matchEndTime() - 1);
        _playSoloRound(m, PAPER, ROCK);
        assertEq(m.winsA(), 1);
        assertEq(m.roundDeadline(), 0);

        vm.expectRevert(bytes("no timeout in Solo"));
        m.claimTimeout();
    }

    // ---------------------------------------------------------------- Solo: results and money

    function test_solo_friction_playerWins_claimRewards() public {
        uint256 seed = 1 ether;
        RPSMatch m = _createSolo(creator, IRPSFactory.Mode.Friction, seed);
        assertEq(m.pool(), seed);
        _soloAcceptAndStart(m);

        _playSoloRound(m, PAPER, ROCK); //    A 1-0
        _playSoloRound(m, ROCK, ROCK); //     draw, replayed
        _playSoloRound(m, ROCK, PAPER); //    B 1-1
        _playSoloRound(m, SCISSORS, PAPER); // A 2-1
        _playSoloRound(m, ROCK, SCISSORS); // A 3-1

        assertEq(m.winsA(), 3);
        assertEq(m.winsB(), 1);
        assertEq(m.round(), 5);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Finished));
        assertEq(m.winner(), alice);

        // a real winner: no refunds
        vm.prank(creator);
        vm.expectRevert(bytes("not cancelled"));
        m.claimRefund();

        uint256 treasuryBefore = treasury.balance;
        uint256 aliceBefore = alice.balance;
        uint256 fee = seed * m.feeBps() / 10_000;
        vm.prank(alice);
        m.claimRewards();

        assertEq(alice.balance - aliceBefore, seed - fee);
        assertEq(treasury.balance - treasuryBefore, fee);
        assertEq(m.pool(), 0);
    }

    function test_solo_blockchainWins_sponsorsRefunded() public {
        uint256 seed = 1 ether;
        address sponsor = makeAddr("sponsor");
        vm.deal(sponsor, 1 ether);

        RPSMatch m = _createSolo(creator, IRPSFactory.Mode.Friction, seed);
        vm.prank(sponsor);
        m.fund{ value: 0.5 ether }();
        _soloAcceptAndStart(m);

        _playSoloRound(m, ROCK, PAPER);
        _playSoloRound(m, PAPER, SCISSORS);
        _playSoloRound(m, SCISSORS, ROCK);

        assertEq(m.winsB(), 3);
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Finished));
        assertEq(m.winner(), address(0), "the blockchain won");

        // nobody can claim the pool: not alice, not address(0)
        vm.prank(alice);
        vm.expectRevert(bytes("not winner"));
        m.claimRewards();
        vm.prank(address(0));
        vm.expectRevert(bytes("not winner"));
        m.claimRewards();

        // every sponsor gets their full contribution back, no fee
        uint256 treasuryBefore = treasury.balance;
        uint256 creatorBefore = creator.balance;
        uint256 sponsorBefore = sponsor.balance;
        vm.prank(creator);
        m.claimRefund();
        vm.prank(sponsor);
        m.claimRefund();

        assertEq(creator.balance - creatorBefore, seed);
        assertEq(sponsor.balance - sponsorBefore, 0.5 ether);
        assertEq(treasury.balance, treasuryBefore, "no fee when the blockchain wins");
        assertEq(address(m).balance, 0);

        vm.prank(creator);
        vm.expectRevert(bytes("nothing to refund"));
        m.claimRefund();
    }

    function test_solo_invalidMove_blockchainWins() public {
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);
        vm.warp(m.matchStartTime());

        _playSoloRound(m, 7, ROCK); // alice sends an invalid move

        assertEq(uint8(m.state()), uint8(RPSMatch.State.Finished));
        assertEq(m.winner(), address(0));
    }

    // ---------------------------------------------------------------- Solo: expiry

    function test_solo_expired_cancelAndRefund() public {
        uint256 seed = 1 ether;
        RPSMatch m = _createSolo(creator, IRPSFactory.Mode.Friction, seed);
        _soloAcceptAndStart(m);

        vm.warp(m.matchEndTime() + 1);
        (externalEuint8 enc, bytes memory proof) = encryptUint8(ROCK, alice, address(m));
        vm.prank(alice);
        vm.expectRevert(bytes("match expired"));
        m.submitMove(enc, proof);

        m.cancelExpired();
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Cancelled));

        uint256 creatorBefore = creator.balance;
        vm.prank(creator);
        m.claimRefund();
        assertEq(creator.balance - creatorBefore, seed);
    }

    // both moves in, reveal never resolved before matchEndTime: only cancelExpired is left
    function test_solo_stuckReveal_expires() public {
        RPSMatch m = _createSolo(alice, IRPSFactory.Mode.Enjoy, 0);
        vm.warp(m.matchStartTime());

        _mockRand(m, PAPER);
        _move(m, alice, ROCK);
        (lastHandleA, lastHandleB) = _findRoundReady();

        vm.warp(m.matchEndTime() + 1);
        bytes memory cleartexts = abi.encode(ROCK, PAPER);
        bytes memory proof = buildDecryptionProof(_roundHandles(), cleartexts);
        vm.expectRevert(bytes("match expired"));
        m.resolveRound(1, cleartexts, proof);

        m.cancelExpired();
        assertEq(uint8(m.state()), uint8(RPSMatch.State.Cancelled));
    }

    // ================================================================ Confidential claim (RPSMatch v2 + ccWETH)

    // ---------------------------------------------------------------- claim helpers

    // Friction match with `seed` in the pool, won 3-0 by alice
    function _wonFriction(uint256 seed) internal returns (RPSMatch m) {
        m = _createMatch(IRPSFactory.Mode.Friction, seed);
        _acceptAndStart(m);
        _playRound(m, PAPER, ROCK);
        _playRound(m, PAPER, ROCK);
        _playRound(m, PAPER, ROCK);
        assertEq(m.winner(), alice);
    }

    // new template with another prize wrapper: only matches created after this use it
    function _useTemplate(address wrapper) internal returns (RPSMatch t) {
        t = new RPSMatch(address(factory), wrapper);
        vm.prank(owner);
        factory.setTemplate(address(t));
    }

    function _ccBalance(address user) internal returns (uint64) {
        return decrypt(ccweth.confidentialBalanceOf(user));
    }

    // ---------------------------------------------------------------- claim tests

    // 1. winner share wrapped to the winner, fee in ETH to the treasury, events, no second claim
    function test_claimConfidential_wrapsWinnerShare() public {
        uint256 seed = 1 ether;
        RPSMatch m = _wonFriction(seed);
        uint256 fee = seed * m.feeBps() / 10_000;
        uint256 net = seed - fee;
        uint256 treasuryBefore = treasury.balance;
        uint256 aliceBefore = alice.balance;

        vm.prank(bob);
        vm.expectRevert(bytes("not winner"));
        m.claimRewardsConfidential();

        vm.expectEmit(true, false, false, true, address(ccweth));
        emit CcWETH.Wrapped(alice, net);
        vm.expectEmit(true, false, false, true, address(m));
        emit RPSMatch.RewardsClaimed(alice, net, fee, true);
        vm.prank(alice);
        m.claimRewardsConfidential();

        assertEq(alice.balance, aliceBefore, "no ETH to the winner: no dust");
        assertEq(treasury.balance - treasuryBefore, fee, "fee in ETH");
        assertEq(address(ccweth).balance, net, "winner share held by the wrapper");
        assertEq(address(m).balance, 0);
        assertEq(m.pool(), 0);
        assertEq(_ccBalance(alice), uint64(net / 1e12), "ccWETH minted to the winner");

        vm.prank(alice);
        vm.expectRevert(bytes("no rewards"));
        m.claimRewardsConfidential();
        vm.prank(alice);
        vm.expectRevert(bytes("no rewards"));
        m.claimRewards();
    }

    // 2. plain claim unchanged, now emits RewardsClaimed(..., false); no confidential claim afterwards
    function test_claimRewards_unchanged_emitsEvent() public {
        uint256 seed = 1 ether;
        RPSMatch m = _wonFriction(seed);
        uint256 fee = seed * m.feeBps() / 10_000;
        uint256 aliceBefore = alice.balance;

        vm.expectEmit(true, false, false, true, address(m));
        emit RPSMatch.RewardsClaimed(alice, seed - fee, fee, false);
        vm.prank(alice);
        m.claimRewards();
        assertEq(alice.balance - aliceBefore, seed - fee);
        assertEq(address(ccweth).balance, 0, "nothing wrapped");

        vm.prank(alice);
        vm.expectRevert(bytes("no rewards"));
        m.claimRewardsConfidential();
    }

    // 3. dust below WRAP_RATE goes to the winner in ETH, only the multiple is wrapped
    function test_claimConfidential_dustPaidInEth() public {
        uint256 seed = 1 ether + 123;
        RPSMatch m = _wonFriction(seed);
        uint256 fee = seed * m.feeBps() / 10_000;
        uint256 net = seed - fee;
        uint256 dust = net % m.WRAP_RATE();
        assertGt(dust, 0, "test needs dust");
        uint256 aliceBefore = alice.balance;

        vm.expectEmit(true, false, false, true, address(ccweth));
        emit CcWETH.Wrapped(alice, net - dust);
        vm.expectEmit(true, false, false, true, address(m));
        emit RPSMatch.RewardsClaimed(alice, net, fee, true);
        vm.prank(alice);
        m.claimRewardsConfidential();

        assertEq(alice.balance - aliceBefore, dust, "dust in ETH");
        assertEq(address(ccweth).balance, net - dust);
        assertEq(_ccBalance(alice), uint64((net - dust) / 1e12));
        assertEq(m.rewardOwed(), 0);
        assertEq(address(m).balance, 0);
    }

    // 4. treasury rejects the fee: confidential claim still works, fee kept in feeOwed for sweepFee
    function test_claimConfidential_treasuryRejects_feeOwed() public {
        Rejecter rej = new Rejecter();
        rej.setAccepting(true); // accepts the creation fee
        vm.prank(owner);
        factory.setTreasury(address(rej));

        uint256 seed = 1 ether;
        RPSMatch m = _wonFriction(seed);
        uint256 fee = seed * m.feeBps() / 10_000;
        rej.setAccepting(false);

        vm.prank(alice);
        m.claimRewardsConfidential();

        assertEq(m.feeOwed(), fee);
        assertEq(address(m).balance, fee, "only the fee stays in the match");
        assertEq(_ccBalance(alice), uint64((seed - fee) / 1e12));

        rej.setAccepting(true);
        m.sweepFee();
        assertEq(m.feeOwed(), 0);
        assertEq(address(m).balance, 0);
    }

    // 5. wrapper fails: the whole claim reverts, pool intact, plain claim still works
    function test_claimConfidential_wrapperFails_revertsAll() public {
        _useTemplate(address(new FailingWrapper()));
        uint256 seed = 1 ether;
        RPSMatch m = _wonFriction(seed);
        uint256 fee = seed * m.feeBps() / 10_000;
        uint256 treasuryBefore = treasury.balance;

        vm.prank(alice);
        vm.expectRevert(bytes("wrapper down"));
        m.claimRewardsConfidential();

        assertEq(m.pool(), seed, "pool intact");
        assertEq(m.feeOwed(), 0);
        assertEq(treasury.balance, treasuryBefore, "fee not paid");

        uint256 aliceBefore = alice.balance;
        vm.prank(alice);
        m.claimRewards();
        assertEq(alice.balance - aliceBefore, seed - fee);
        assertEq(treasury.balance - treasuryBefore, fee);
    }

    // 6. template deployed with wrapper 0: confidential claim off, plain claim works
    function test_claimConfidential_off_whenNoWrapper() public {
        _useTemplate(address(0));
        uint256 seed = 1 ether;
        RPSMatch m = _wonFriction(seed);
        assertEq(address(m.prizeWrapper()), address(0));

        vm.prank(alice);
        vm.expectRevert(bytes("confidential claim off"));
        m.claimRewardsConfidential();

        vm.prank(alice);
        m.claimRewards();
        assertEq(m.pool(), 0);
    }

    // 7. clones read prizeWrapper from their template's code: frozen per template
    function test_prizeWrapper_frozenPerTemplate() public {
        assertEq(template.WRAP_RATE(), ccweth.rate(), "WRAP_RATE == wrapper rate");
        RPSMatch oldMatch = _createMatch(IRPSFactory.Mode.Friction, 1 ether);
        assertEq(address(oldMatch.prizeWrapper()), address(ccweth));

        CcWETH other = new CcWETH();
        _useTemplate(address(other));
        RPSMatch newMatch = _createMatch(IRPSFactory.Mode.Friction, 1 ether);

        assertEq(address(newMatch.prizeWrapper()), address(other));
        assertEq(address(oldMatch.prizeWrapper()), address(ccweth), "existing match unchanged");
    }

    // 8. Enjoy winner: nothing to claim either way
    function test_claimConfidential_enjoy_noRewards() public {
        RPSMatch m = _createMatch(IRPSFactory.Mode.Enjoy, 0);
        _acceptAndStart(m);
        _playRound(m, PAPER, ROCK);
        _playRound(m, PAPER, ROCK);
        _playRound(m, PAPER, ROCK);

        vm.prank(alice);
        vm.expectRevert(bytes("no rewards"));
        m.claimRewardsConfidential();
    }

    // end to end: Friction match won, confidential claim, the winner user-decrypts the balance and unwraps all
    function test_e2e_confidentialClaim_decryptAndUnwrapAll() public {
        (, uint256 aliceKey) = makeAddrAndKey("alice");
        uint256 seed = 0.01 ether;
        RPSMatch m = _wonFriction(seed);
        uint256 net = seed - seed * m.feeBps() / 10_000; // 0.0095 ETH

        vm.prank(alice);
        m.claimRewardsConfidential();

        // the winner reveals the balance with a signed user-decryption request
        euint64 bal = ccweth.confidentialBalanceOf(alice);
        uint256 clearBal = userDecrypt(euint64.unwrap(bal), alice, address(ccweth), signUserDecrypt(aliceKey, address(ccweth)));
        assertEq(clearBal, 9500, "0.0095 ccWETH");
        assertEq(clearBal * 1e12, net);

        // withdraw all: unwrap the balance handle, then anyone finalizes with the public decryption proof
        vm.prank(alice);
        bytes32 requestId = ccweth.unwrap(alice, alice, bal);
        assertEq(ccweth.unwrapRequester(requestId), alice);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = requestId;
        (uint256[] memory clear,) = publicDecrypt(handles);
        assertEq(clear[0], 9500);
        uint256 aliceBefore = alice.balance;
        ccweth.finalizeUnwrap(requestId, uint64(clear[0]), buildDecryptionProof(requestId, abi.encode(uint64(clear[0]))));

        assertEq(alice.balance - aliceBefore, net, "ETH back");
        assertEq(address(ccweth).balance, 0);
        assertEq(_ccBalance(alice), 0);
    }
}
