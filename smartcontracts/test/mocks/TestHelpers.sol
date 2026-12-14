// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

// Refuses ETH while `accepting` is false (treasury that rejects fees, unwrap receiver that rejects ETH).
contract Rejecter {
    bool public accepting;

    function setAccepting(bool accepting_) external {
        accepting = accepting_;
    }

    receive() external payable {
        require(accepting, "no ETH");
    }
}

// Prize wrapper whose wrap always reverts (broken wrapper).
contract FailingWrapper {
    function wrap(address) external payable {
        revert("wrapper down");
    }
}
