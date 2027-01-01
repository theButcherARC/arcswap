"use client";

import { useState } from "react";
import { HERO_COIN_SRC } from "@/assets/heroCoin";

// Asal glass hero coin, pehla live wala, Haroon order 2027-01-01 repair
// karke wahi rakho, naya hero baad mai. Tasveer /api/hero-coin se asal
// webp bytes mai aati hai. Repair: aspect jagah pehle reserve hai taake
// load par khaali gola na lage, ek retry hai agar pehli dafa file ruk jaye.
export default function HeroCoin({
  className,
}: {
  thickness?: number;
  duration?: number;
  className?: string;
}) {
  const [src, setSrc] = useState(HERO_COIN_SRC);
  return (
    <div className={className} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={800}
        height={800}
        decoding="async"
        fetchPriority="high"
        onError={() => {
          if (!src.includes("retry=1")) setSrc(HERO_COIN_SRC + "&retry=1");
        }}
        className="aspect-square h-auto w-full rounded-full object-contain drop-shadow-[0_24px_32px_rgba(39,117,202,0.30)]"
        draggable={false}
      />
    </div>
  );
}
