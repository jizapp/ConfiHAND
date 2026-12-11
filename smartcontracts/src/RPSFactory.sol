// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import { Clones } from "@openzeppelin/contracts/proxy/Clones.sol";

import { IRPSFactory } from "./IRPSFactory.sol";   // shared: Mode enum + treasury()
import { RPSMatch } from "./RPSMatch.sol";

contract RPSFactory is IRPSFactory {   // inherits Mode, so it is used here as plain Mode
    address public template;                       // match template: set/updated by the owner, used for NEW matches only
    address public owner;                          // the app
    address public treasury;                       // receives app fees; this getter implements IRPSFactory.treasury()
    bool    public isPaused;                       // owner's manual switch: stops NEW matches only
    uint256 public creationFee;                    // fixed fee in wei: every new match, all modes
    uint16  public frictionFeeBps;                 // % on sponsorship (the prize pool), basis points (500 = 5%)
    uint16  public constant MAX_FEE_BPS = 1000;          // hard cap on the sponsorship fee: 10%
    uint256 public constant MAX_CREATION_FEE = 0.01 ether; // hard cap on the creation fee
    uint32  public constant MIN_TIMEOUT = 5 minutes;
    uint32  public constant MAX_TIMEOUT = 24 hours;
    uint32  public constant MIN_ACCEPT_TIMEOUT = 30 seconds;   // short enough to start a test match within a minute
    uint32  public constant MAX_ACCEPT_TIMEOUT = 7 days;
    uint16  public maxRounds;                      // round cap, frozen into each match at creation; also limits winsNeeded
    event MatchCreated(address matchAddr, address indexed creator,
                       address indexed playerA, address indexed playerB, Mode mode);

    constructor(address treasury_) {   // template set later with setTemplate; treasury may be zero until setTreasury
        owner = msg.sender; treasury = treasury_;
        creationFee = 0.001 ether;     // initial creation fee (max 0.01 ETH)
        frictionFeeBps = 500;          // initial sponsorship fee: 5% (max 10%)
        maxRounds = 25;                // initial round cap (winsNeeded up to 13)
    }

    // new values apply to future matches only: each match freezes its fee at creation
    function setFees(uint256 creationFee_, uint16 frictionFeeBps_) external {
        require(msg.sender == owner, "not owner");
        require(creationFee_ <= MAX_CREATION_FEE, "creation fee too high");
        require(frictionFeeBps_ <= MAX_FEE_BPS, "sponsorship fee too high");
        creationFee = creationFee_; frictionFeeBps = frictionFeeBps_;
        emit FeesChanged(creationFee_, frictionFeeBps_);
    }

    event FeesChanged(uint256 creationFee, uint16 frictionFeeBps);
    event TreasuryChanged(address treasury);
    event TemplateChanged(address template);
    event PausedChanged(bool paused);
    event MaxRoundsChanged(uint16 maxRounds);
    event OwnershipTransferred(address previousOwner, address newOwner);

    // new treasury gets fees from future matches only: each match freezes its treasury at creation
    function setTreasury(address treasury_) external {
        require(msg.sender == owner, "not owner");
        require(treasury_ != address(0), "zero address");
        treasury = treasury_;
        emit TreasuryChanged(treasury_);
    }

    // existing matches are separate clones and never change; only new matches use the new template
    function setTemplate(address template_) external {
        require(msg.sender == owner, "not owner");
        require(template_ != address(0), "zero address");
        template = template_;
        emit TemplateChanged(template_);
    }

    // new value applies to future matches only: each match freezes its maxRounds at creation
    function setMaxRounds(uint16 maxRounds_) external {
        require(msg.sender == owner, "not owner");
        require(maxRounds_ > 0, "maxRounds must be at least 1");
        maxRounds = maxRounds_;
        emit MaxRoundsChanged(maxRounds_);
    }

    // pausing stops NEW matches only; existing matches keep running normally
    function setPaused(bool paused_) external {
        require(msg.sender == owner, "not owner");
        isPaused = paused_;
        emit PausedChanged(paused_);
    }

    // true when createMatch can be used: template and treasury set, and not paused
    function isActive() public view returns (bool) {
        return template != address(0) && treasury != address(0) && !isPaused;
    }

    function transferOwnership(address newOwner) external {
        require(msg.sender == owner, "not owner");
        require(newOwner != address(0), "zero address");
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function createMatch(Mode mode, address playerA, address playerB,
                         uint8 winsNeeded, uint32 moveTimeout, uint32 acceptTimeout, uint64 matchStartTime, uint64 matchEndTime)
        external payable returns (address m)
    {
        require(isActive(), "factory not active");      // template + treasury set, and not paused
        // any mode value above 1 never gets here: the ABI decoder rejects it
        require(msg.value >= creationFee, "pay the creation fee");      // all modes
        if (mode != Mode.Friction) require(msg.value == creationFee, "no prize pool in this mode");
        require(playerA != address(0), "invalid player");   // playerA is always the human player (both zero fails here too)
        bool solo = playerB == address(0);                  // Solo: playerB = address(0) = the blockchain
        if (!solo) require(playerA != playerB, "same player twice");
        // the creator may be playerA or playerB, but only if they put their own address there
        if (solo) moveTimeout = 0;   // Solo has no roundDeadline: any value is accepted and ignored (stored as 0)
        else require(moveTimeout >= MIN_TIMEOUT && moveTimeout <= MAX_TIMEOUT, "timeout out of range");
        require(acceptTimeout >= MIN_ACCEPT_TIMEOUT && acceptTimeout <= MAX_ACCEPT_TIMEOUT, "accept timeout out of range");
        require(matchStartTime >= block.timestamp + acceptTimeout, "start must be after acceptance window");
        require(matchEndTime > matchStartTime, "end must be after start");
        require(winsNeeded > 0, "winsNeeded must be at least 1");
        require(2 * uint16(winsNeeded) - 1 <= maxRounds, "winsNeeded too high"); // decidable within maxRounds (25: at most 13)

        // all checks passed: pay the creation fee, then create the match
        if (creationFee > 0) {
            (bool ok, ) = treasury.call{value: creationFee}("");
            require(ok, "fee transfer failed");
        }
        // in Friction mode, anything above the fee seeds the prize pool
        m = Clones.clone(template);                       // new address, empty storage
        RPSMatch(payable(m)).initialize{value: msg.value - creationFee}( // same tx: nobody can init first
            msg.sender, mode, playerA, playerB, winsNeeded, moveTimeout, acceptTimeout, matchStartTime, matchEndTime,
            frictionFeeBps, treasury, maxRounds);
        emit MatchCreated(m, msg.sender, playerA, playerB, mode);
    }
}
