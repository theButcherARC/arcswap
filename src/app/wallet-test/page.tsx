import type { Metadata } from "next";
import WalletTest from "./WalletTest";

export const metadata: Metadata = {
  title: "Wallet Test",
  description:
    "Internal test surface for the VibeWallet Privy integration on Arc Testnet.",
  robots: { index: false, follow: false },
};

export default function WalletTestPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <p className="mono-label mb-2">SYS.WALLET / TEST</p>
      <h1 className="mb-8 text-3xl font-bold tracking-tight text-[var(--fg)]">
        VibeWallet Privy test
      </h1>
      <WalletTest />
    </main>
  );
}
