import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { KartHome } from "@/components/kart/KartClient";

export const metadata: Metadata = {
  title: "VibeKart by VibeFlow",
  description:
    "Digital products and AI agent skills, paid in USDC on Arc. Sellers receive 95 percent in the same transaction, fee 5 percent shown up front.",
};

export default function KartPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-28 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader
          title="VibeKart by VibeFlow"
          subtitle="Digital products and AI agent skills for USDC. Basic AI scan, auto listing on pass, download after onchain verification."
          badge="USDC checkout, card not live yet"
        />
        <KartHome />
        <section className="vf-card mt-8 p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">First product checklist</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            Seller and buyer both need a VibeID with X login. Share a Google Drive or Dropbox
            link that opens without sign-in and holds exactly what the listing promises, the
            basic AI scan opens it and a mismatch or closed link is rejected. Write the license,
            version and refund terms in the listing, add a preview buyers can judge, and price in
            USDC. Fee is 5 percent, you receive 95 percent in the same transaction, and the buyer
            gets your link only after onchain verification.
          </p>
        </section>
      </div>
    </main>
  );
}
