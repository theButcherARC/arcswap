import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { SwapQuoteChecker } from "@/components/v11/PolicyTools";

export const metadata: Metadata = { title: "Swap", robots: { index: false, follow: false } };

export default function SwapPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader title="Swap" subtitle="USDC and EURC on Arc through Circle App Kit. The gate is honest: no quote is shown until the key is in production and the route is verified." badge="Not switched on yet" />
        <SwapQuoteChecker />
        <p className="mt-8 text-xs leading-relaxed text-[var(--fg-faint)]">
          When swap opens, the quote, the fee and the minimum received will show before any
          signature, the same review rule as every send here. A rate we cannot honour will
          never be displayed.
        </p>
      </div>
    </main>
  );
}
