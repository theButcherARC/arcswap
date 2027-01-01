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
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader
          title="VibeKart by VibeFlow"
          subtitle="Digital products and AI agent skills for USDC. Basic AI scan, auto listing on pass, download after onchain verification."
          badge="USDC checkout, card not live yet"
        />
        <KartHome />
      </div>
    </main>
  );
}
