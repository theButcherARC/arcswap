import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { AgentGuardChecker } from "@/components/v11/PolicyTools";
import { ROUTES } from "@/constants/routes";
import { AgentProgress } from "@/components/motion/MotionKit";

export const metadata: Metadata = { title: "Agent rails", robots: { index: false, follow: false } };

const RULES = [
  ["Dry-run first", "An agent can propose a payment and get an allowed or blocked verdict with reasons. The guard never signs and never sends."],
  ["Your limits decide", "Per-run cap, monthly cap and expiry come from your automation policy on the Scheduled page. No policy, no pass."],
  ["Hard ceiling", "Even with a policy, a single proposed run above 10,000 USDC is blocked by the guard itself."],
  ["Revoke wins", "Revoking or letting the policy expire blocks every new proposal immediately."],
  ["You sign", "Execution opens only when a reviewed rail exists and you enable it by signing yourself. Until then the owner signature is the rail."],
] as const;

export default function AgentsPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader title="Agent rails" subtitle="Let an agent propose payments inside limits you set, while the signature stays yours. Guard checks are live, execution is not." badge="Guard live, execution off" />
        <div className="vf-card p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">The rules</h2>
          <div className="mt-2 divide-y divide-[var(--line)]">
            {RULES.map(([t, b]) => (
              <div key={t} className="py-3.5">
                <h3 className="text-sm font-semibold text-[var(--fg)]">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{b}</p>
              </div>
            ))}
          </div>
          <Link href={ROUTES.SCHEDULED} className="mt-4 inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--accent-strong)]">Set your automation limits</Link>
        </div>
        <div className="vf-card mt-4 p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">How a proposal moves</h2>
          <div className="mt-4">
            <AgentProgress steps={[
              { label: "Agent proposes a payment", state: "done" },
              { label: "Guard checks your limits, dry-run only", state: "active" },
              { label: "You review and sign, execution stays yours", state: "waiting" },
            ]} />
          </div>
        </div>
        <AgentGuardChecker />
      </div>
    </main>
  );
}
