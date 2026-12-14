// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { Script, console2 } from "forge-std/Script.sol";

import { IRPSFactory } from "../src/IRPSFactory.sol";
import { RPSFactory } from "../src/RPSFactory.sol";
import { RPSMatch } from "../src/RPSMatch.sol";

// Testing: creates a match on the deployed factory, then player 1 and player 2 accept.
// Creator = DEPLOYER_PRIVATE_KEY. Players = PLAYER1_* (playerA) and PLAYER2_* (playerB).
// Solo (MATCH_SOLO=true): playerB = address(0), the blockchain plays B. PLAYER2_* is not read, and
// MATCH_MOVE_TIMEOUT is ignored (stored as 0). Only player 1 accepts, unless the creator is player 1 (Active at once).
// Match settings come from the "Test match" section of .env. Commands: see README-TECHNICAL.md, section Test match.
contract CreateMatch is Script {
    // extra delay on matchStartTime: the transaction is mined a little after the simulation,
    // and the factory requires matchStartTime >= block.timestamp + acceptTimeout
    uint64 constant START_BUFFER = 30 seconds; // covers a few Sepolia blocks (12 s each) between simulation and mining

    struct Settings {
        uint8 mode; // 0 Enjoy, 1 Friction
        bool solo; // playerB = address(0): the blockchain plays B
        uint8 winsNeeded;
        uint32 moveTimeout;
        uint32 acceptTimeout;
        uint64 duration; // matchEndTime - matchStartTime
        uint256 seed; // Friction prize pool, in wei
    }

    function run() external returns (RPSMatch m) {
        // ---- read .env ----
        RPSFactory factory = RPSFactory(vm.envAddress("FACTORY_ADDRESS"));
        uint256 creatorKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        uint256 p1Key = vm.envUint("PLAYER1_PRIVATE_KEY");
        address p1 = vm.envAddress("PLAYER1_ADDRESS");
        Settings memory cfg = _readSettings();
        // Solo: no player 2, the blockchain is playerB
        uint256 p2Key = cfg.solo ? 0 : vm.envUint("PLAYER2_PRIVATE_KEY");
        address p2 = cfg.solo ? address(0) : vm.envAddress("PLAYER2_ADDRESS");

        // ---- checks before sending anything ----
        require(address(factory).code.length > 0, "FACTORY_ADDRESS has no contract on this chain");
        require(factory.isActive(), "factory not active (template/treasury missing or paused)");
        require(p1 != address(0), "PLAYER1_ADDRESS must be set (playerA is always a human)");
        require(vm.addr(p1Key) == p1, "PLAYER1_PRIVATE_KEY does not match PLAYER1_ADDRESS");
        // a player without ETH would fail its accept() after the match is already created
        require(p1.balance > 0, "PLAYER1_ADDRESS has no ETH to pay gas for accept()");
        if (!cfg.solo) {
            require(p2 != address(0), "PLAYER2_ADDRESS must be set (or use MATCH_SOLO=true)");
            require(vm.addr(p2Key) == p2, "PLAYER2_PRIVATE_KEY does not match PLAYER2_ADDRESS");
            require(p2.balance > 0, "PLAYER2_ADDRESS has no ETH to pay gas for accept()");
        }

        // ---- 1. creator creates the match ----
        uint64 start = uint64(block.timestamp) + cfg.acceptTimeout + START_BUFFER;
        uint256 value = factory.creationFee() + cfg.seed;
        vm.startBroadcast(creatorKey);
        m = RPSMatch(payable(factory.createMatch{ value: value }(
            IRPSFactory.Mode(cfg.mode), p1, p2, cfg.winsNeeded, cfg.moveTimeout, cfg.acceptTimeout,
            start, start + cfg.duration
        )));
        vm.stopBroadcast();

        // ---- 2. players accept (skipped for a creator who is also a player: already accepted) ----
        // Solo: acceptedB is already true (the blockchain), so only player 1 may need to accept
        if (!m.acceptedA()) {
            vm.broadcast(p1Key);
            m.accept();
        }
        if (!m.acceptedB()) {
            vm.broadcast(p2Key);
            m.accept();
        }

        require(m.state() == RPSMatch.State.Active, "match not active after the accepts");
        _logResult(m, vm.addr(creatorKey));
    }

    function _readSettings() internal view returns (Settings memory cfg) {
        cfg.mode = uint8(vm.envOr("MATCH_MODE", uint256(0)));
        cfg.solo = vm.envOr("MATCH_SOLO", false);
        cfg.winsNeeded = uint8(vm.envOr("MATCH_WINS_NEEDED", uint256(3)));
        cfg.moveTimeout = uint32(vm.envOr("MATCH_MOVE_TIMEOUT", uint256(10 minutes)));
        cfg.acceptTimeout = uint32(vm.envOr("MATCH_ACCEPT_TIMEOUT", uint256(10 minutes)));
        cfg.duration = uint64(vm.envOr("MATCH_DURATION", uint256(1 days)));
        cfg.seed = vm.envOr("MATCH_SEED_WEI", uint256(0));
        require(cfg.mode <= 1, "MATCH_MODE must be 0 (Enjoy) or 1 (Friction)");
        require(cfg.mode == 1 || cfg.seed == 0, "MATCH_SEED_WEI is only for Friction mode (MATCH_MODE=1)");
    }

    function _logResult(RPSMatch m, address creator) internal view {
        console2.log("Copy into .env:");
        console2.log(string.concat("MATCH_ADDRESS=", vm.toString(address(m))));
        console2.log("");
        console2.log("Creator:         ", creator);
        console2.log("Player 1 (A):    ", m.playerA());
        if (m.isSolo()) console2.log("Player 2 (B):     Solo: the blockchain (address(0))");
        else console2.log("Player 2 (B):    ", m.playerB());
        console2.log("Mode:            ", m.mode() == IRPSFactory.Mode.Enjoy ? "Enjoy" : "Friction");
        console2.log("Wins needed:     ", uint256(m.winsNeeded()));
        console2.log("Move timeout s:  ", uint256(m.moveTimeout()), m.isSolo() ? "(none in Solo)" : "");
        console2.log("Prize pool wei:  ", m.pool());
        console2.log("State:           ", "Active");
        console2.log("Round 1 opens at:", uint256(m.matchStartTime()), "(unix time)");
        console2.log("Match ends at:   ", uint256(m.matchEndTime()), "(unix time)");
    }
}
