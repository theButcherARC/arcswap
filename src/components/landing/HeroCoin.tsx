"use client";

import { HERO_COIN_SRC } from "@/assets/heroCoin";

// Asal glass hero coin, Haroon select Sample A (2027-01-01).
// Tasveer /api/hero-coin se asal webp bytes mai aati hai, public binary
// file connector se text ban gayi thi is liye wo rasta band hai.
export default function HeroCoin({
  className,
}: {
  thickness?: number;
  duration?: number;
  className?: string;
}) {
  return (
    <div className={className} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={HERO_COIN_SRC}
        alt=""
        className="h-auto w-full drop-shadow-[0_24px_32px_rgba(39,117,202,0.30)]"
        draggable={false}
      />
    </div>
  );
}
