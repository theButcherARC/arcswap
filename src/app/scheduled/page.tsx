import type { Metadata } from "next";
import { ScheduledPayments } from "@/components/dashboard/ScheduledPayments";
import { PageHeader } from "@/components/ui/PageHeader";
import { AutomationPolicyCard } from "@/components/v11/PolicyTools";

export const metadata: Metadata = {
  title: "Scheduled Payments",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ScheduledPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-5xl">
        <PageHeader
          title="Scheduled payments"
          badge="Scheduled"
          badgeIcon={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          }
        />
        <ScheduledPayments />
        <AutomationPolicyCard />
      </div>
    </main>
  );
}
