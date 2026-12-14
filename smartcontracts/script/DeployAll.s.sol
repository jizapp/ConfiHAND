// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { Script, console2 } from "forge-std/Script.sol";

import { RPSFactory } from "../src/RPSFactory.sol";
import { RPSMatch } from "../src/RPSMatch.sol";
import { CcWETH } from "../src/CcWETH.sol";

// Full fresh deployment, nothing reused: every contract is new.
// Order: CcWETH -> RPSFactory(treasury) -> RPSMatch(factory, ccWETH) as template -> setTemplate
//        -> settings (only if .env differs from the defaults) -> ownership (last).
// Commands: see README-TECHNICAL.md, section Deploy.
contract DeployAll is Script {
    function run() external returns (CcWETH ccWETH, RPSFactory factory, RPSMatch template) {
        // ---- read .env ----
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address treasury = vm.envAddress("TREASURY_ADDRESS");
        address newOwner = vm.envOr("OWNER_ADDRESS", address(0));
        uint256 expectedChainId = vm.envUint("CHAIN_ID");
        uint256 creationFee = vm.envOr("CREATION_FEE_WEI", uint256(0.001 ether));
        uint256 frictionFeeBps = vm.envOr("FRICTION_FEE_BPS", uint256(500));
        uint256 maxRounds = vm.envOr("MAX_ROUNDS", uint256(25));
        address deployer = vm.addr(deployerKey);

        // ---- checks before sending anything ----
        require(block.chainid == expectedChainId, "RPC_URL chain does not match CHAIN_ID");
        // CcWETH and RPSMatch read ZamaConfig, which only knows these chains
        require(
            block.chainid == 11155111 || block.chainid == 31337,
            "chain not supported (11155111, 31337). Mainnet: Zama cWETH behind an adapter, not ccWETH"
        );
        require(frictionFeeBps <= type(uint16).max && maxRounds <= type(uint16).max, "value too large");
        require(maxRounds > 0, "MAX_ROUNDS must be at least 1");
        // the factory itself enforces these too: fail here before any transaction is sent
        require(creationFee <= 0.01 ether, "CREATION_FEE_WEI above 0.01 ETH");
        require(frictionFeeBps <= 1000, "FRICTION_FEE_BPS above 1000 (10%)");

        // logs from MatchCreated start after this block: safe first block for the frontend scan
        uint256 startBlock = block.number;

        console2.log("Chain id:  ", block.chainid);
        console2.log("Deployer:  ", deployer);
        console2.log("Treasury:  ", treasury);

        // ---- deploy ----
        vm.startBroadcast(deployerKey);

        ccWETH = new CcWETH();
        factory = new RPSFactory(treasury);
        template = new RPSMatch(address(factory), address(ccWETH));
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
        require(factory.template() == address(template), "template not set");
        require(address(template.prizeWrapper()) == address(ccWETH), "prizeWrapper not set");
        require(ccWETH.rate() == template.WRAP_RATE(), "wrapper rate != RPSMatch.WRAP_RATE");

        console2.log("");
        console2.log("Copy into smartcontracts/.env:");
        console2.log(string.concat("FACTORY_ADDRESS=", vm.toString(address(factory))));
        console2.log(string.concat("TEMPLATE_ADDRESS=", vm.toString(address(template))));
        console2.log(string.concat("CCWETH_ADDRESS=", vm.toString(address(ccWETH))));
        console2.log("");
        console2.log("Copy into frontend/.env.local:");
        console2.log(string.concat("NEXT_PUBLIC_FACTORY_ADDRESS=", vm.toString(address(factory))));
        console2.log(string.concat("NEXT_PUBLIC_FACTORY_DEPLOY_BLOCK=", vm.toString(startBlock)));
        console2.log(string.concat("NEXT_PUBLIC_CCWETH_ADDRESS=", vm.toString(address(ccWETH))));
        console2.log(string.concat("NEXT_PUBLIC_MATCH_TEMPLATES=", vm.toString(address(template))));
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
