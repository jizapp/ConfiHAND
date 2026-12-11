# ConfiHAND smart contracts

Generated from the design doc (final version, 2026-12-02). Code is unchanged from the doc except for the SPDX/pragma headers and putting `submitMove` and `resolveRound` (separate snippets in the doc) inside `RPSMatch`.

## Files
- `src/IRPSFactory.sol`: shared Mode enum (`Enjoy`, `Friction`) and `treasury()`. Solo is not a mode: `playerB == address(0)`
- `src/RPSFactory.sol`: factory, fees, admin, `createMatch` (EIP-1167 clones)
- `src/RPSMatch.sol`: one clone per match (moves, resolveRound, rewards, refunds)
- `test/RPSMatch.t.sol`: local tests (forge-fhevm)
- `script/Deploy.s.sol`: deployment script (reads `.env`)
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

       forge test --match-path test/RPSMatch.t.sol -vv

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

## Build check
Compiled with `forge build`: solc 0.8.27 (optimizer 800 runs, evmVersion cancun), @fhevm/solidity 0.11.1, @openzeppelin/contracts 5.1.0, @openzeppelin/confidential-contracts 0.4.0. No compiler errors.
Runtime size (`forge build --sizes`): RPSFactory 5,145 bytes, RPSMatch 12,828 bytes (limit 24,576).

Compile checks from the doc:
- `FHE.toBytes32(euint8)` exists in 0.11.1, so no `euint8.unwrap` needed.
- The public `treasury` variable implements `IRPSFactory.treasury()` without `override` (not required for interface functions since Solidity 0.8.8).

## Deploy

Deployment uses the Foundry script `script/Deploy.s.sol`.

### 1. Configure `.env`

    cp .env.example .env

Then fill in `.env`:

| Variable | Required | Meaning |
|---|---|---|
| `NETWORK` | yes | Label of the selected chain: `sepolia` or `local` |
| `CHAIN_ID` | yes | `11155111` (Sepolia), `31337` (local anvil) or `1` (mainnet). The script stops if the RPC is on another chain |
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

Only chains known to `ZamaConfig` are accepted: 1, 11155111, 31337. `.env` is git-ignored: never commit it.

### 2. Run the deploy

Forge reads `.env` by itself inside the script. Load it in the shell too, so `$RPC_URL` and `$ETHERSCAN_API_KEY` work in the commands:

    source .env

Simulate first (nothing is sent to the chain):

    forge script script/Deploy.s.sol:Deploy --rpc-url $RPC_URL

Deploy without contract verification (default):

    forge script script/Deploy.s.sol:Deploy --rpc-url $RPC_URL --broadcast

Deploy and verify the contracts on Etherscan (needs `ETHERSCAN_API_KEY`; not possible on a local chain):

    forge script script/Deploy.s.sol:Deploy --rpc-url $RPC_URL --broadcast --verify --etherscan-api-key $ETHERSCAN_API_KEY

The script, in order:
1. checks `.env` (`MAX_ROUNDS` > 0) and that `RPC_URL` is on `CHAIN_ID`
2. deploys `RPSFactory(TREASURY_ADDRESS)`
3. deploys `RPSMatch(factory)` as the template and calls `factory.setTemplate(template)`
4. calls `setFees` / `setMaxRounds` only if `.env` differs from the constructor defaults
5. calls `transferOwnership(OWNER_ADDRESS)` if set (last step: the deployer loses admin rights)
6. prints the addresses, and a warning if the factory is not active (zero treasury)

### 3. After the deploy

Copy the two printed lines into `.env`:

    FACTORY_ADDRESS=0x...
    TEMPLATE_ADDRESS=0x...

If `TREASURY_ADDRESS` was the zero address, activate the factory from the owner account (after `source .env` again, so `$FACTORY_ADDRESS` is set):

    cast send $FACTORY_ADDRESS "setTreasury(address)" <TREASURY> --rpc-url $RPC_URL --private-key $DEPLOYER_PRIVATE_KEY
    cast call $FACTORY_ADDRESS "isActive()(bool)" --rpc-url $RPC_URL    # true

The transactions are saved in `broadcast/Deploy.s.sol/<chainId>/run-latest.json`.

To verify later a deployment made without `--verify`:

    forge verify-contract <FACTORY_ADDRESS> src/RPSFactory.sol:RPSFactory --chain sepolia \
      --constructor-args $(cast abi-encode "constructor(address)" <TREASURY_ADDRESS>) --etherscan-api-key $ETHERSCAN_API_KEY
    forge verify-contract <TEMPLATE_ADDRESS> src/RPSMatch.sol:RPSMatch --chain sepolia \
      --constructor-args $(cast abi-encode "constructor(address)" <FACTORY_ADDRESS>) --etherscan-api-key $ETHERSCAN_API_KEY

### Local deploy (anvil)

    anvil                    # in another terminal
    # .env: NETWORK=local, CHAIN_ID=31337, RPC_URL=http://localhost:8545,
    #       DEPLOYER_PRIVATE_KEY = one of the keys anvil prints
    source .env
    forge script script/Deploy.s.sol:Deploy --rpc-url $RPC_URL --broadcast

A plain anvil chain has no FHEVM contracts: deploying and creating matches works, but encrypted moves need the FHEVM host contracts (see `dependencies/forge-fhevm-eba2324/deploy-local.sh`).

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
