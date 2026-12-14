// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

// IPrizeWrapper.sol: what RPSMatch.claimRewardsConfidential needs from the prize wrapper.
// Sepolia: CcWETH. Mainnet: an adapter in front of Zama's cWETH (same call, see the spec, section A.5).
// The wrapper must take exactly msg.value (a multiple of its rate) and credit it to `to`, or revert.
interface IPrizeWrapper {
    function wrap(address to) external payable;   // CcWETH also returns the minted euint64 handle: ignored here
}
