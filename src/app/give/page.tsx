import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { GiveDraftForm } from "@/components/v11/DraftForms";

export const metadata: Metadata = { title: "VibeGive", robots: { index: false, follow: false } };

const RULES = [
  ["Public receipts", "Every donation will carry an onchain receipt anyone can check, the same proof rule as payments."],
  ["No silent fees", "If a fee ever applies, it shows as its own line before anyone donates. Drafts today collect nothing."],
  ["Goal and end date", "A campaign states its goal and its end date up front. What happens past the goal is stated before launch, not after."],
] as const;

export default function GivePage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-28 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader title="VibeGive" subtitle="Giving campaigns in USDC on Arc, with receipts anyone can verify. Drafts are open, donations are not live yet." badge="Drafts open, donations off" />
        <div className="vf-card p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">How VibeGive will run</h2>
          <div className="mt-2 divide-y divide-[var(--line)]">
            {RULES.map(([t, b]) => (
              <div key={t} className="py-3.5">
                <h3 className="text-sm font-semibold text-[var(--fg)]">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{b}</p>
              </div>
            ))}
          </div>
        </div>
        <GiveDraftForm />
      </div>
    </main>
  );
}
