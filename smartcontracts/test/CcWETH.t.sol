// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { FhevmTest } from "forge-fhevm/src/FhevmTest.sol";
import { externalEuint64 } from "encrypted-types/EncryptedTypes.sol";
import { euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ERC7984 } from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

import { CcWETH } from "../src/CcWETH.sol";
import { Rejecter } from "./mocks/TestHelpers.sol";

// Local tests with the real FHEVM host contracts (forge-fhevm): encrypted inputs, ACL, user and public decryption.
contract CcWETHTest is FhevmTest {
    CcWETH ccweth;

    address alice;
    uint256 aliceKey;
    address bob = makeAddr("bob");
    address eve = makeAddr("eve");

    function setUp() public override {
        super.setUp();
        ccweth = new CcWETH();
        (alice, aliceKey) = makeAddrAndKey("alice");
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
    }

    // ---------------------------------------------------------------- helpers

    function _wrap(address by, uint256 weiAmount) internal {
        vm.prank(by);
        ccweth.wrap{ value: weiAmount }(by);
    }

    // the holder reveals the balance with a signed user-decryption request (what the wallet page does)
    function _revealBalance(address user, uint256 key) internal returns (uint256) {
        euint64 h = ccweth.confidentialBalanceOf(user);
        return userDecrypt(euint64.unwrap(h), user, address(ccweth), signUserDecrypt(key, address(ccweth)));
    }

    function _unwrapAmount(address by, address from, address to, uint64 units) internal returns (bytes32) {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(units, by, address(ccweth));
        vm.prank(by);
        return ccweth.unwrap(from, to, enc, proof);
    }

    // public decryption of the burnt amount (reverts if not publicly decryptable)
    function _publicAmount(bytes32 requestId) internal returns (uint64) {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = requestId;
        (uint256[] memory clear,) = publicDecrypt(handles);
        return uint64(clear[0]);
    }

    // step 2: finalizeUnwrap checks a proof over abi.encode(uint64)
    function _finalize(bytes32 requestId) internal returns (uint64 clear) {
        clear = _publicAmount(requestId);
        ccweth.finalizeUnwrap(requestId, clear, buildDecryptionProof(requestId, abi.encode(clear)));
    }

    // ---------------------------------------------------------------- metadata

    function test_metadata() public view {
        assertEq(ccweth.name(), "ConfiHAND Confidential WETH");
        assertEq(ccweth.symbol(), "ccWETH");
        assertEq(ccweth.decimals(), 6);
        assertEq(ccweth.rate(), 1e12);
        assertEq(ccweth.RATE(), 1e12);
    }

    // ---------------------------------------------------------------- wrap

    function test_wrap_mintsEncryptedBalance() public {
        vm.expectEmit(true, false, false, true, address(ccweth));
        emit CcWETH.Wrapped(alice, 0.5 ether);
        _wrap(alice, 0.5 ether);

        assertEq(_revealBalance(alice, aliceKey), 500_000, "0.5 ccWETH");
        assertEq(decrypt(ccweth.confidentialTotalSupply()), 500_000);
        assertEq(address(ccweth).balance, 0.5 ether);

        // wrap to someone else: adds to their balance
        vm.prank(bob);
        ccweth.wrap{ value: 0.25 ether }(alice);
        assertEq(_revealBalance(alice, aliceKey), 750_000);
    }

    function test_wrap_zeroOrNotMultiple_reverts() public {
        vm.prank(alice);
        vm.expectRevert(CcWETH.ZeroAmount.selector);
        ccweth.wrap{ value: 0 }(alice);

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(CcWETH.NotMultipleOfRate.selector, 1e12 + 1));
        ccweth.wrap{ value: 1e12 + 1 }(alice);

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ERC7984.ERC7984InvalidReceiver.selector, address(0)));
        ccweth.wrap{ value: 1e12 }(address(0));
    }

    function test_plainTransfer_reverts() public {
        vm.prank(alice);
        (bool ok, bytes memory ret) = address(ccweth).call{ value: 1 ether }("");
        assertFalse(ok);
        assertEq(ret, abi.encodeWithSignature("Error(string)", "use wrap"));
        assertEq(address(ccweth).balance, 0);
    }

    // ---------------------------------------------------------------- unwrap

    function test_unwrap_withInputProof_thenFinalize() public {
        _wrap(alice, 1 ether);
        bytes32 id = _unwrapAmount(alice, alice, alice, 400_000);

        assertEq(ccweth.unwrapRequester(id), alice);
        assertEq(euint64.unwrap(ccweth.unwrapAmount(id)), id);
        assertEq(_revealBalance(alice, aliceKey), 600_000, "burnt at request");

        uint256 before = alice.balance;
        vm.expectEmit(true, true, false, true, address(ccweth));
        emit CcWETH.UnwrapFinalized(alice, id, euint64.wrap(id), 400_000);
        this.finalizeAs(id); // bob finalizes: anyone can, the ETH still goes to the receiver

        assertEq(alice.balance - before, 0.4 ether);
        assertEq(address(ccweth).balance, 0.6 ether);
        assertEq(ccweth.unwrapRequester(id), address(0));
    }

    // external hop so vm.prank applies to finalizeUnwrap and not to the decryption helpers
    function finalizeAs(bytes32 id) external {
        uint64 clear = _publicAmount(id);
        bytes memory proof = buildDecryptionProof(id, abi.encode(clear));
        vm.prank(bob);
        ccweth.finalizeUnwrap(id, clear, proof);
    }

    function test_unwrap_emitsUnwrapRequested() public {
        _wrap(alice, 1 ether);
        (externalEuint64 enc, bytes memory proof) = encryptUint64(250_000, alice, address(ccweth));
        vm.expectEmit(true, false, false, false, address(ccweth)); // id unknown before the call
        emit CcWETH.UnwrapRequested(alice, bytes32(0), euint64.wrap(bytes32(0)));
        vm.prank(alice);
        ccweth.unwrap(alice, alice, enc, proof);
    }

    function test_unwrapAll_withBalanceHandle() public {
        _wrap(alice, 0.3 ether);
        euint64 bal = ccweth.confidentialBalanceOf(alice);

        vm.prank(alice);
        bytes32 id = ccweth.unwrap(alice, alice, bal);
        uint256 before = alice.balance;
        assertEq(_finalize(id), 300_000);

        assertEq(alice.balance - before, 0.3 ether);
        assertEq(_revealBalance(alice, aliceKey), 0);
        assertEq(address(ccweth).balance, 0);
    }

    function test_unwrap_handleNotAllowed_reverts() public {
        _wrap(alice, 0.3 ether);
        euint64 bal = ccweth.confidentialBalanceOf(alice);

        vm.prank(eve);
        vm.expectRevert(
            abi.encodeWithSelector(ERC7984.ERC7984UnauthorizedUseOfEncryptedAmount.selector, bal, eve)
        );
        ccweth.unwrap(alice, eve, bal);
    }

    function test_unwrap_zeroReceiver_reverts() public {
        _wrap(alice, 0.3 ether);
        euint64 bal = ccweth.confidentialBalanceOf(alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ERC7984.ERC7984InvalidReceiver.selector, address(0)));
        ccweth.unwrap(alice, address(0), bal);
    }

    function test_finalizeTwice_reverts() public {
        _wrap(alice, 1 ether);
        bytes32 id = _unwrapAmount(alice, alice, alice, 100_000);
        uint64 clear = _finalize(id);

        bytes memory proof = buildDecryptionProof(id, abi.encode(clear));
        vm.expectRevert(abi.encodeWithSelector(CcWETH.InvalidUnwrapRequest.selector, id));
        ccweth.finalizeUnwrap(id, clear, proof);

        // unknown request id
        vm.expectRevert(abi.encodeWithSelector(CcWETH.InvalidUnwrapRequest.selector, bytes32(uint256(1))));
        ccweth.finalizeUnwrap(bytes32(uint256(1)), clear, proof);
    }

    function test_finalize_forgedProof_reverts() public {
        _wrap(alice, 1 ether);
        bytes32 id = _unwrapAmount(alice, alice, alice, 100_000);
        uint64 clear = _publicAmount(id);

        // (buildDecryptionProof signs with the mock KMS key itself, so it cannot build a forgery)
        // the real proof with a different amount
        bytes memory real = buildDecryptionProof(id, abi.encode(clear));
        vm.expectRevert();
        ccweth.finalizeUnwrap(id, clear * 10, real);

        // a proof signed by a key that is not the KMS signer
        vm.expectRevert();
        ccweth.finalizeUnwrap(id, clear, abi.encodePacked(uint8(1), _fakeSignature()));

        // still pending: the real finalize works
        assertEq(ccweth.unwrapRequester(id), alice);
        uint256 before = alice.balance;
        ccweth.finalizeUnwrap(id, clear, real);
        assertEq(alice.balance - before, 0.1 ether);
    }

    function _fakeSignature() internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBAD, keccak256("forged"));
        return abi.encodePacked(r, s, v);
    }

    function test_unwrap_moreThanBalance_burnsZero() public {
        _wrap(alice, 0.1 ether);
        bytes32 id = _unwrapAmount(alice, alice, alice, 200_000); // balance is 100_000

        assertEq(_revealBalance(alice, aliceKey), 100_000, "nothing burnt");
        uint256 before = alice.balance;
        assertEq(_finalize(id), 0);
        assertEq(alice.balance, before, "0 wei sent");
        assertEq(address(ccweth).balance, 0.1 ether);
    }

    function test_operator_canUnwrap_nonOperatorCannot() public {
        _wrap(alice, 1 ether);

        vm.expectRevert(abi.encodeWithSelector(ERC7984.ERC7984UnauthorizedSpender.selector, alice, eve));
        this.unwrapFromAs(eve, alice, 100_000);

        vm.prank(alice);
        ccweth.setOperator(bob, uint48(block.timestamp + 1 days));
        bytes32 id = _unwrapAmount(bob, alice, bob, 100_000);

        uint256 before = bob.balance;
        _finalize(id);
        assertEq(bob.balance - before, 0.1 ether);
        assertEq(_revealBalance(alice, aliceKey), 900_000);

        // expired operator
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert(abi.encodeWithSelector(ERC7984.ERC7984UnauthorizedSpender.selector, alice, bob));
        this.unwrapFromAs(bob, alice, 100_000);
    }

    // external hop: the encryption helper runs first, then the expected revert applies to unwrap only
    function unwrapFromAs(address by, address from, uint64 units) external {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(units, by, address(ccweth));
        vm.prank(by);
        ccweth.unwrap(from, by, enc, proof);
    }

    function test_finalize_receiverRejectsEth_revertsAndCanRetry() public {
        Rejecter rej = new Rejecter();
        _wrap(alice, 1 ether);
        bytes32 id = _unwrapAmount(alice, alice, address(rej), 500_000);
        uint64 clear = _publicAmount(id);
        bytes memory proof = buildDecryptionProof(id, abi.encode(clear));

        vm.expectRevert(abi.encodeWithSelector(CcWETH.EthTransferFailed.selector, address(rej), 0.5 ether));
        ccweth.finalizeUnwrap(id, clear, proof);
        assertEq(ccweth.unwrapRequester(id), address(rej), "request still pending");

        rej.setAccepting(true);
        ccweth.finalizeUnwrap(id, clear, proof);
        assertEq(address(rej).balance, 0.5 ether);
        assertEq(ccweth.unwrapRequester(id), address(0));
    }
}
