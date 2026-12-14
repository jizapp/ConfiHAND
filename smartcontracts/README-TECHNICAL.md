# ConfiHAND smart contracts: technical README

Generated from the design doc (final version, 2026-12-02). Code is unchanged from the doc except for the SPDX/pragma headers and putting `submitMove` and `resolveRound` (separate snippets in the doc) inside `RPSMatch`.

## Files
- `src/IRPSFactory.sol`: shared Mode enum (`Enjoy`, `Friction`) and `treasury()`. Solo is not a mode: `playerB == address(0)`
- `src/RPSFactory.sol`: factory, fees, admin, `createMatch` (EIP-1167 clones)
- `src/RPSMatch.sol`: one clone per match (moves, resolveRound, rewards, refunds); v2 adds the confidential claim (`claimRewardsConfidential`)
- `src/CcWETH.sol`: ccWETH, "ConfiHAND Confidential WETH": ERC-7984 confidential token wrapping native ETH (prize of the confidential claim)
- `src/IPrizeWrapper.sol`: `wrap(address to) payable`, what `RPSMatch` needs from the prize wrapper
- `test/RPSMatch.t.sol`, `test/CcWETH.t.sol`: local tests (forge-fhevm); `test/mocks/`: test helpers
- `script/DeployAll.s.sol`: full fresh deployment: CcWETH + factory + template (reads `.env`)
- `script/Deploy.s.sol`: factory + template only, optional prize wrapper (reads `.env`)
- `script/DeployCcWETH.s.sol`: adds CcWETH + a v2 template to an existing factory (reads `.env`)
- `script/CreateMatch.s.sol`: testing script: creates a match (two players or Solo), then the players accept
- `client/`: TypeScript testing client (Zama SDK): plays encrypted moves and resolves rounds on the match in `MATCH_ADDRESS` (two players or Solo)
- `.env.example`: configuration template (chain, treasury, fees); copy it to `.env`

## Setup with Foundry

Requirements: [Foundry](https://book.getfoundry.sh/getting-started/installation) (`forge`) and `git`.

1. Install the libraries. They are managed by Soldeer: listed in `foundry.toml` under `[dependencies]`, versions pinned in `soldeer.lock`, downloaded into `dependencies/`.

       forge soldeer install

   forge-fhevm and the OpenZeppelin confidential contracts are fetched from GitHub at a fixed commit, so `git` must be installed.
   No `forge install` or `git submodule update` is needed: forge-std comes from Soldeer too.

2. Keep `remappings.txt` as it is. It includes `@fhevm/host-contracts/=dependencies/forge-fhevm-eba2324/src/fhevm-host/`, which forge-fhevm needs to compile.

3. Build:

       forge build

4. Run the tests:

   All tests (44: `test/RPSMatch.t.sol` + `test/CcWETH.t.sol`):

       forge test -vv

   Match tests only (30: the game, plus the confidential claim and the end-to-end ccWETH test):

       forge test --match-path test/RPSMatch.t.sol -vv

   ccWETH token tests only (14: wrap, unwrap, finalize):

       forge test --match-path test/CcWETH.t.sol -vv

   One test by name:

       forge test --match-test test_e2e_confidentialClaim_decryptAndUnwrapAll -vv

   The tests use [forge-fhevm](https://github.com/zama-ai/forge-fhevm): it deploys the real FHEVM host contracts on the local chain (id 31337), so moves are encrypted, submitted, publicly decrypted and resolved as on-chain.

To reinstall the libraries from scratch:

    rm -rf dependencies && forge soldeer install

## Tests (`test/RPSMatch.t.sol`)
All matches need 3 wins.
- `test_createMatch_threeWinsNeeded`: settings stored, state `Open`, creation fee paid to the treasury, clone cannot be initialized again
- `test_bothAccept_startsRoundOne`: both players accept, match `Active`, round 1 opens at `matchStartTime`
- `test_playerA_winsThreeStraight`: A wins 3 rounds, match `Finished`
- `test_fullMatch_withDraws_playerBWins`: 7 rounds with 2 draws, B wins 3-2
- `test_friction_winnerClaimsPoolMinusFee`: 1 ETH prize pool, winner gets it minus the 5% fee
- `test_invalidMove_losesMatch`: a move above 2 loses the match
- `test_twoPlayers_checksStillApply`: "same player twice" and the move timeout range still apply outside Solo
- `test_acceptTimeout_minimumThirtySeconds`: 29 s accept timeout reverts, 30 s works, round 1 can open 30 s after creation

Solo (`playerB == address(0)`, the blockchain plays B):
- `test_solo_zeroPlayerA_reverts`: zero `playerA` reverts "invalid player", also when both players are zero
- `test_solo_createdByPlayerA_activeAtOnce`: out-of-range `moveTimeout` accepted and stored as 0, `acceptedB` true, match `Active` at creation
- `test_solo_createdByOther_needsAccept`: match `Open` until playerA accepts; anyone else gets "not a player"
- `test_solo_enjoy_requiresExactFee`: Enjoy Solo still takes exactly the creation fee
- `test_solo_move_drawsRandomMove`: real (unmocked) randomness: both `MoveSubmitted` events (player, then `address(0)`), the blockchain's move is 0..2, only the contract has ACL access to it, both moves publicly decryptable
- `test_solo_mockedRand_isReducedModThree`: mocked draw 65534 becomes move 2 (`FHE.rem(..., 3)`)
- `test_solo_onlyPlayerACanMove`: anyone else gets "not a player"
- `test_solo_noMoveTimeout`: `claimTimeout` reverts "no timeout in Solo"; a move just before `matchEndTime` is accepted
- `test_solo_friction_playerWins_claimRewards`: 5 rounds with a draw, alice wins 3-1, gets the pool minus the fee; `claimRefund` reverts
- `test_solo_blockchainWins_sponsorsRefunded`: blockchain wins 3-0, `winner == address(0)`, `claimRewards` reverts for everyone, creator and a second sponsor get full refunds, no fee
- `test_solo_invalidMove_blockchainWins`: a move above 2 from playerA: the blockchain wins
- `test_solo_expired_cancelAndRefund`: a move after `matchEndTime` reverts, `cancelExpired` then refund
- `test_solo_stuckReveal_expires`: reveal not resolved before `matchEndTime`: `resolveRound` reverts, `cancelExpired` works

The Solo tests mock `FHE.randEuint16()` with `vm.mockCall` on the executor's `fheRand`, so the blockchain's move is known in advance.
The mocked handle is a trivial encryption made by `MockRandSource` (in the test file) and granted to the match. The match still runs `FHE.rem` and the cast, and the plaintext database tracks the value.

Confidential claim (RPSMatch v2, template deployed with the CcWETH address):
- `test_claimConfidential_wrapsWinnerShare`: winner share minted as ccWETH, fee in ETH to the treasury, `Wrapped` and `RewardsClaimed(..., true)` emitted; non-winner gets "not winner"; a second claim of either kind gets "no rewards"
- `test_claimRewards_unchanged_emitsEvent`: plain ETH claim as before, emits `RewardsClaimed(..., false)`; a confidential claim afterwards gets "no rewards"
- `test_claimConfidential_dustPaidInEth`: the part below 1e12 wei goes to the winner in ETH, only the multiple is wrapped
- `test_claimConfidential_treasuryRejects_feeOwed`: treasury rejects the fee: the claim still works, the fee goes to `feeOwed`, then `sweepFee`
- `test_claimConfidential_wrapperFails_revertsAll`: broken wrapper: the whole claim reverts, pool intact, `claimRewards` still works
- `test_claimConfidential_off_whenNoWrapper`: template with wrapper 0: "confidential claim off", `claimRewards` works
- `test_prizeWrapper_frozenPerTemplate`: `WRAP_RATE == ccWETH.rate()`; clones read `prizeWrapper` from their template, existing matches keep theirs after `setTemplate`
- `test_claimConfidential_enjoy_noRewards`: Enjoy winner gets "no rewards"
- `test_e2e_confidentialClaim_decryptAndUnwrapAll`: 0.01 ETH Friction match, confidential claim, the winner user-decrypts 0.0095 ccWETH, unwraps the balance handle, finalize sends 0.0095 ETH back

## Tests (`test/CcWETH.t.sol`)
- `test_metadata`: name, symbol `ccWETH`, 6 decimals, rate 1e12
- `test_wrap_mintsEncryptedBalance`: wrap mints the right encrypted balance (user decryption) and total supply; wrap to another address
- `test_wrap_zeroOrNotMultiple_reverts`: `ZeroAmount`, `NotMultipleOfRate`, zero receiver
- `test_plainTransfer_reverts`: plain ETH transfer reverts "use wrap"
- `test_unwrap_withInputProof_thenFinalize`: encrypted amount unwrapped, burnt at request, anyone finalizes, ETH to the receiver, `UnwrapFinalized` emitted
- `test_unwrap_emitsUnwrapRequested`: `UnwrapRequested` with the receiver
- `test_unwrapAll_withBalanceHandle`: "withdraw all" with the balance handle
- `test_unwrap_handleNotAllowed_reverts`: someone else's balance handle cannot be used
- `test_unwrap_zeroReceiver_reverts`: receiver 0 reverts
- `test_finalizeTwice_reverts`: second finalize and unknown request id: `InvalidUnwrapRequest`
- `test_finalize_forgedProof_reverts`: valid proof with another amount, and a non-KMS signature, both revert; the request stays pending
- `test_unwrap_moreThanBalance_burnsZero`: burns 0, finalize sends 0 wei
- `test_operator_canUnwrap_nonOperatorCannot`: operator unwraps for the holder; non-operator and expired operator revert
- `test_finalize_receiverRejectsEth_revertsAndCanRetry`: receiver rejects ETH: finalize reverts, request kept, retry works

## Build check
Compiled with `forge build`: solc 0.8.27 (optimizer 800 runs, evmVersion cancun), @fhevm/solidity 0.11.1, @openzeppelin/contracts 5.1.0, @openzeppelin/confidential-contracts 0.4.0. No compiler errors.
Runtime size (`forge build --sizes`): RPSFactory 5,078 bytes, RPSMatch v2 14,511 bytes, CcWETH 9,824 bytes (limit 24,576).

Compile checks from the doc:
- `FHE.toBytes32(euint8)` exists in 0.11.1, so no `euint8.unwrap` needed.
- The public `treasury` variable implements `IRPSFactory.treasury()` without `override` (not required for interface functions since Solidity 0.8.8).

## Deploy

A full deployment uses the Foundry script `script/DeployAll.s.sol`. Every contract is new: nothing from an older deployment is reused, and matches of an older factory are not shown by a frontend pointed at the new one.

### 1. Configure `.env`

    cp .env.example .env

Then fill in `.env`:

| Variable | Required | Meaning |
|---|---|---|
| `NETWORK` | yes | Label of the selected chain: `sepolia` or `local` |
| `CHAIN_ID` | yes | `11155111` (Sepolia) or `31337` (local anvil). The script stops if the RPC is on another chain |
| `RPC_URL` | yes | RPC endpoint of that chain |
| `DEPLOYER_PRIVATE_KEY` | yes | Account that pays the gas and becomes the factory owner |
| `TREASURY_ADDRESS` | yes | Receives the creation fees and Friction fees. Default `0x000…000` (zero address): the factory deploys but stays inactive until the owner calls `setTreasury` |
| `OWNER_ADDRESS` | no | If set, ownership is transferred to it at the end of the deploy |
| `CREATION_FEE_WEI` | no | Default `1000000000000000` (0.001 ETH), max 0.01 ETH |
| `FRICTION_FEE_BPS` | no | Default `500` (5%), max `1000` (10%) |
| `MAX_ROUNDS` | no | Default `25` |
| `ETHERSCAN_API_KEY` | only with `--verify` | Etherscan API key |
| `PLAYER1_ADDRESS` | no (testing) | Test player 1, used as `playerA` in `createMatch`. Not used by the deploy |
| `PLAYER2_ADDRESS` | no (testing) | Test player 2, used as `playerB`; must differ from player 1. Not used by the deploy |
| `PLAYER1_PRIVATE_KEY` | no (testing) | Key of player 1: signs `accept()` and `submitMove()`. Test wallets only |
| `PLAYER2_PRIVATE_KEY` | no (testing) | Key of player 2: signs `accept()` and `submitMove()`. Test wallets only |

`DeployAll` accepts only 11155111 and 31337. Mainnet (1) is refused: there the prize token must be Zama's cWETH behind an adapter, not ccWETH (see the confidential claim spec, section A.5). `.env` is git-ignored: never commit it.

### 2. Run the deploy

Forge reads `.env` by itself inside the script. Load it in the shell too, so `$RPC_URL` and `$ETHERSCAN_API_KEY` work in the commands:

    source .env

Simulate first (nothing is sent to the chain):

    forge script script/DeployAll.s.sol:DeployAll --rpc-url $RPC_URL

Deploy without contract verification (default):

    forge script script/DeployAll.s.sol:DeployAll --rpc-url $RPC_URL --broadcast

Deploy and verify the contracts on Etherscan (needs `ETHERSCAN_API_KEY`; not possible on a local chain; verification publishes the source code):

    forge script script/DeployAll.s.sol:DeployAll --rpc-url $RPC_URL --broadcast --verify --etherscan-api-key $ETHERSCAN_API_KEY

> **Note: add `--slow` if the deployer is a smart account (EIP-7702).** If the deployer address was upgraded to a smart account (e.g. MetaMask "smart account"; `cast code <DEPLOYER> --rpc-url $RPC_URL` starts with `0xef0100`), Sepolia nodes accept only one pending transaction at a time for it. Without `--slow`, forge sends the transactions back to back and the node rejects the next ones with `in-flight transaction limit reached for delegated accounts`. `--slow` waits for each transaction to be mined before sending the next:
>
>     forge script script/DeployAll.s.sol:DeployAll --rpc-url $RPC_URL --broadcast --slow
>
> If a deploy already stopped on this error, finish it without redeploying what was already mined: `--resume` sends only the transactions not yet sent, from `broadcast/DeployAll.s.sol/<chainId>/run-latest.json`:
>
>     forge script script/DeployAll.s.sol:DeployAll --rpc-url $RPC_URL --broadcast --resume --slow

The script, in order:
1. checks `.env` (chain, `MAX_ROUNDS` > 0, fee caps) and that `RPC_URL` is on `CHAIN_ID`, before sending anything
2. deploys `CcWETH` (no constructor arguments)
3. deploys `RPSFactory(TREASURY_ADDRESS)`
4. deploys `RPSMatch(factory, ccWETH)` as the template and calls `factory.setTemplate(template)`
5. calls `setFees` / `setMaxRounds` only if `.env` differs from the constructor defaults
6. calls `transferOwnership(OWNER_ADDRESS)` if set (last step: the deployer loses admin rights)
7. checks the template points to ccWETH with the same rate, then prints the addresses for `.env` and the frontend, and a warning if the factory is not active (zero treasury)

### 3. After the deploy

Copy the printed lines into `smartcontracts/.env`:

    FACTORY_ADDRESS=0x...
    TEMPLATE_ADDRESS=0x...
    CCWETH_ADDRESS=0x...

and into `frontend/.env.local` (replace the old values):

    NEXT_PUBLIC_FACTORY_ADDRESS=0x...
    NEXT_PUBLIC_FACTORY_DEPLOY_BLOCK=...     # block read before the deploy: safe first block for the MatchCreated scan
    NEXT_PUBLIC_CCWETH_ADDRESS=0x...
    NEXT_PUBLIC_MATCH_TEMPLATES=0x...        # only the new template: the old factory is no longer used

If `TREASURY_ADDRESS` was the zero address, activate the factory from the owner account (after `source .env` again, so `$FACTORY_ADDRESS` is set):

    cast send $FACTORY_ADDRESS "setTreasury(address)" <TREASURY> --rpc-url $RPC_URL --private-key $DEPLOYER_PRIVATE_KEY
    cast call $FACTORY_ADDRESS "isActive()(bool)" --rpc-url $RPC_URL    # true

The transactions are saved in `broadcast/DeployAll.s.sol/<chainId>/run-latest.json`.

To verify later a deployment made without `--verify`:

    forge verify-contract <CCWETH_ADDRESS> src/CcWETH.sol:CcWETH --chain sepolia --etherscan-api-key $ETHERSCAN_API_KEY
    forge verify-contract <FACTORY_ADDRESS> src/RPSFactory.sol:RPSFactory --chain sepolia \
      --constructor-args $(cast abi-encode "constructor(address)" <TREASURY_ADDRESS>) --etherscan-api-key $ETHERSCAN_API_KEY
    forge verify-contract <TEMPLATE_ADDRESS> src/RPSMatch.sol:RPSMatch --chain sepolia \
      --constructor-args $(cast abi-encode "constructor(address,address)" <FACTORY_ADDRESS> <CCWETH_ADDRESS>) --etherscan-api-key $ETHERSCAN_API_KEY

### Confidential prize claim (ccWETH)

`RPSMatch` v2 adds `claimRewardsConfidential()`: the winner's share is wrapped into **ccWETH** (`src/CcWETH.sol`, "ConfiHAND Confidential WETH", ERC-7984, 6 decimals, 1 unit = 1e12 wei) and minted to the winner; the fee is still paid in ETH; dust below 1e12 wei goes to the winner in ETH. `claimRewards()` (plain ETH) is unchanged. The amount claimed stays public; the ccWETH balance and later transfers are encrypted. The wrapper address is an immutable constructor argument of the template (`RPSMatch(factory, prizeWrapper)`, `address(0)` = option off), so it is frozen per template.

### Other deploy scripts

- `script/Deploy.s.sol`: factory + template only, no CcWETH. The template gets `PRIZE_WRAPPER_ADDRESS` from `.env` (empty = confidential claim off). Same commands as above with `script/Deploy.s.sol:Deploy`.
- `script/DeployCcWETH.s.sol`: keeps an existing factory (`FACTORY_ADDRESS`, `DEPLOYER_PRIVATE_KEY` must be its owner): deploys `CcWETH` (or reuses `CCWETH_ADDRESS` if set), deploys `RPSMatch(FACTORY_ADDRESS, ccWETH)`, calls `factory.setTemplate`. Existing matches keep their old code; the frontend then needs both templates in `NEXT_PUBLIC_MATCH_TEMPLATES` (printed by the script). Commands: `forge script script/DeployCcWETH.s.sol:DeployCcWETH --rpc-url $RPC_URL` (simulate), then add `--broadcast`.

### Local deploy (anvil)

    anvil                    # in another terminal
    # .env: NETWORK=local, CHAIN_ID=31337, RPC_URL=http://localhost:8545,
    #       DEPLOYER_PRIVATE_KEY = one of the keys anvil prints
    source .env
    forge script script/DeployAll.s.sol:DeployAll --rpc-url $RPC_URL --broadcast

A plain anvil chain has no FHEVM contracts: deploying and creating matches works, but encrypted moves, ccWETH wrap/unwrap and the confidential claim need the FHEVM host contracts (see `dependencies/forge-fhevm-eba2324/deploy-local.sh`).

## Test match (create + accept)

`script/CreateMatch.s.sol` uses the deployed factory to create a match, then both players accept, so the match is `Active` at the end.
The creator is `DEPLOYER_PRIVATE_KEY`, player 1 (`playerA`) is `PLAYER1_*`, and player 2 (`playerB`) is `PLAYER2_*`.
With `MATCH_SOLO=true`, `playerB` is `address(0)` (the blockchain) and `PLAYER2_*` is not read.

Needed in `.env`: `FACTORY_ADDRESS`, `DEPLOYER_PRIVATE_KEY`, `PLAYER1_ADDRESS`, `PLAYER1_PRIVATE_KEY`, `PLAYER2_ADDRESS`, `PLAYER2_PRIVATE_KEY` (not for Solo).
The creator and both player wallets need ETH for gas. The creator also pays the creation fee, plus `MATCH_SEED_WEI` in Friction mode.

Match settings (`.env`, section "Test match"):

| Variable | Default | Meaning |
|---|---|---|
| `MATCH_MODE` | `0` | `0` Enjoy, `1` Friction |
| `MATCH_SOLO` | `false` | `true`: Solo, the blockchain plays B (works with both modes) |
| `MATCH_WINS_NEEDED` | `3` | Round wins needed to win the match |
| `MATCH_MOVE_TIMEOUT` | `600` | Seconds to answer after the first move of a round (300 to 86400). Ignored in Solo (stored as 0) |
| `MATCH_ACCEPT_TIMEOUT` | `600` | Seconds the players have to accept (30 to 604800). `30` = round 1 opens about one minute after creation |
| `MATCH_DURATION` | `86400` | Seconds from round 1 opening to the match end time |
| `MATCH_SEED_WEI` | `0` | Friction only: prize pool from the creator (0 or at least 0.001 ETH) |

Commands:

    source .env
    forge script script/CreateMatch.s.sol:CreateMatch --rpc-url $RPC_URL               # simulate
    forge script script/CreateMatch.s.sol:CreateMatch --rpc-url $RPC_URL --broadcast   # send

This sends up to 3 transactions: `createMatch` (creator), `accept` (player 1), `accept` (player 2).
If the creator is also a player, their accept is skipped because they have already accepted.
In Solo there is no player 2 accept: if the creator is player 1, `createMatch` is the only transaction and the match is `Active` at once.
Before sending, the script checks that the factory is active, that each private key matches its address, and that the players have ETH.

Copy the printed `MATCH_ADDRESS=0x...` line into `.env`. Round 1 opens at `matchStartTime`, which is the accept timeout plus 30 seconds after creation (about one minute with `MATCH_ACCEPT_TIMEOUT=30`).
Check the match:

    cast call $MATCH_ADDRESS "state()(uint8)" --rpc-url $RPC_URL    # 1 = Active
    cast call $MATCH_ADDRESS "round()(uint16)" --rpc-url $RPC_URL   # 1

To play moves, see the next section.

## Test moves (TypeScript client)

`client/src/match.ts` plays the match in `MATCH_ADDRESS` on Sepolia with the Zama SDK (`@zama-fhe/sdk` 3.9.1 and viem).
Each move is encrypted for the match contract and for the player who sends it. After both moves are in, the relayer decrypts them with a KMS proof and the script calls `resolveRound`.
It reads `playerB` on-chain to know the kind of match: `address(0)` means Solo, where only player 1 moves and the contract draws the blockchain's encrypted move in the same transaction.

Requirements: Node.js 22 or later. Install once:

    cd client
    npm install

It reads `smartcontracts/.env`: `RPC_URL`, `CHAIN_ID` (must be 11155111), `MATCH_ADDRESS`, `PLAYER1_*`, `PLAYER2_*` (not needed for Solo), and optionally `RELAYER_API_KEY`.
Values in the `.env` file take priority over variables already exported in the shell.

Commands (run from `client/`):

    npm run match -- status                  # state, round, score, who moved, deadlines
    npm run match -- move 1 rock             # player 1 submits an encrypted move
    npm run match -- move 2 paper            # player 2 submits an encrypted move
    npm run match -- resolve                 # decrypt both moves and score the round
    npm run match -- round rock paper        # move 1 + move 2 + resolve, in one command
    npm run match -- round rock              # Solo: move 1 (the blockchain draws in the same tx) + resolve
    npm run match -- auto                    # random rounds until the match is Finished or Cancelled

Moves: `rock`, `paper`, `scissors` (or `0`, `1`, `2`). Any other number up to 255 is an invalid move and loses the match, which is useful to test that rule.

Notes:
- Before round 1 opens (`matchStartTime`), `move` waits and prints a countdown.
- `resolve` retries the decryption every 15 s, up to 20 times, because the encrypted moves are computed a short time after the transaction.
- Player 1 pays the gas for `resolveRound`, but anyone can call it.
- Each move costs gas for that player, and each round costs 3 transactions: 2 moves and 1 resolve (Solo: 2, player 1's move and the resolve).
- Solo: `move 2` is refused, `status` shows "the blockchain" for B and no round deadline, and a blockchain win (`winner = address(0)`) reminds sponsors to call `claimRefund()`.
- After each `submitMove` the script checks the transaction's events. In Solo, the player's `MoveSubmitted`, the blockchain's `MoveSubmitted` (from `address(0)`) and `RoundReady` must all be in the same transaction; otherwise it stops with an error.
- `npm run typecheck` checks the TypeScript.
- `npm test` runs the unit tests in `src/game.test.ts` (no network). They cover the game logic in `src/game.ts` for two-player and Solo matches: which moves are allowed, the `round` arguments, the expected events of a move, and the labels.

Not done yet: the Sepolia smoke test that Zama accepts clone contracts, and tests for timeouts, cancels and refunds.
