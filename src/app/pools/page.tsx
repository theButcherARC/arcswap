import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = {
  title: "Vibe Circle - VibeFlow",
  description:
    "Private savings committees on Arc: invite only by VibeID, rules locked at creation. In testnet rehearsal, not live on mainnet yet.",
};

const RULES = [
  ["Who can join", "Invite only, by VibeID. No public pools in v1. You join people you already trust."],
  ["Size", "3 to 8 members in v1, so one default can never become a public story."],
  ["Deposit", "One cycle deposit, locked at the start. Early pots are paid in tranches as contributions stay on time."],
  ["If someone stops paying", "Their deposit and unvested tranches cover the rounds first. The shortfall, if any, is shown in plain words before anyone signs. A defaulter badge stays on the record and gains a resolved state only when the debt is settled in full."],
  ["Fee and yield", "No fee in v1. No yield in v1. The contract holds USDC and calls nothing external."],
  ["Emergency pause", "Only the pool members can pause their own pool, by two-thirds vote, for at most 72 hours. There is no platform key. Pause can never move funds or block claims that are already due."],
] as const;

export default function PoolsPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-28 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader
          title="Vibe Circle"
          subtitle="The committee your family already runs, with the rules locked in a contract instead of a notebook. Invite only by VibeID."
          badge="Testnet rehearsal"
        />
        <div className="vf-card p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Where it stands, honestly</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            Vibe Circle is in testnet rehearsal. The contract is being tested on Arc Testnet first:
            full rotations, missed rounds, pause votes and claims. Mainnet pools open only after that
            rehearsal passes in full. No real money moves in a pool today, and this page will say
            live only when it is.
          </p>
        </div>
        <div className="vf-card mt-4 p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">The rules, locked at creation</h2>
          <div className="mt-2 divide-y divide-[var(--line)]">
            {RULES.map(([title, body]) => (
              <div key={title} className="py-3.5">
                <h3 className="text-sm font-semibold text-[var(--fg)]">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{body}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-8 text-xs leading-relaxed text-[var(--fg-faint)]">
          A committee is trust between people. The contract makes the rules visible and the record
          permanent, it cannot make a stranger trustworthy. That is why v1 is invite only and small.
        </p>
      </div>
    </main>
  );
}
