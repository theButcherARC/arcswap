import type { Metadata } from "next";
import { AddFunds } from "@/components/wallet/AddFunds";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = {
  title: "Add funds",
  robots: { index: false, follow: false },
};

export default function AddFundsPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-6xl">
        <PageHeader
          title="Add funds"
          subtitle="Put USDC into your VibeFlow wallet, from your own wallet on Arc or bridged in from another chain."
          badge="Wallet"
          badgeIcon={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
              <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
              <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
            </svg>
          }
        />
        <AddFunds />
      </div>
    </main>
  );
}
