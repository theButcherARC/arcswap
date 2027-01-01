import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { ROUTES } from "@/constants/routes";

export const metadata: Metadata = {
  title: "Docs - VibeFlow",
  description:
    "How VibeFlow works: Get Paid Link, Saboot Pack, VibeID, fees, security, and the proof behind every claim.",
};

const SECTIONS = [
  {
    title: "Start in five minutes",
    body: "Sign in with X or Google. Your wallet is created at sign-in, there is no seed phrase to write down first. Connect X to get your username, claim it as your VibeID, and set your backup password. The password protects your app account. It never touches your wallet keys.",
  },
  {
    title: "Get Paid Link",
    body: "Create a named link with the work, the scope, the terms, the amount and the due date. Your client opens it without signing in and sees everything before paying: amount, fee as its own line, expiry, and what happens on a partial payment. A partial payment keeps the invoice open with the remaining balance shown. Pause, expiry and renewal keep the same history, and the receipt lives on the same link.",
  },
  {
    title: "How your client pays today",
    body: "Today your client pays in USDC on Arc, signing in with Google or X to get a wallet, or paying from a wallet they already have. Card payment is not live yet, and the pay page says so plainly. We will not label card payment live until a client can actually finish it.",
  },
  {
    title: "Saboot Pack, your income proof",
    body: "Every payment gets a reference code and an onchain receipt. Your income statement downloads as a file with dates, amounts and transaction proof. For Pakistan, the guide inside Get Paid explains the PRC and purpose code 9186 in Urdu: the bank issues the PRC, VibeFlow keeps your record and guidance ready. That is guidance, not tax advice.",
  },
  {
    title: "Fees, in plain words",
    body: "Get Paid Link charges no fee in v1, and the fee line on the pay page shows 0.00. Bulk Pay carries a published 0.2 percent fee with a 1,000 USDC cap, shown in the review before you sign. Network fees on Arc are paid in USDC and estimated live before signing, never hardcoded.",
  },
  {
    title: "Pakistan guide, from USDC to proof",
    body: "Get paid through your link, keep the receipt and reference code, and download your income statement from Saboot Pack. When money reaches your bank through your own route, ask the bank for the PRC and check purpose code 9186 for IT and software services with your bank or tax adviser. VibeFlow does not issue the PRC and does not convert USDC to rupees. There is no PayPal step in this flow, and no licensed fiat partner is live yet, so any rupee conversion route is your own choice and its fee is not ours.",
  },
  {
    title: "Wrong amount payments",
    body: "If a client pays less than the invoice, the link stays open and shows the remaining balance, and the client can top up on the same link. If a client pays more, the extra is never silently kept: the receipt shows the overpayment, and the refund goes back to the paying wallet or is recorded as credit, agreed with the client. A USDC payment cannot be reversed by a bank chargeback, so check the amount and recipient before signing.",
  },
  {
    title: "VibeKart, digital products",
    body: "VibeKart sells digital products and AI agent skills for USDC. Seller and buyer both need a VibeID with X login, so identity is visible before money moves. The seller shares a Google Drive or Dropbox link, a basic AI scan checks the link opens and matches the listing, and a pass lists it automatically. The buyer gets the link only after onchain payment verification. Fee is 5 percent, the seller receives 95 percent in the same transaction. Card payment is not live yet.",
  },
  {
    title: "Bridge security, how we treat it",
    body: "Bringing USDC in from another chain uses Circle CCTP in Add funds. Our rule for any bridge or relay: paid is decided by onchain proof, never by a frontend message or webhook alone, caps stay small on new routes, one key never controls large funds, and a route can be paused when something looks wrong. Bridge hacks in crypto history came from fake messages being trusted, so we verify amount, token, chain and recipient before anything is marked paid.",
  },
  {
    title: "Security",
    body: "Backup password, backup login, passkey and optional two-factor authentication protect your account. Key export is gated behind your password and shows the key only inside the wallet provider secure window. VibeFlow never sees or stores your key. If your X account is ever suspended, your backup login is how you keep your wallet.",
  },
  {
    title: "Vibe Circle, savings committees",
    body: "Private committees for people you trust, invite only by VibeID, 3 to 8 members in v1, rules locked at creation, no fee and no yield in v1. It is in testnet rehearsal first. Mainnet pools open only after the rehearsal passes and the owner signs his own test pool. Until then the Pools page says rehearsal, not live.",
  },
  {
    title: "For judges and reviewers",
    body: "Check us the fast way: the proof page lists live mainnet contracts and transactions, the roadmap states what is live and what is not, and this guide names the gates. Get Paid Link, Saboot Pack, VibeID claim, BatchPay and CCTP bridge-in are live. Earn escrow, Vibe Circle mainnet, card payment, automated execution and swap are gated, each page says so at the top. Drafts and guard checks that are open are labelled drafts and dry-run, never live money.",
  },
  {
    title: "FAQ",
    body: "Do I need crypto to get paid? You sign in with X or Google and a wallet is created for you. Can my client pay by card? Not yet, the pay page says so plainly until card payment actually finishes end to end. What does it cost? Get Paid Link is free in v1 with the fee line showing 0.00, Bulk Pay is 0.2 percent capped at 1,000 USDC shown before signing. What if my X account is suspended? Your backup login and backup password keep your account, which is why both are asked for early. I forgot my password: the reset code goes to your verified email and expires in 15 minutes, and it only opens the app account, never the wallet keys. Email sending switches on with the mail provider keys in production, and the security page states honestly when it is off.",
  },
  {
    title: "What we refuse to do",
    body: "We refuse to call a planned thing live, to show a rate or a balance that is not real, to hold your keys, to move escrowed or pooled funds with a platform key, and to promise fiat payout without a licensed partner. If a page here ever says live, it works in production today and the proof page can show it.",
  },
  {
    title: "What is not live yet",
    body: "Card payment, Earn escrow funding, automated scheduled execution, agent execution, swap quotes, creator gig listings and VibeGive donations are gated, each with its reason on its own page. What is open today: bounty and campaign drafts, creator applications, automation limits with revoke, the agent guard dry-run, and Get Paid Link embeds. Mobile app and fiat last mile through licensed partners come later. VibeKart is live for listings, its first real sale is still ahead. Bringing USDC in from another chain through Circle CCTP bridge-in is live in Add funds. Nothing on this page calls a gated thing live.",
  },
] as const;

export default function DocsPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader
          title="Docs"
          subtitle="How VibeFlow works, what it costs, and what is not live yet. Every claim here can be checked on the proof page."
          badge="User guide"
        />
        <div className="space-y-4">
          {SECTIONS.map((s) => (
            <section key={s.title} className="vf-card p-5 sm:p-7">
              <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">{s.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{s.body}</p>
            </section>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={ROUTES.GET_PAID} className="vf-btn-primary vf-btn-primary-auto pressable">
            Create a Get Paid Link
          </Link>
          <Link
            href={ROUTES.PROOF}
            className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-5 text-sm font-semibold text-[var(--fg-muted)]"
          >
            See the proof
          </Link>
          <Link
            href={ROUTES.ROADMAP}
            className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-5 text-sm font-semibold text-[var(--fg-muted)]"
          >
            Roadmap
          </Link>
        </div>
      </div>
    </main>
  );
}
