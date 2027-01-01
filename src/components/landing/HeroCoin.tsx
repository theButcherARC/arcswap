"use client";

// Hero coin drawn in code as SVG (Haroon, 2027-01-01). The old version
// loaded /hero-coin.webp, but production served that file as base64 text,
// not a real image, so the face was an empty ring on PC and mobile both.
// Code cannot break that way: the face always shows, at any size.
export default function HeroCoin({
  className,
}: {
  thickness?: number;
  duration?: number;
  className?: string;
}) {
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 400 400" className="h-auto w-full drop-shadow-[0_24px_36px_rgba(39,117,202,0.35)]" role="img">
        <defs>
          <radialGradient id="vf-coin-face" cx="35%" cy="30%" r="80%">
            <stop offset="0%" stopColor="#7db8ec" />
            <stop offset="55%" stopColor="#2775ca" />
            <stop offset="100%" stopColor="#174e85" />
          </radialGradient>
          <linearGradient id="vf-coin-rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a8d0f5" />
            <stop offset="50%" stopColor="#2775ca" />
            <stop offset="100%" stopColor="#123f70" />
          </linearGradient>
        </defs>
        <circle cx="200" cy="200" r="192" fill="url(#vf-coin-rim)" />
        <circle cx="200" cy="200" r="178" fill="url(#vf-coin-face)" />
        <circle cx="200" cy="200" r="158" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="3" />
        <circle cx="200" cy="200" r="148" fill="none" stroke="rgba(11,13,22,0.18)" strokeWidth="2" />
        <ellipse cx="140" cy="105" rx="95" ry="48" fill="rgba(255,255,255,0.20)" transform="rotate(-24 140 105)" />
        <text x="200" y="158" textAnchor="middle" fontFamily="inherit" fontSize="54" fontWeight="700" letterSpacing="4" fill="#ffffff">USDC</text>
        <text x="200" y="305" textAnchor="middle" fontFamily="inherit" fontSize="150" fontWeight="700" fill="#ffffff">$</text>
      </svg>
    </div>
  );
}
