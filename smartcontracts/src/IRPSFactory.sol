// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

// IRPSFactory.sol: shared by RPSFactory and RPSMatch
interface IRPSFactory {
    // Money mode only. ABI value: Enjoy = 0 (no money), Friction = 1 (prize pool).
    // Add future modes at the END only, so existing numbers never change.
    // Solo is NOT a mode: it is signalled by playerB == address(0) and works with both modes.
    enum Mode { Enjoy, Friction }

    function treasury() external view returns (address);   // implemented by RPSFactory's public treasury
}
