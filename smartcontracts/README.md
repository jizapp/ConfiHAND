# ConfiHAND smart contracts

ConfiHAND is a game of Rock, Paper, Scissors played on the blockchain, where your move stays secret until both players have played.

The moves are encrypted with [Zama FHEVM](https://docs.zama.ai/protocol) (fully homomorphic encryption). Nobody, not even the other player or someone reading the blockchain, can see your move before the round is resolved. Only then are both moves revealed and the round scored.

## How a match works

1. Someone creates a match and chooses two players, the number of round wins needed (for example 3) and the time limits.
2. Both players accept the match.
3. Each round, both players send an encrypted move: rock, paper or scissors.
4. When both moves are in, they are decrypted and the round is scored. A draw does not count.
5. The first player to reach the number of wins needed wins the match.

If a player does not move in time after the other has played, they lose the match. Sending a move that is not rock, paper or scissors also loses the match. If the match runs out of time, it is cancelled and everyone who put money in can get it back.

## Match types

- **Enjoy**: just for fun. Only a small creation fee is paid.
- **Friction**: there is a prize pool in ETH. The winner takes the pool, minus a small fee (5% by default).
- **Solo**: play against the blockchain. The contract draws its own secret random move each round. Works in Enjoy and Friction mode. If the blockchain wins a Friction match, the people who funded the pool get their money back.

## Private prizes (ccWETH)

A Friction winner can take the prize in two ways:

- as plain ETH, or
- as **ccWETH**, a confidential token that holds ETH. The balance and later transfers of ccWETH are encrypted, so others cannot see how much you hold. You can turn ccWETH back into ETH at any time.

## The contracts

| Contract | What it does |
|---|---|
| `RPSFactory` | Creates the matches, collects the fees, holds the settings |
| `RPSMatch` | One copy per match: moves, scoring, prizes and refunds |
| `CcWETH` | The confidential ETH token used for private prizes |

The code is in [`src/`](src/), the tests in [`test/`](test/), and the deployment scripts in [`script/`](script/).

## Quick start

You need [Foundry](https://book.getfoundry.sh/getting-started/installation) and `git`.

    forge soldeer install    # download the libraries
    forge build              # compile
    forge test -vv           # run the tests

## More details

For developers: setup, the full list of tests, deployment to Sepolia or a local chain, and the scripts to create and play a test match are in the [technical README](README-TECHNICAL.md).
