// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import { FHE, externalEuint64, euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { ERC7984 } from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

// ccWETH, "ConfiHAND Confidential WETH": native ETH wrapped into an ERC-7984 confidential token.
// Balances and transfers are encrypted (euint64). The amounts wrapped and unwrapped are public.
// 1 ccWETH unit (6 decimals) = RATE wei, so 1 ccWETH = 1 ETH. Deployed once (not a clone): the
// ZamaEthereumConfig constructor runs here.
// Unwrap uses the same signatures and events as OpenZeppelin's IERC7984ERC20Wrapper (no ERC-20 underlying:
// the wrapper sends ETH), so the Zama SDK unwrap hooks can drive it.
contract CcWETH is ERC7984, ZamaEthereumConfig {
    uint256 public constant RATE = 1e12;   // wei per unit: 18 - 6 decimals. Must equal RPSMatch.WRAP_RATE

    mapping(bytes32 unwrapRequestId => address receiver) private _unwrapRequests;

    event Wrapped(address indexed to, uint256 weiAmount);
    event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, euint64 amount);
    event UnwrapFinalized(
        address indexed receiver, bytes32 indexed unwrapRequestId, euint64 encryptedAmount, uint64 cleartextAmount
    );

    error ZeroAmount();
    error NotMultipleOfRate(uint256 weiAmount);
    error TotalSupplyOverflow();
    error InvalidUnwrapRequest(bytes32 unwrapRequestId);
    error EthTransferFailed(address to, uint256 weiAmount);

    constructor() ERC7984("ConfiHAND Confidential WETH", "ccWETH", "") { }

    /// @notice Same value as RATE, under the IERC7984ERC20Wrapper name.
    function rate() public pure returns (uint256) {
        return RATE;
    }

    // ---- wrap ----

    /// @notice Mints msg.value / RATE ccWETH to `to`. msg.value must be a non-zero multiple of RATE:
    /// the caller keeps the dust (RPSMatch sends it to the winner in ETH).
    function wrap(address to) external payable returns (euint64 minted) {
        if (msg.value == 0) revert ZeroAmount();
        if (msg.value % RATE != 0) revert NotMultipleOfRate(msg.value);
        // the encrypted total supply never reverts on overflow (it would mint 0): check the public ETH side.
        // The balance also holds ETH of pending unwraps, so this is an upper bound of the real supply.
        if (address(this).balance / RATE > type(uint64).max) revert TotalSupplyOverflow();

        minted = _mint(to, FHE.asEuint64(uint64(msg.value / RATE)));   // emits ConfidentialTransfer(0, to, handle)
        FHE.allowTransient(minted, msg.sender);
        emit Wrapped(to, msg.value);
    }

    /// @notice Plain ETH transfers are refused: use wrap(to).
    receive() external payable {
        revert("use wrap");
    }

    // ---- unwrap, step 1: burn and request the public decryption of the burnt amount ----

    /// @notice Unwraps an amount encrypted for this contract by msg.sender. Burns 0 if the balance is too low.
    function unwrap(address from, address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (bytes32)
    {
        return _unwrap(from, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    /// @notice Unwraps a handle msg.sender may use, e.g. their own balance handle ("withdraw all").
    function unwrap(address from, address to, euint64 amount) external returns (bytes32) {
        require(FHE.isAllowed(amount, msg.sender), ERC7984UnauthorizedUseOfEncryptedAmount(amount, msg.sender));
        return _unwrap(from, to, amount);
    }

    function _unwrap(address from, address to, euint64 amount) internal returns (bytes32 unwrapRequestId) {
        require(to != address(0), ERC7984InvalidReceiver(to));
        require(from == msg.sender || isOperator(from, msg.sender), ERC7984UnauthorizedSpender(from, msg.sender));

        euint64 burnt = _burn(from, amount);   // FHE never reverts on balance: burns 0 if too low
        FHE.makePubliclyDecryptable(burnt);

        // the burnt-amount handle is fresh for every burn: it is the request id
        unwrapRequestId = euint64.unwrap(burnt);
        assert(_unwrapRequests[unwrapRequestId] == address(0));
        _unwrapRequests[unwrapRequestId] = to;
        emit UnwrapRequested(to, unwrapRequestId, burnt);
    }

    // ---- unwrap, step 2: anyone sends the KMS-signed cleartext, the ETH goes to the receiver ----

    /// @notice Sends cleartextAmount * RATE wei to the request's receiver. If that send fails the whole call
    /// reverts and the request stays pending (retry possible).
    function finalizeUnwrap(bytes32 unwrapRequestId, uint64 cleartextAmount, bytes calldata decryptionProof)
        external
    {
        address to = _unwrapRequests[unwrapRequestId];
        if (to == address(0)) revert InvalidUnwrapRequest(unwrapRequestId);
        delete _unwrapRequests[unwrapRequestId];   // before any external call

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = unwrapRequestId;
        FHE.checkSignatures(handles, abi.encode(cleartextAmount), decryptionProof);   // reverts if forged

        uint256 weiAmount = uint256(cleartextAmount) * RATE;
        (bool ok,) = to.call{ value: weiAmount }("");
        if (!ok) revert EthTransferFailed(to, weiAmount);

        emit UnwrapFinalized(to, unwrapRequestId, euint64.wrap(unwrapRequestId), cleartextAmount);
    }

    /// @notice Receiver of a pending unwrap request, address(0) if none (unknown or already finalized).
    function unwrapRequester(bytes32 unwrapRequestId) external view returns (address) {
        return _unwrapRequests[unwrapRequestId];
    }

    /// @notice Encrypted amount of an unwrap request (the request id is its handle).
    function unwrapAmount(bytes32 unwrapRequestId) external pure returns (euint64) {
        return euint64.wrap(unwrapRequestId);
    }
}
