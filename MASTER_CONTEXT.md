# MASTER_CONTEXT — VibeFlow

> This file is the single source of truth for any AI or developer continuing this project.
> Update it whenever a significant decision is made, a contract is deployed, or an integration changes.

---

## Project Identity

- **Name**: VibeFlow
- **Network**: Arc Mainnet (5042), with Arc Testnet (5042002) as the rehearsal network
- **Purpose**: Programmable USDC batch payroll infrastructure. Send USDC/EURC to 100+ recipients in one transaction with AI-powered payment parsing.
- **Deployment target**: Vercel (Next.js 14 App Router, no custom server)

---

## Architecture Decisions

### Frontend
- **Next.js App Router** (not Pages Router). All routes live under `src/app/`.
- **No server components for wallet/web3 logic** — all wagmi hooks are client-side. Components that use hooks must be marked `'use client'`.
- **Providers tree** is assembled in `src/lib/providers.tsx` and injected in `src/app/layout.tsx`. This keeps layout.tsx clean.
- **Tailwind CSS** for all styling. No CSS Modules. No styled-components.
- **No Redux / Zustand** at this stage — wagmi's built-in state is sufficient for MVP.

### Wallet and auth (VibeWallet, shipped)
- **Privy** is the sign-in and embedded wallet layer: sign in with X (primary) or Google, the embedded VibeFlow wallet is created at sign-in and signs every send. Passkey is a backup login door. App ID from `NEXT_PUBLIC_PRIVY_APP_ID` with the VibeFlow app ID as fallback (`src/lib/privy.ts`).
- **Wagmi v2 + Viem** for all on-chain reads and writes, bridged to Privy at the app root (`src/lib/providers.tsx`). An external wallet connects only inside Add funds as a funding source, never as an entry point or signer.
- **Identity completion** follows sign-in: display name optional, username from X. Without X there is no username and no VibeID.
- **VibeID** is the claimed handle only, registered onchain in the VibeIDRegistry from the X username (claim now or later, Arc Testnet rehearsal first). Once claimed it does not change; moving it in Account security moves the same handle to another wallet. There is no payment code anywhere, old accounts included. The registry is the truth; the app caches a claim only after verifying ownership onchain.
- **Better Auth** is the backup password and account session layer (Argon2id hashing). Backup password and backup login are mandatory; passkey, key export, and optional TOTP two-factor live in Account security. Password sign-in accepts the claimed handle or the verified email.
- **Password isolation rule**: the password opens the app account only and never touches wallet keys, recovery, export, or provisioning. Signing always needs the Privy wallet session. Resetting a password can never move funds.
- **Consent**: registration includes signing the consent agreement; /terms and /privacy are version 1.0, recorded server-side per account and version.
- **Handle linking** (`POST /api/social/link`) requires a verified Privy identity token carrying the linked X account. Legacy cookie-only sessions cannot claim or move a handle and must sign in again with X or Google; no data is lost.
- The retired Better Auth Twitter login entry is removed; historical twitter account rows stay for legacy matching and cannot start a login. The dormant legacy code column (`user.vibeId`) is not read, shown, or resolved.

### Contracts
- **USDC** and **EURC** are Circle stablecoins pre-existing on Arc Testnet. Both have 6 decimals.
- **VibeFlowBatchPay** (0x85D9d1754f3Fff8d9757DEADcD701614199F7A2B), built with Arc Studio, is our own batch contract on Arc Mainnet: one disperse call settles a whole payment run in a single transaction.
- **VibeIDRegistry** (0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8), built with Arc Studio, is our own handle registry on Arc Mainnet: a wallet registers one handle and the registry resolves it back to the address.
- **Memos** are emitted by the BatchPay contract itself with every payment; there is no separate memo contract. (The v1 path used Multicall3From + a Memo contract; retired.)

### Services
- `bulkPayService.ts` — builds BatchPay v2 disperse calls (recipients, amounts, memos, fee) for batch payments. Supports 100+ recipients.
- `agentService.ts` — uses Groq AI (llama-3.3-70b-versatile) to parse natural language payment instructions into structured recipient lists.

---

## Chain Configuration

```
Arc Mainnet:  chain ID 5042 (default)
Arc Testnet:  chain ID 5042002 (rehearsal)
Native Token: USDC (6 decimals), Arc native gas asset
Chain objects live in src/constants/chains.ts.
```


---

## Stablecoin Registry

| Symbol | Address | Decimals | Source | Status |
|--------|---------|----------|--------|--------|
| USDC | `0x3600000000000000000000000000000000000000` | 6 | Circle (Arc native precompile, gas asset, same on mainnet and testnet) | ✅ Live |
| EURC | `0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1` | 6 | Circle (Arc Mainnet, overridable via NEXT_PUBLIC_EURC_ADDRESS) | ✅ Live |

---

## Key Contract Addresses

| Contract | Address | Purpose | Status |
|----------|---------|---------|--------|
| VibeFlowBatchPay | `0x85D9d1754f3Fff8d9757DEADcD701614199F7A2B` | Batch payments with per-payment memos, Arc Mainnet. Built with Arc Studio | ✅ Live |
| VibeIDRegistry | `0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8` | Onchain handle registry for VibeFlow identities, Arc Mainnet. Built with Arc Studio | ✅ Live |

---

## Environment Variables

See `.env.example` for the full list and descriptions.
Critical variables: `NEXT_PUBLIC_PRIVY_APP_ID`, `BETTER_AUTH_SECRET`, `DATABASE_URL`, `GROQ_API_KEY`. Token address overrides are optional. X credential variables for Better Auth are retired and no longer read.

---

## Key File Map

| File | What it does |
|------|-------------|
| `src/lib/wagmi.ts` | Wagmi client config, chains and transports |
| `src/lib/privy.ts` | Privy app ID and Arc chain config for Privy |
| `src/lib/server/appSession.ts` | Server session wall: verified Privy token or Better Auth cookie |
| `src/services/vibeIdService.ts` | VibeID registry reads, handle rules, claim helpers |
| `src/hooks/useClaimedHandle.ts` | Claimed VibeID handle from the registry for the embedded wallet |
| `src/lib/providers.tsx` | PrivyProvider, QueryClientProvider, Privy wagmi bridge, AccountLinker |
| `src/constants/chains.ts` | Arc Testnet chain object for viem |
| `src/constants/tokens.ts` | Token list with addresses, decimals, logos |
| `src/contracts/config.ts` | Contract addresses keyed by chainId |
| `src/contracts/abis/erc20.abi.ts` | Minimal ERC20 ABI (approve, transfer, balanceOf, allowance) |
| `src/hooks/useArcNetwork.ts` | Checks current chain, exposes switch helper |
| `src/hooks/useTokenBalance.ts` | Reads ERC20 balance for connected account |
| `src/hooks/useBulkPay.ts` | Bulk pay execution — delegates to bulkPayService |
| `src/services/bulkPayService.ts` | Builds transfer sequence for bulk pay |
| `src/components/wallet/AccountButton.tsx` | Profile avatar button and menu (Profile, Connected apps, Account security, Add funds) |
| `src/components/wallet/AddFunds.tsx` | Embedded wallet address, balance, transfer-in and bridge-in funding |
| `src/components/bulk-pay/BulkPayForm.tsx` | Bulk pay UI shell |

---

## Patterns to Follow

- All wagmi reads use `useReadContract`. All writes use `useWriteContract`.
- Use `viem`'s `parseUnits` / `formatUnits` for all token math. Never use raw `BigInt` arithmetic directly in components.
- Addresses are always typed as `Address` (viem) — never plain `string`.
- All user-facing errors should go through `src/utils/errors.ts`.
- Payment actions are on-chain and signed by the embedded wallet. Account actions (password, two-factor, consent, claim cache) go through the app API routes behind the session wall.

---

## Post-MVP Considerations (Phase 2+)

- CSV/spreadsheet import for recipient lists
- Recurring payment scheduling (cron-based orchestration)
- Multi-sig approval flow for large batches
- Webhook notifications on settlement
- Team workspaces with role-based access control
- Payroll history export (PDF, CSV) with compliance metadata
- Cross-chain support (Base Mainnet, Ethereum L1 via CCTP)
- @vibeflow/sdk npm package for programmatic batch payment access

