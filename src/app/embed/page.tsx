import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmbedSnippet } from "@/components/v11/PolicyTools";
import { ROUTES } from "@/constants/routes";

export const metadata: Metadata = {
  title: "Embeds - VibeFlow",
  description: "Embed your Get Paid Link on your own site. Same quote, same fee line, same receipt.",
};

export default function EmbedPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader title="Embeds" subtitle="Put your Get Paid Link on your own site or portfolio. Your client pays without leaving the page, and the receipt still lives on the link." badge="Live" />
        <EmbedSnippet />
        <p className="mt-8 text-sm leading-relaxed text-[var(--fg-muted)]">
          No link yet? <Link href={ROUTES.GET_PAID} className="font-semibold text-[var(--accent-strong)]">Create a Get Paid Link</Link> first, then come back with its slug.
        </p>
      </div>
    </main>
  );
}
