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
    title: "Security",
    body: "Backup password, backup login, passkey and optional two-factor authentication protect your account. Key export is gated behind your password and shows the key only inside the wallet provider secure window. VibeFlow never sees or stores your key. If your X account is ever suspended, your backup login is how you keep your wallet.",
  },
  {
    title: "Vibe Circle, savings committees",
    body: "Private committees for people you trust, invite only by VibeID, 3 to 8 members in v1, rules locked at creation, no fee and no yield in v1. It is in testnet rehearsal first. Mainnet pools open only after the rehearsal passes and the owner signs his own test pool. Until then the Pools page says rehearsal, not live.",
  },
  {
    title: "What is not live yet",
    body: "Card payment, Earn escrow bounties, automated scheduled execution, agent rails, swap, embeds and creator gigs are planned, in that order on the roadmap. Mobile app, fiat last mile through licensed partners, and VibeMarket come later. Bringing USDC in from another chain through Circle CCTP bridge-in is live in Add funds. Nothing on this page calls a planned thing live.",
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
