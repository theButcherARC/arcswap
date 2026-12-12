import type { Metadata } from "next";
import { Suspense } from "react";
import { WelcomeCard } from "@/components/auth/WelcomeCard";

export const metadata: Metadata = {
  title: "Sign in",
  description:
    "Sign in to VibeFlow with X or Google to pay and get paid in USDC on Arc.",
  robots: { index: false, follow: false },
};

export default function WelcomePage() {
  return (
    <Suspense>
      <WelcomeCard />
    </Suspense>
  );
}
