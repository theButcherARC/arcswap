import type { Metadata } from "next";
import { SecuritySettings } from "@/components/auth/SecuritySettings";

export const metadata: Metadata = {
  title: "Account security",
  description:
    "Set your VibeFlow backup password and verified email.",
  robots: { index: false, follow: false },
};

export default function SecurityPage() {
  return <SecuritySettings />;
}
