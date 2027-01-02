import type { Metadata } from "next";
import { ProductClient } from "@/components/kart/ProductClient";

export const metadata: Metadata = {
  title: "VibeKart product",
  robots: { index: false, follow: false },
};

export default function KartProductPage({ params }: { params: { id: string } }) {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-28 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <ProductClient id={params.id} />
      </div>
    </main>
  );
}
