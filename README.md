# ConfiHAND

**Rock, Paper, Scissors… shoot!**
Now try it onchain with ConfiHAND, the confidential hand of the game.

### ▶ [Play now at confihand.com](https://confihand.com)

Challenge a friend or the blockchain itself, for free: connect a wallet such as MetaMask on the Sepolia test network, get test ETH from a Sepolia faucet, and play your first secret move in a minute.

Rock, Paper, Scissors on the blockchain, where your move stays secret until both players have played.

In a normal on-chain game, everything sent to the blockchain is public: the second player could see the first player's move and pick the winning answer. ConfiHAND solves this with [Zama FHEVM](https://docs.zama.ai/protocol) (fully homomorphic encryption). Each move is encrypted in the player's browser and stays encrypted on-chain. When both moves are in, they are revealed together and the round is scored.

ConfiHAND also uses **Zama's on-chain encrypted randomness** to let you play **Solo against the blockchain**. Each round, the contract draws a random move that is encrypted as soon as it is created: nobody can see or predict it, not even the contract owner, until it is revealed with yours.

The winner of a match with a prize can claim the reward as plain ETH or as **ccWETH**, a confidential token (**ERC-7984**) whose balance only its holder can see. ccWETH is a test token we created on Sepolia for testing; on mainnet it can be replaced by Zama's official cWETH.

The app also has a **Wallet** page, where you can reveal your ccWETH balance (only you can decrypt it) and withdraw it back to ETH.

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. It runs on the Sepolia test network. Use at your own risk.

## How to play

1. Create a match: against a friend, or **Solo** against the blockchain, which draws its own secret random move.
2. Choose a mode: **Enjoy** (just for fun) or **Friction** (a prize pool in ETH, funded by sponsors, for the winner; see [Game modes](#game-modes)).
3. Each round, pick rock, paper or scissors. Both moves are revealed together.
4. The first player to reach the number of wins needed (for example 3) wins the match.
5. In Friction, the winner claims the prize as plain ETH or as **ccWETH**, a private token: only its holder can see the balance, and it can be turned back into ETH at any time.

If a player stops playing, they lose the match. If a match runs out of time, it is cancelled and everyone who put money in gets it back.

## Game modes

- **Enjoy**: a friendly match, just for fun. There is no prize, only a small creation fee.
- **Friction**: a competition with a prize pool in ETH, built by **sponsors**.
  - Anyone can sponsor a match: the creator, a friend, a community or a brand that wants to organize a competition. Each sponsor adds ETH to the prize pool (at least 0.001 ETH, up to 50 sponsors per match).
  - Sponsors can add to the pool at creation or later, until the match is over.
  - The winner takes the whole pool, minus a small fee (5% by default).
  - If there is no winner (the match is cancelled, or the blockchain wins a Solo match), each sponsor gets their full contribution back, with no fee.

## Project structure

| Folder | What it contains |
|---|---|
| [`smartcontracts/`](smartcontracts/) | The Solidity contracts (match factory, match, ccWETH token), their tests and deployment scripts. Built with Foundry. |
| [`frontend/`](frontend/) | The web app to create, play and follow matches, and to manage ccWETH. Built with Next.js. |

## Getting started

Each folder has a simple README for new readers, and a technical README for developers:

- Smart contracts: [README](smartcontracts/README.md) · [technical README](smartcontracts/README-TECHNICAL.md)
- Frontend: [README](frontend/README.md) · [technical README](frontend/README-TECHNICAL.md)

The usual order is:

1. Build, test and deploy the contracts from `smartcontracts/`.
2. Put the deployed addresses in `frontend/.env.local` and run the web app.

## Built with

- [Zama FHEVM](https://docs.zama.ai/protocol) for encrypted moves and the confidential token (**ERC-7984**)
- [Foundry](https://book.getfoundry.sh/) for the smart contracts
- [Next.js](https://nextjs.org/), wagmi, viem and RainbowKit for the web app
- Sepolia testnet
