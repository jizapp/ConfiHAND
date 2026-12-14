# ConfiHAND Frontend: technical README

Web app for ConfiHAND, an encrypted Rock Paper Scissors game on Zama fhEVM (Sepolia testnet).
Next.js (App Router) + TypeScript, wagmi + viem + RainbowKit, Zama SDK v3, next-intl (EN/FR), Tailwind + shadcn/ui.

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

## Setup

### Requirements

- Node.js 22 or later, npm 10 or later
- An [Infura](https://app.infura.io) API key with Sepolia enabled
- A WalletConnect (Reown) project id from [cloud.reown.com](https://cloud.reown.com)
- A wallet (MetaMask, Rabby, Coinbase Wallet or any WalletConnect wallet) with Sepolia test ETH

### Install

```bash
cd frontend
npm install
cp .env.example .env.local   # then fill in the values below
```

### Environment variables (`.env.local`)

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_CHAIN_ID` | `11155111` (Sepolia, the only supported chain) |
| `NEXT_PUBLIC_FACTORY_ADDRESS` | `RPSFactory` address on Sepolia |
| `NEXT_PUBLIC_FACTORY_DEPLOY_BLOCK` | Factory deploy block: the first block scanned for `MatchCreated` logs (and for the wallet page's withdrawal logs) |
| `NEXT_PUBLIC_CCWETH_ADDRESS` | Confidential prize token of this deployment (ERC-7984, ccWETH on Sepolia). Its name, symbol and decimals are read from the contract |
| `NEXT_PUBLIC_MATCH_TEMPLATES` | Every `RPSMatch` template the factory has used, comma-separated (old ones first). A match is accepted if its clone points to one of them (or to the factory's current template). After `setTemplate`, keep the old template here, or its matches show "Unknown match" |
| `NEXT_PUBLIC_INFURA_KEY` | Infura API key (HTTPS for reads and writes, WebSocket for live events) |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect / Reown project id |
| `NEXT_PUBLIC_ENABLE_DEBUG` | `true` renders the developer page `/debug` (factory values, Zama encryption test). Anything else: 404 |
| `NEXT_PUBLIC_GA_ID` | Optional. Google Analytics 4 measurement id (`G-XXXXXXXXXX`). Empty: no analytics, no consent popup. See [Google Analytics](#google-analytics) |

`.env.local` is git-ignored. Never commit it. All these values are `NEXT_PUBLIC_*`: they are inlined into the
browser bundle at build time, so never put a private key or any secret in them. After changing one, restart
`npm run dev` (or rebuild).

#### About the Infura key

The Infura key is visible in the browser. That is normal for a dApp: protect it in the Infura dashboard
(API key > Settings > Allowlists):

- **HTTP headers / Origins**: allow only your production domain and `http://localhost:3000`.
- **Contract addresses**: leave this allowlist **empty**. Every match is a new contract (a clone) at a new address,
  and the Zama SDK also reads Zama's own contracts: a contract allowlist would block them.

The key needs two networks enabled in the Infura dashboard:

- **Ethereum Sepolia**: the game (reads, writes, live events).
- **Ethereum Mainnet**: ENS name resolution only (read-only, in `src/config/ens.ts`). The wallet is never asked
  to switch to mainnet and nothing is sent there.

Infura limits `eth_getLogs` to 10,000 blocks per request: "My matches" scans in 10,000-block chunks and caches the
result in localStorage, so after the first visit only new blocks are scanned.

#### Infura usage (credits)

The key is shared by every visitor, so each open page must stay cheap. Reads are event-driven:

- one WebSocket subscription per match page; every match event re-reads the state (one multicall);
- re-read on focus, after my own transactions, when a dropped subscription is renewed, and every 2.5 min
  while the tab is visible;
- match logs are fetched again only when the state changed;
- hidden tabs make no call at all (subscription closed, timers paused, a tab opened in the background
  loads when it is shown);
- the chain clock reads a block 3 times at load and then every 3 min (no `newHeads` subscription), and
  counts locally in between.

#### Public RPC fallbacks

When Infura refuses a request (daily quota, rate limit, network error), the same request is retried on public
Sepolia RPCs, in order, from `NEXT_PUBLIC_FALLBACK_RPC_URLS` (ENS on mainnet:
`NEXT_PUBLIC_FALLBACK_MAINNET_RPC_URLS`). Both are required: comma-separated https URLs, `off` to disable;
`.env.example` lists the tested ones (PublicNode, then Tenderly). A revert or a wallet rejection is never
retried elsewhere.

- Live events need the Infura WebSocket. While the subscription is down, the match page re-reads every 15 s
  instead of every 2.5 min, until the subscription has been stable for a minute.
- The Zama SDK reads the chain through the same client (an EIP-1193 provider in `src/config/zama.ts`), so it
  gets the same fallbacks and its calls are counted on `/debug`.
- Public RPCs see the visitor's IP address and which matches are read; they have no SLA.
- Checked endpoints: Ankr now requires an API key, 1RPC limits `eth_getLogs` to 50 blocks, dRPC has no free Sepolia,
  rpc.sepolia.org is down.

To measure: set `NEXT_PUBLIC_ENABLE_DEBUG=true` and open `/debug`. The "RPC calls" card adds up the calls of
every tab of the browser, by method, since its last reset (Zama SDK calls are not counted).

#### Google Analytics

Set `NEXT_PUBLIC_GA_ID` to the measurement id of a GA4 web data stream (Google Analytics > Admin > Data
streams > Web) and rebuild. Then:

- A consent popup (Accept / Refuse) is shown in the middle of the screen on the first visit. Closing it (X or
  Escape) counts as a refusal; a click outside doesn't close it. **Nothing is sent to Google and no cookie is
  set before "Accept"**, as required in the EU (GDPR, ePrivacy).
- The choice is kept in `localStorage` (`confihand.analytics-consent`). The footer link **Cookie settings**
  shows the popup again. Refusing after accepting stops tracking on the open page and deletes the `_ga`
  cookies.
- Page views, including client-side navigation, are counted by GA4's enhanced measurement ("Page changes
  based on browser history events", on by default in the data stream settings).
- Code: `src/components/Analytics.tsx` (popup and `@next/third-parties` loader),
  `src/lib/analyticsConsent.ts` (stored choice).

#### About the WalletConnect (Reown) project id

On page load, the WalletConnect code fetches the project configuration from Reown, sending the project id and
the page's origin. If the console shows:

```
[Reown Config] Failed to fetch remote project configuration. Using local/default values. Error: HTTP status code: 403
```

Reown refused the request. The page still works and injected wallets (MetaMask, Rabby, Coinbase) still connect,
but **WalletConnect (mobile wallets, QR code) does not**. Two causes:

1. **Invalid project id**: `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is empty or a placeholder. A real id is
   32 hex characters, copied from the project page on [cloud.reown.com](https://cloud.reown.com).
2. **Origin not allowed**: the project's **Domains** allowlist on cloud.reown.com does not contain the current
   origin. Add `localhost` for development.

**Before going to production**, add the production domain (and any Vercel preview domain you use, e.g.
`your-app.vercel.app`) to the Reown Domains allowlist, set the variable in the Vercel project settings, and
redeploy. `NEXT_PUBLIC_*` values are inlined at build time, so a new value needs a rebuild, not just a restart.

### Run

```bash
npm run dev        # http://localhost:3000 (English), http://localhost:3000/fr (French)
```

With `NEXT_PUBLIC_ENABLE_DEBUG=true`, open `http://localhost:3000/debug` to check the factory values.
`MIN_ACCEPT_TIMEOUT` must be `30`: `600` means the address points to an old factory deployment.

### Run with Docker

The image runs the production build (Next.js standalone server) on port 3000. Files: `Dockerfile`,
`docker-compose.yml`, `.dockerignore`.

Requirements: Docker 23 or later with Compose v2 (`docker compose version`). Node.js is not needed on the host.

1. Create and fill `.env.local`, as in [Install](#install):

   ```bash
   cd frontend
   cp .env.example .env.local   # then fill in the values
   ```

2. Build the image and start the container:

   ```bash
   docker compose up --build -d
   ```

3. Open `http://localhost:3000` (English) or `http://localhost:3000/fr` (French).

4. Logs and stop:

   ```bash
   docker compose logs -f frontend
   docker compose down
   ```

Notes:

- **Production server:** see [DEPLOYMENT.md](DEPLOYMENT.md) (Nginx, HTTPS, confihand.com).
- **Values are fixed at build time.** `.env.local` is passed to `npm run build` as a Docker build secret: the
  `NEXT_PUBLIC_*` values are inlined into the bundle, and the file itself is not copied into the image. After
  changing `.env.local`, rebuild with `docker compose up --build -d`; a restart alone keeps the old values.
- **Port.** The container is published on `127.0.0.1` only. To serve on another host port, set
  `HOST_PORT=8080` in a `.env` file next to `docker-compose.yml`, then add that origin
  (`http://localhost:8080`) to the Infura origin allowlist; Reown already accepts `localhost` on any port.
- **Without Compose:**

  ```bash
  docker build --secret id=env_local,src=.env.local -t confihand-frontend .
  docker run --rm -p 3000:3000 confihand-frontend
  ```

- **`permission denied ... /var/run/docker.sock`**: your user cannot reach Docker. Add it to the `docker` group
  (`sudo usermod -aG docker $USER`, then log out and back in) or prefix the commands with `sudo`.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next.js route types, then `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run format` | Prettier |
| `npm run abi` | Regenerates `src/abi/rpsFactory.ts`, `src/abi/rpsMatch.ts` and `src/abi/ccWETH.ts` from `../smartcontracts/out/*.json` (read only) |

After any contract change: run `forge build` in `smartcontracts/`, then `npm run abi` here. Never edit `src/abi/` by hand.

## Confidential prize (ccWETH)

The winner of a Friction match can collect the prize two ways. "Claim rewards" opens a dialog with both:

- **Claim ETH**: `claimRewards()`, unchanged.
- **Claim ccWETH**: `claimRewardsConfidential()` (RPSMatch v2 only): the winner's share is wrapped into ccWETH
  ("ConfiHAND Confidential WETH", ERC-7984, 6 decimals, 1 ccWETH = 1 ETH) and minted to the winner. The fee is
  paid in ETH as before; a remainder below 0.000001 ETH is sent as ETH. Older (v1) matches show the ETH card
  only, with a link to the wallet page. Whether a match supports it is read once from its `prizeWrapper()`.

After the claim, the finished screen shows "Prize claimed in ETH" or "Prize claimed as ccWETH" (from the
`RewardsClaimed` event; v1 matches have no claim event).

**What is private and what is not:** the prize amount stays public (pool, fee and the amount wrapped are
on-chain). Private: the ccWETH balance (only the holder can decrypt it) and every later ccWETH transfer.
Withdrawing back to ETH makes the withdrawn amount public. A single deposit followed by a full withdrawal hides
little.

### Wallet page (`/wallet`)

Zama React SDK token hooks, with `NEXT_PUBLIC_CCWETH_ADDRESS`:

- **Balance**: hidden (`•••••• ccWETH`) until "Reveal" (`useConfidentialBalance`, user decryption). The first
  reveal asks for one EIP-712 signature (no transaction); the SDK keeps the permit.
- **Withdraw to ETH**: 2 wallet transactions. 1/2 `unwrap` (the whole balance handle for "Withdraw all", or an
  encrypted amount, checked against the revealed balance), 2/2 `finalizeUnwrap` with the public decryption proof
  (retried while the network is still decrypting). `useUnwrap` / `useUnwrapAll` / `useFinalizeUnwrap` work with
  CcWETH as is (they never read an ERC-20 underlying).
- **Pending withdrawals**: if the user leaves between the two steps, the request id is kept in localStorage
  (`confihand:unwrap:{chainId}:{address}`) and found again in the `UnwrapRequested` logs (receiver = me) minus
  `UnwrapFinalized`, then checked on-chain (`unwrapRequester(id) != 0`). "Finish withdrawal" runs step 2.
  "Already finalized" (someone else finalized it) counts as done.
- **Convert ETH to ccWETH**: `wrap(me)` with the ETH amount rounded down to 0.000001 ETH.
- **Live updates**: one subscription to the ccWETH contract's events; transfers, wraps and withdrawals of the
  connected account refresh the balance and the pending list. Nothing runs in a hidden tab.
