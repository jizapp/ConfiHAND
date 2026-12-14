// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { Script, console2 } from "forge-std/Script.sol";

import { RPSFactory } from "../src/RPSFactory.sol";
import { RPSMatch } from "../src/RPSMatch.sol";

// Deploys the game on the chain selected in .env. Commands: see README-TECHNICAL.md, section Deploy.
// Order: RPSFactory(treasury) -> RPSMatch(factory, prizeWrapper) as template -> setTemplate -> settings -> owner.
// PRIZE_WRAPPER_ADDRESS (optional, e.g. CcWETH): empty = confidential claim off. To add it to an existing
// factory, use script/DeployCcWETH.s.sol instead.
contract Deploy is Script {
    function run() external returns (RPSFactory factory, RPSMatch template) {
        // ---- read .env ----
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address treasury = vm.envAddress("TREASURY_ADDRESS");
        address newOwner = vm.envOr("OWNER_ADDRESS", address(0));
        uint256 expectedChainId = vm.envUint("CHAIN_ID");
        uint256 creationFee = vm.envOr("CREATION_FEE_WEI", uint256(0.001 ether));
        uint256 frictionFeeBps = vm.envOr("FRICTION_FEE_BPS", uint256(500));
        uint256 maxRounds = vm.envOr("MAX_ROUNDS", uint256(25));
        address prizeWrapper = vm.envOr("PRIZE_WRAPPER_ADDRESS", address(0));
        address deployer = vm.addr(deployerKey);

        // ---- checks before sending anything ----
        require(block.chainid == expectedChainId, "RPC_URL chain does not match CHAIN_ID");
        // RPSMatch.initialize reads ZamaConfig, which only knows these chains
        require(
            block.chainid == 1 || block.chainid == 11155111 || block.chainid == 31337,
            "chain not supported by ZamaConfig (1, 11155111, 31337)"
        );
        require(frictionFeeBps <= type(uint16).max && maxRounds <= type(uint16).max, "value too large");
        require(maxRounds > 0, "MAX_ROUNDS must be at least 1");

        console2.log("Chain id:  ", block.chainid);
        console2.log("Deployer:  ", deployer);
        console2.log("Treasury:  ", treasury);

        // ---- deploy ----
        vm.startBroadcast(deployerKey);

        factory = new RPSFactory(treasury);
        template = new RPSMatch(address(factory), prizeWrapper);
        factory.setTemplate(address(template));

        // the constructor sets the defaults: only send a transaction when .env differs
        if (creationFee != factory.creationFee() || frictionFeeBps != factory.frictionFeeBps()) {
            factory.setFees(creationFee, uint16(frictionFeeBps));
        }
        if (maxRounds != factory.maxRounds()) {
            factory.setMaxRounds(uint16(maxRounds));
        }
        if (newOwner != address(0) && newOwner != deployer) {
            factory.transferOwnership(newOwner); // last: the deployer loses admin rights here
        }

        vm.stopBroadcast();

        // ---- result ----
        // zero treasury is allowed: the factory is deployed but inactive until setTreasury
        require(factory.template() == address(template), "template not set");
        console2.log("");
        console2.log("Copy into .env:");
        console2.log(string.concat("FACTORY_ADDRESS=", vm.toString(address(factory))));
        console2.log(string.concat("TEMPLATE_ADDRESS=", vm.toString(address(template))));
        console2.log("");
        console2.log("Owner:           ", factory.owner());
        console2.log("Creation fee wei:", factory.creationFee());
        console2.log("Friction fee bps:", uint256(factory.frictionFeeBps()));
        console2.log("Max rounds:      ", uint256(factory.maxRounds()));
        if (!factory.isActive()) {
            console2.log("");
            console2.log("WARNING: treasury is the zero address, the factory is NOT active (createMatch reverts).");
            console2.log("The owner must call setTreasury(address) to activate it.");
        }
    }
}
