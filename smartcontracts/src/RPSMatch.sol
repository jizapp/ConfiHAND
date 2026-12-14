// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import { FHE, euint8, euint16, externalEuint8 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

import { IRPSFactory } from "./IRPSFactory.sol";   // Mode enum + treasury() (sweepFee sends to the CURRENT treasury)
import { IPrizeWrapper } from "./IPrizeWrapper.sol"; // confidential prize: wrap(winner) payable

// Does NOT inherit ZamaEthereumConfig: its constructor never runs in a clone.
contract RPSMatch {
    enum State { Open, Active, AwaitingReveal, Finished, Cancelled }

    event Accepted(address indexed player);
    event Funded(address indexed sponsor, uint256 amount);
    event MoveSubmitted(uint16 indexed round, address indexed player);   // no move data
    event RoundReady(uint16 indexed round, bytes32 handleA, bytes32 handleB); // handles to decrypt
    event MovesRevealed(uint16 indexed round, uint8 a, uint8 b);
    event RoundResolved(uint16 indexed round, uint8 result, uint8 winsA, uint8 winsB);
    event MatchFinished(address indexed winner);
    event MatchCancelled();
    event RewardsClaimed(address indexed winner, uint256 amount, uint256 fee, bool confidential); // amount = winner share after fee

    address public immutable factory;   // immutables live in code: shared by all clones
    IPrizeWrapper public immutable prizeWrapper;   // frozen per template; address(0) = confidential claim off
    uint256 public constant WRAP_RATE = 1e12;      // wei per wrapped unit: must equal prizeWrapper's rate()
    bool    private initialized;

    address public creator;             // organizer; plays only if named as playerA or playerB
    address public playerA;             // always a human
    address public playerB;             // address(0) = Solo: the blockchain plays B
    bool    public acceptedA;
    bool    public acceptedB;
    IRPSFactory.Mode public mode;                // 0 = Enjoy, 1 = Friction (money only; Solo = playerB == 0)
    uint8   public winsNeeded;
    uint8   public winsA;
    uint8   public winsB;
    uint16  public round;
    uint32  public moveTimeout;         // 0 in Solo (no roundDeadline)
    uint64  public matchStartTime;           // round 1 opens at this time
    uint64  public matchEndTime;             // not finished by then: anyone can cancel
    uint64  public roundStart;          // when the current round opened
    uint64  public roundDeadline;            // 0 until the round's first move, then firstMove + moveTimeout
    uint64  public acceptDeadline;      // both players must accept before this
    bool    public movedA;
    bool    public movedB;
    State   public state;
    euint8  private moveA;              // encrypted until both are in
    euint8  private moveB;
    uint256 public pool;                // Friction mode prize, in wei
    mapping(address => uint256) public contributions;
    uint8   public sponsorCount;        // distinct sponsors so far
    uint16  public feeBps;              // Friction fee, frozen at creation
    address public treasury;
    address public winner;
    uint256 public rewardOwed;          // winner share that failed to send; stays in the match for now (no withdraw function yet)
    uint256 public feeOwed;             // fee the treasury rejected at claimRewards, waiting for sweepFee()
    uint8   public constant MAX_SPONSORS = 50;            // fixed limit per match
    uint256 public constant MIN_CONTRIBUTION = 0.001 ether; // stops 1-wei spam taking the 50 slots
    uint16  public maxRounds;           // from the factory, frozen at creation: reached with no winner = match cancelled

    constructor(address factory_, address prizeWrapper_) {
        factory = factory_;
        prizeWrapper = IPrizeWrapper(prizeWrapper_);
        initialized = true;             // lock the template itself
    }

    function initialize(address creator_, IRPSFactory.Mode mode_, address playerA_, address playerB_,
                        uint8 winsNeeded_, uint32 moveTimeout_, uint32 acceptTimeout_, uint64 matchStartTime_, uint64 matchEndTime_,
                        uint16 feeBps_, address treasury_, uint16 maxRounds_) external payable {
        require(msg.sender == factory && !initialized, "init");
        initialized = true;
        FHE.setCoprocessor(ZamaConfig.getEthereumCoprocessorConfig()); // Zama addresses into THIS clone
        creator = creator_; mode = mode_; playerA = playerA_; playerB = playerB_;
        winsNeeded = winsNeeded_; moveTimeout = moveTimeout_; state = State.Open;
        acceptDeadline = uint64(block.timestamp) + acceptTimeout_;
        matchStartTime = matchStartTime_; matchEndTime = matchEndTime_;
        feeBps = feeBps_; treasury = treasury_; maxRounds = maxRounds_;
        if (playerB_ == address(0)) acceptedB = true;  // Solo: the blockchain needs no acceptance, only playerA accepts
        if (creator_ == playerA_) { acceptedA = true; emit Accepted(creator_); }   // a creator who plays has already accepted
        if (creator_ == playerB_) { acceptedB = true; emit Accepted(creator_); }   // never true in Solo (creator is never address(0))
        if (msg.value > 0) {                          // creator's seed money (Friction only)
            require(msg.value >= MIN_CONTRIBUTION, "contribution too small");   // same minimum as fund()
            pool += msg.value; contributions[creator_] += msg.value; sponsorCount = 1;
            emit Funded(creator_, msg.value);
        }
        if (acceptedA && acceptedB) _activate();      // Solo created by playerA: Active at once
    }

    // Solo: playerB is address(0), the blockchain plays B with Zama randomness
    function isSolo() public view returns (bool) {
        return playerB == address(0);
    }

    // each named player confirms; the clock starts only when both have
    function accept() external {
        require(state == State.Open, "not open");
        require(block.timestamp <= acceptDeadline, "acceptance window closed");
        if (msg.sender == playerA) { require(!acceptedA, "already accepted"); acceptedA = true; }
        else if (msg.sender == playerB) { require(!acceptedB, "already accepted"); acceptedB = true; }
        else revert("not a player");
        emit Accepted(msg.sender);
        if (acceptedA && acceptedB) _activate();
    }

    function _activate() internal {
        state = State.Active;
        round = 1;
        roundStart = matchStartTime;           // always after the acceptance window
        roundDeadline = 0;                     // set by the round's first move (never in Solo)
    }

    // ---- Game flow: moves and round resolution ----

    function submitMove(externalEuint8 encMove, bytes calldata proof) external {
        require(state == State.Active, "not accepting moves");   // not Open, not AwaitingReveal (no move change after reveal), not over
        require(msg.sender == playerA || msg.sender == playerB, "not a player");   // in Solo only playerA (no one sends from address(0))
        require(msg.sender == playerA ? !movedA : !movedB, "already moved");
        require(block.timestamp >= roundStart, "round not started");
        require(block.timestamp <= matchEndTime, "match expired");      // past matchEndTime: only cancelExpired()
        bool solo = isSolo();
        if (!solo) {                                   // Solo: no move timeout, matchEndTime is the only limit
            if (roundDeadline == 0) roundDeadline = uint64(block.timestamp) + moveTimeout; // first move starts the clock
            else require(block.timestamp <= roundDeadline, "too late");
        }
        euint8 mv = FHE.fromExternal(encMove, proof);  // proof bound to this clone + msg.sender
        FHE.allowThis(mv);
        FHE.allow(mv, msg.sender);                     // player can see their own move in the UI
        if (msg.sender == playerA) { moveA = mv; movedA = true; }
        else                       { moveB = mv; movedB = true; }
        emit MoveSubmitted(round, msg.sender);

        if (solo) {
            // the blockchain's move: fresh encrypted randomness each round, in the player's own transaction.
            // The player can't learn it or the result before this tx is final: both are decrypted only after it.
            euint16 r = FHE.rem(FHE.randEuint16(), 3);   // 0..2 (randEuint16(bound) needs a power of 2)
            euint8 bMove = FHE.asEuint8(r);
            FHE.allowThis(bMove);                        // ACL: this contract only, until it is made public below
            moveB = bMove; movedB = true;
            emit MoveSubmitted(round, address(0));       // address(0) = the blockchain moved
        }

        if (movedA && movedB) {
            // only now, never earlier: reveal both moves
            FHE.makePubliclyDecryptable(moveA);
            FHE.makePubliclyDecryptable(moveB);
            state = State.AwaitingReveal;
            // Check at compile: confirm that FHE.toBytes32 exists in @fhevm/solidity 0.13.4. If not, use euint8.unwrap(...).
            emit RoundReady(round, FHE.toBytes32(moveA), FHE.toBytes32(moveB));
        }
    }

    function resolveRound(uint16 round_, bytes calldata cleartexts, bytes calldata proof) external {
        require(state == State.AwaitingReveal && round == round_, "stale");
        require(block.timestamp <= matchEndTime, "match expired");   // past matchEndTime: only cancelExpired()
        bytes32[] memory handles = new bytes32[](2);
        // Check at compile: confirm that FHE.toBytes32 exists in @fhevm/solidity 0.13.4. If not, use euint8.unwrap(...).
        handles[0] = FHE.toBytes32(moveA);
        handles[1] = FHE.toBytes32(moveB);
        FHE.checkSignatures(handles, cleartexts, proof);   // reverts if forged
        (uint8 a, uint8 b) = abi.decode(cleartexts, (uint8, uint8));
        state = State.Active;                              // replay guard: state moves on
        emit MovesRevealed(round, a, b);                   // public, for the UI

        if (a > 2 && b > 2) return _voidMatch();           // both invalid: Cancelled, refund sponsors
        if (a > 2) return _loseMatch(playerA);             // A invalid: B wins the match (Solo: the blockchain wins)
        if (b > 2) return _loseMatch(playerB);             // B invalid: A wins the match (never in Solo: b is always 0..2)
        _applyResult((a + 3 - b) % 3);                     // 0 draw, 1 A, 2 B
    }

    // normal round: score it, then finish the match or open the next round
    function _applyResult(uint8 result) internal {
        if (result == 1) winsA++;
        else if (result == 2) winsB++;                     // 0 = draw: nobody scores, round replayed
        emit RoundResolved(round, result, winsA, winsB);

        if (winsA == winsNeeded) return _finish(playerA);
        if (winsB == winsNeeded) return _finish(playerB);   // Solo: winner = address(0), the blockchain

        if (round >= maxRounds) return _voidMatch();      // round cap reached, no winner: Cancelled, sponsors refunded

        // no winner yet: reset everything submitMove checks, or round 2 is blocked
        round++;
        roundStart = uint64(block.timestamp);              // next round opens now
        roundDeadline = 0;                                      // clock starts again at the first move
        movedA = false;
        movedB = false;
    }

    // invalid move (from resolveRound) or missed roundDeadline (from claimTimeout): the other player wins
    function _loseMatch(address loser) internal {
        _finish(loser == playerA ? playerB : playerA);
    }

    // both moves invalid, or maxRounds reached: no winner, sponsors call claimRefund()
    function _voidMatch() internal {
        _cancel();
    }

    // winner_ == address(0): the blockchain won a Solo match; sponsors then call claimRefund()
    function _finish(address winner_) internal {
        winner = winner_;
        state = State.Finished;                            // winner can now call claimRewards()
        emit MatchFinished(winner_);
    }

    // creator can cancel only before both players accepted; never once the match is Active
    function cancelOpen() external {
        require(msg.sender == creator, "not creator");
        require(state == State.Open, "already started");
        _cancel();                                // sponsors then call claimRefund()
    }

    // acceptance window passed without both players: anyone can close the match
    function expireOpen() external {
        require(state == State.Open && block.timestamp > acceptDeadline, "not expired");
        _cancel();                                // sponsors then call claimRefund()
    }

    // past matchEndTime and not finished (any state, including a stuck reveal): anyone can cancel
    function cancelExpired() external {
        require(state != State.Finished && state != State.Cancelled, "already over");
        require(block.timestamp > matchEndTime, "not past end time");
        _cancel();                                // sponsors then call claimRefund()
    }

    // one player moved, the other missed the roundDeadline: the absent player loses the match
    function claimTimeout() external {
        require(!isSolo(), "no timeout in Solo");
        require(state == State.Active && roundDeadline != 0 && block.timestamp > roundDeadline, "no timeout");
        require(movedA != movedB, "need exactly one move");
        require(block.timestamp <= matchEndTime, "match expired"); // past matchEndTime: only cancelExpired()
        _loseMatch(movedA ? playerB : playerA);
    }

    // every cancel path (cancelOpen, expireOpen, cancelExpired, both moves invalid, round cap) ends here.
    // It only cancels: no ETH moves here.
    function _cancel() internal {
        state = State.Cancelled;
        emit MatchCancelled();
    }

    // each sponsor pulls their own refund after a cancel, or after the blockchain won a Solo match (no fee)
    function claimRefund() external {
        require(state == State.Cancelled || (state == State.Finished && winner == address(0)), "not cancelled");
        uint256 amt = contributions[msg.sender];
        require(amt > 0, "nothing to refund");
        contributions[msg.sender] = 0;                     // zero before sending
        (bool ok, ) = msg.sender.call{value: amt}("");
        require(ok, "refund failed");
    }

    // Friction: the app fee is taken only when there is a winner
    function claimRewards() external {
        (uint256 net, uint256 fee) = _takePool();
        (bool ok, ) = winner.call{value: net}("");
        // TODO (later enhancement): rewardOwed is locked for now. Add claimRewards(address to)
        // so a winner whose address can't receive ETH can collect it to another address.
        if (!ok) rewardOwed = net;                        // winner can't receive ETH: skip, never revert (fee still paid)
        emit RewardsClaimed(winner, net, fee, false);
    }

    // Friction: same as claimRewards, but the winner share is wrapped into the confidential prize token
    // (ccWETH on Sepolia) minted to the winner. The fee is still paid in ETH. The amount stays public.
    // If the wrapper reverts, the whole claim reverts and nothing changes: claimRewards() still works.
    function claimRewardsConfidential() external {
        require(address(prizeWrapper) != address(0), "confidential claim off");
        (uint256 net, uint256 fee) = _takePool();
        uint256 dust = net % WRAP_RATE;                    // < 0.000001 ETH: the wrapper only takes multiples
        prizeWrapper.wrap{value: net - dust}(winner);
        if (dust > 0) {
            (bool ok, ) = winner.call{value: dust}("");
            if (!ok) rewardOwed = dust;                    // same rule as claimRewards
        }
        emit RewardsClaimed(winner, net, fee, true);
    }

    // shared by both claims: checks, pool zeroed, fee paid to the treasury (or kept in feeOwed)
    function _takePool() internal returns (uint256 net, uint256 fee) {
        require(state == State.Finished && winner != address(0) && msg.sender == winner, "not winner");
        require(pool > 0, "no rewards");                 // Enjoy mode, or already claimed
        uint256 amount = pool;
        pool = 0;                                          // zero before sending
        fee = amount * feeBps / 10_000;
        if (fee > 0) {
            (bool f, ) = treasury.call{value: fee}("");
            if (!f) feeOwed += fee;                        // never block the winner: keep the fee for sweepFee()
        }
        net = amount - fee;
    }

    // anyone: sends a fee the treasury rejected to the factory's CURRENT treasury
    // (if the old one was broken, the owner calls setTreasury first, then anyone sweeps)
    function sweepFee() external {
        uint256 amt = feeOwed;
        require(amt > 0, "nothing owed");
        feeOwed = 0;                                       // zero before sending
        // forge-lint: disable-next-line(arbitrary-send-eth) -- treasury is owner-set on the factory
        (bool ok, ) = IRPSFactory(factory).treasury().call{value: amt}("");
        require(ok, "treasury rejected");
    }

    receive() external payable { fund(); }   // plain ETH transfer = sponsorship

    function fund() public payable {
        require(mode == IRPSFactory.Mode.Friction && state != State.Finished && state != State.Cancelled, "closed");
        require(msg.value >= MIN_CONTRIBUTION, "contribution too small");
        if (contributions[msg.sender] == 0) {
            require(sponsorCount < MAX_SPONSORS, "too many sponsors");
            sponsorCount++;
        }
        pool += msg.value;
        contributions[msg.sender] += msg.value;
        emit Funded(msg.sender, msg.value);
    }
}
