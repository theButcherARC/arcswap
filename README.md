# VibeFlow

### Agentic Payroll Infrastructure on Arc

> Tell an AI who to pay. It settles thousands of USDC/EURC payments in a single transaction — with sub-second finality and gas paid in stablecoins. Built for payroll, rewards, vendor payouts, and agent-to-agent disbursements.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-vibeflow.vercel.app-6d28d9?style=for-the-badge&logo=vercel)](https://vibeflow.vercel.app)
[![Built on Arc](https://img.shields.io/badge/Built%20on-Arc%20Mainnet-0ea5e9?style=for-the-badge)](https://arc.network)
[![Powered by Circle](https://img.shields.io/badge/Powered%20by-Circle%20USDC-00ac6b?style=for-the-badge)](https://circle.com)
[![Next.js](https://img.shields.io/badge/Next.js-14-black?style=for-the-badge&logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=for-the-badge&logo=typescript)](https://typescriptlang.org)

---

## What is VibeFlow?

VibeFlow is programmable USDC batch payroll infrastructure on Arc. Describe a payment run in natural language — "pay Alice $50, Bob $100" — and an AI agent parses it, resolves recipients (wallet addresses or social handles), and settles the entire batch in **one on-chain transaction** with gas paid entirely in stablecoins.

It is built around three ideas:

1. **Agentic economic activity** — payments initiated by natural language, not forms. The AI agent is the interface; the chain is the settlement layer.
2. **One transaction, thousands of recipients** — our own `VibeFlowBatchPay` contract executes every transfer in a single transaction, so the whole batch settles with one signature.
3. **Identity beyond addresses** — pay `@handles` via VibeID social resolution, and label every batch with an on-chain payroll memo (e.g. "July Salary") that lives on the chain forever.

---

## Features

| Feature | Description |
|---|---|
| **AI Payment Agent** | Groq-powered natural-language parsing — type "pay 3 people $50 each" and recipient rows auto-populate. Runs server-side so keys never touch the client |
| **Bulk Pay** | Batch USDC/EURC transfers to 100+ recipients in a single transaction via the VibeFlowBatchPay contract |
| **CSV Upload** | Upload a recipient/amount CSV instead of entering rows manually |
| **USDC + EURC Toggle** | Switch between Circle USD and EUR stablecoins before sending |
| **Onchain Memo Labels** | Attach payroll tags (e.g. "July Salary") stored permanently onchain, emitted by the BatchPay contract with each payment |
| **Social Pay / VibeID** | Pay by claimed @handle instead of copying wallet addresses. The claimed handle is the only VibeID; there is no payment code |
| **Sign-in and identity** | Sign in with X (primary) or Google through Privy; an embedded wallet is created at sign-in. Identity completion, VibeID claim from the X username (claim now or later, testnet rehearsal first), mandatory backup password and backup login, passkey, key export, optional TOTP two-factor, and a consent agreement with /terms and /privacy v1.0 |
| **Dashboard** | Transaction history, balances, and explorer links pulled from the Arc explorer API |
| **Sub-second Finality** | Arc settles in under 1 second — orders of magnitude faster than L1s or L2s |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router), TypeScript 5, Tailwind CSS 3 |
| Wallet / Chain | Privy embedded wallet (sign-in creates it), Wagmi v2 + Viem, Circle App Kit adapter. An external wallet connects only inside Add funds as a funding source |
| AI | Groq (`llama-3.3-70b-versatile`), server-side only |
| Auth | Privy for X and Google sign-in and the embedded wallet; Better Auth for the backup password layer (Argon2id) and account sessions. The password opens the app account only and never touches wallet keys; signing always needs the Privy wallet session |
| Database | Neon Postgres + Drizzle ORM |
| Contracts | Solidity 0.8.24 + Hardhat (`/contracts`) |
| Hosting | Vercel |

---

## Circle / Arc Contracts Used

| Contract | Address | Purpose |
|---|---|---|
| **VibeFlowBatchPay** | `0x85D9d1754f3Fff8d9757DEADcD701614199F7A2B` | Our own batch contract: settles a whole payment run in one tx, emits a memo with every payment, collects the protocol fee. Built with Arc Studio |
| **VibeIDRegistry** | `0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8` | Our own handle registry: one onchain handle per wallet, resolved back to its address for pay-by-name. Built with Arc Studio |
| **USDC** | `0x3600000000000000000000000000000000000000` | Circle USD stablecoin (Arc native precompile) |
| **EURC** | `0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a` | Circle EUR stablecoin on Arc |

### Why our own BatchPay contract?

VibeFlow v1 routed batch transfers through Arc's `Multicall3From`. BatchPay v2 is our own contract, `VibeFlowBatchPay`, built with Arc Studio and verified on Arc mainnet: one `disperse` call settles the entire run, emits a memo with every payment, and collects the protocol fee in the same transaction.

---

## How It Works

```
┌─────────────────────────────────────────────────────────────┐
│                        VibeFlow                             │
│                                                             │
│  1. Operator signs in with X or Google; the embedded        │
│     VibeFlow wallet is created and Arc is the network       │
│                                                             │
│  2. Selects token: USDC or EURC                             │
│                                                             │
│  3. Enters recipients:                                      │
│     a. Manual: paste address + amount per row               │
│     b. AI Agent: type "pay Alice $50, Bob $100"             │
│        → Groq LLM parses → rows auto-populated              │
│     c. CSV upload for large payroll runs                    │
│                                                             │
│  4. (Optional) adds Payroll Label                           │
│                                                             │
│  5. Signs once → VibeFlowBatchPay executes all transfers    │
│     atomically, each payment carrying its onchain memo      │
│                                                             │
│  6. Sub-second finality → explorer confirmation             │
└─────────────────────────────────────────────────────────────┘
```

---

## Sign-in, VibeID and account security

- Sign in with X (primary) or Google through Privy. The embedded
  VibeFlow wallet is created at sign-in and is the signer for sends.
- Identity completion follows sign-in: display name optional, username
  from X. Without X there is no username and no VibeID.
- The VibeID is the claimed handle, registered onchain in the
  VibeIDRegistry from the X username. Claim now or later from the
  profile; Arc Testnet is the rehearsal, Arc mainnet is the real
  claim. Once claimed, the handle does not change. There is no
  payment code.
- A backup password is mandatory for every account, with backup
  login (the second of X or Google), passkey, key export, and
  optional TOTP two-factor authentication in Account security.
  Password sign-in accepts the claimed handle or the verified
  email. The password never touches wallet keys: it opens the app
  account only, and signing always needs the wallet session.
- Registration includes a consent agreement; /terms and /privacy
  are version 1.0. The profile menu carries Profile, Connected
  apps, Account security, and Add funds.

## Getting Started

```bash
pnpm install
pnpm dev          # app at http://localhost:3000
```

Contracts:

```bash
cd contracts
pnpm install
pnpm deploy:mainnet          # VibeToken → Arc Mainnet
pnpm deploy:disperse:mainnet # Disperse  → Arc Mainnet
```

Set `PRIVATE_KEY` in `contracts/.env` (never committed). The deployer needs a small amount of mainnet USDC for gas.

---

## Repository

- `src/app` — pages (landing, welcome sign-in, home, dashboard, bulk pay, Add funds, profile, account security, roadmap, terms, privacy)
- `src/components` — bulk-pay flow, wallet and Add funds, auth prompts and security settings, landing
- `src/app/api/agent` — server-side Groq natural-language payment parsing
- `src/app/api/social` — claimed-handle resolution and X handle linking (verified Privy identity token only)
- `src/app/api/account` — account linking, backup password, two-factor, consent, VibeID claim cache
- `src/lib/db` — Drizzle schema (users, sessions, accounts, social identities)
- `contracts/` — Solidity sources, deploy scripts, Hardhat config

---

## License

MIT
