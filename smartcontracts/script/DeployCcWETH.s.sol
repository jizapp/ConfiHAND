// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { Script, console2 } from "forge-std/Script.sol";

import { RPSFactory } from "../src/RPSFactory.sol";
import { RPSMatch } from "../src/RPSMatch.sol";
import { CcWETH } from "../src/CcWETH.sol";

// Adds the confidential prize claim to an EXISTING factory (the factory is not redeployed):
//   1. deploy CcWETH (or reuse CCWETH_ADDRESS if set)
//   2. deploy RPSMatch v2 as template: RPSMatch(FACTORY_ADDRESS, ccWETH)
//   3. factory.setTemplate(newTemplate): new matches use v2, existing matches are untouched
// DEPLOYER_PRIVATE_KEY must be the factory owner (setTemplate is owner-only). Commands: see README-TECHNICAL.md.
contract DeployCcWETH is Script {
    function run() external returns (CcWETH ccWETH, RPSMatch template) {
        // ---- read .env ----
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        uint256 expectedChainId = vm.envUint("CHAIN_ID");
        RPSFactory factory = RPSFactory(vm.envAddress("FACTORY_ADDRESS"));
        address existingCcWETH = vm.envOr("CCWETH_ADDRESS", address(0));   // set = reuse it, skip step 1
        address deployer = vm.addr(deployerKey);

        // ---- checks before sending anything ----
        require(block.chainid == expectedChainId, "RPC_URL chain does not match CHAIN_ID");
        // CcWETH and RPSMatch read ZamaConfig, which only knows these chains
        require(
            block.chainid == 1 || block.chainid == 11155111 || block.chainid == 31337,
            "chain not supported by ZamaConfig (1, 11155111, 31337)"
        );
        // mainnet must use Zama's cWETH behind an adapter, not ccWETH (spec, section A.5)
        require(block.chainid != 1, "mainnet: use an adapter for Zama cWETH, not ccWETH");
        require(address(factory).code.length > 0, "FACTORY_ADDRESS has no code on this chain");
        require(factory.owner() == deployer, "DEPLOYER_PRIVATE_KEY is not the factory owner (setTemplate)");
        if (existingCcWETH != address(0)) {
            require(existingCcWETH.code.length > 0, "CCWETH_ADDRESS has no code on this chain");
        }
        address oldTemplate = factory.template();

        console2.log("Chain id:     ", block.chainid);
        console2.log("Deployer:     ", deployer);
        console2.log("Factory:      ", address(factory));
        console2.log("Old template: ", oldTemplate);

        // ---- deploy ----
        vm.startBroadcast(deployerKey);

        ccWETH = existingCcWETH != address(0) ? CcWETH(payable(existingCcWETH)) : new CcWETH();
        template = new RPSMatch(address(factory), address(ccWETH));
        factory.setTemplate(address(template));

        vm.stopBroadcast();

        // ---- result ----
        require(ccWETH.rate() == template.WRAP_RATE(), "wrapper rate != RPSMatch.WRAP_RATE");
        require(address(template.prizeWrapper()) == address(ccWETH), "prizeWrapper not set");
        require(template.factory() == address(factory), "template factory mismatch");
        require(factory.template() == address(template), "template not set");

        console2.log("");
        console2.log("Copy into smartcontracts/.env:");
        console2.log(string.concat("CCWETH_ADDRESS=", vm.toString(address(ccWETH))));
        console2.log(string.concat("TEMPLATE_ADDRESS=", vm.toString(address(template))));
        console2.log("");
        console2.log("Copy into frontend/.env.local (templates: old first, lowercase in the frontend):");
        console2.log(string.concat("NEXT_PUBLIC_CCWETH_ADDRESS=", vm.toString(address(ccWETH))));
        console2.log(
            string.concat(
                "NEXT_PUBLIC_MATCH_TEMPLATES=", vm.toString(oldTemplate), ",", vm.toString(address(template))
            )
        );
        console2.log("");
        console2.log("ccWETH name:  ", ccWETH.name());
        console2.log("ccWETH symbol:", ccWETH.symbol());
    }
}
