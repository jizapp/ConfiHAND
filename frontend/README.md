# ConfiHAND Frontend

The web app of ConfiHAND: play Rock, Paper, Scissors on the blockchain, where your move stays secret until both players have played.

Moves are encrypted in your browser with [Zama FHEVM](https://docs.zama.ai/protocol) before they are sent. Nobody, not even your opponent, can see your move until the round is resolved. The game runs on the Sepolia test network, so you play with test ETH, not real money.

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

## What you can do

- **Create a match**: play against a friend, or Solo against the blockchain.
- **Choose a mode**: Enjoy (just for fun) or Friction (a prize pool in ETH for the winner).
- **Play**: pick rock, paper or scissors each round, then both moves are revealed together.
- **My matches**: find the matches you created or play in.
- **Claim your prize**: take a Friction prize as plain ETH or as ccWETH, a private token whose balance only you can see.
- **Wallet**: reveal your ccWETH balance, turn ETH into ccWETH, or withdraw ccWETH back to ETH.

The app is available in English and French.

## What you need to play

- A wallet such as MetaMask, Rabby, Coinbase Wallet or any WalletConnect wallet
- Some Sepolia test ETH (free from a Sepolia faucet)

## Run it on your computer

You need Node.js 22 or later.

```bash
cd frontend
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # open http://localhost:3000
```

`.env.local` needs the contract addresses, an Infura key and a WalletConnect project id. You can also run the app with Docker.

## More details

For developers: every setting, the Infura and WalletConnect setup, Docker, the scripts and how the private prize works are in the [technical README](README-TECHNICAL.md).

The smart contracts are described in [`../smartcontracts/README.md`](../smartcontracts/README.md).
