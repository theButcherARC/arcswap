import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreatorApplicationForm } from "@/components/v11/DraftForms";

export const metadata: Metadata = { title: "Creator gigs", robots: { index: false, follow: false } };

export default function GigsPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader title="Creator gigs" subtitle="Apply first with your VibeID and past work. Only approved creators see campaigns when they open. The gate is deliberate: it keeps the Square free of slop." badge="Applications open, gigs not listed yet" />
        <CreatorApplicationForm />
      </div>
    </main>
  );
}
