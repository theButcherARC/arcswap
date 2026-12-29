"use client";

import { useEffect, useRef } from "react";

type Item = {
  phase: string;
  color: string;
  title: string;
  body: string;
};

const ITEMS: Item[] = [
  { phase: "Live", color: "var(--success)", title: "BatchPay on mainnet", body: "The batch contract built in Arc Studio, tested for 1,000 recipients, is live on Arc mainnet and the app runs on it. A demo batch has settled through it onchain." },
  { phase: "Live", color: "var(--success)", title: "VibeID Registry on mainnet", body: "The identity registry built in Arc Studio is live on Arc mainnet. Your handle is your identity and your payment address." },
  { phase: "Live", color: "var(--success)", title: "VibeWallet", body: "Live since December 2026. A wallet inside the app, created at sign-in, with backup password, backup login and passkey." },
  { phase: "Live", color: "var(--success)", title: "Get Paid Link", body: "Live: named payment links for freelancers, terms up front, partial payments, expiry and pause, receipts verified onchain, Saboot Pack income proof. Card payment for clients is next, not live yet." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Vibe Circle", body: "Private savings circles for people you trust: committees and group goals, invite only by VibeID, rules locked at creation. In testnet rehearsal now, mainnet after the rehearsal passes." },
  { phase: "Later", color: "var(--fg-faint)", title: "VibeGive", body: "Public giving pools where anyone can support a person or a cause, voluntarily. Coming after Vibe Circle." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Earn escrow", body: "Planned: bounties with the budget locked in escrow you can verify on the explorer. Approval will pay out in USDC." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Scheduled payments, automated", body: "Set a payment once with limits and an expiry you control. It executes on its own, and you can revoke it any time." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Agent rails", body: "Hire agents inside the hub and let them pay within limits you set. Agentic payments, with your rules." },
  { phase: "Live", color: "var(--success)", title: "CCTP bridge-in", body: "Live in Add funds: native USDC bridging into Arc through Circle Bridge Kit. Money arrives as USDC, not a wrapped copy. Bridge-out comes later." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Swap", body: "A quiet swap inside your balance: USDC, EURC and cirBTC. No trading screen, no noise." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Embeds", body: "VibeSquare tips and pay requests that any site or community can embed." },
  { phase: "Planned", color: "var(--fg-muted)", title: "Creator gigs", body: "Campaigns on Earn with apply-first curation: approved creators, escrowed budgets, instant settlement." },
  { phase: "Later", color: "var(--fg-faint)", title: "Mobile app", body: "VibeFlow in your pocket: Android and iOS, with your batches, schedules and balance wherever you are." },
  { phase: "Planned", color: "var(--fg-muted)", title: "$VIBE fee discount", body: "Holding $VIBE cuts the batch fee. The token serves the product, not the other way around." },
  { phase: "Later", color: "var(--fg-faint)", title: "Fiat last mile", body: "Bank and card payouts through licensed partners, once volume justifies it. Receiving stays instant on Arc." },
  { phase: "Later", color: "var(--fg-faint)", title: "VibeMarket", body: "The marketplace comes last: buy and sell services and digital goods, settled in USDC on Arc." },
];

const H = 4470;
const Y0 = 90;
const STEP = 250;
const stopY = (i: number) => Y0 + i * STEP;
const stopX = (i: number) => (i % 2 === 0 ? 320 : 680);

const ROAD_D = (() => {
  let d = `M ${stopX(0)} ${stopY(0)}`;
  for (let i = 1; i < ITEMS.length; i++) {
    d += ` C ${stopX(i - 1)} ${stopY(i - 1) + STEP / 2}, ${stopX(i)} ${stopY(i) - STEP / 2}, ${stopX(i)} ${stopY(i)}`;
  }
  const lx = stopX(ITEMS.length - 1);
  const ly = stopY(ITEMS.length - 1);
  d += ` C ${lx} ${ly + 125}, 500 ${ly + 95}, 500 4310`;
  return d;
})();

export default function RoadJourney() {
  const deskRef = useRef<HTMLDivElement>(null);
  const mobRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<SVGRectElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const updateBox = (box: HTMLElement | null, apply: (p: number) => void) => {
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const line = window.innerHeight * 0.62;
      const p = Math.min(1, Math.max(0, (line - rect.top) / rect.height));
      const prog = reduced ? 1 : p;
      apply(prog);
      box.querySelectorAll<HTMLElement>("[data-stop]").forEach((el) => {
        const frac = Number(el.dataset.stop || "0");
        if (prog >= frac - 0.012) el.classList.add("on");
      });
    };

    let ticking = false;
    const update = () => {
      ticking = false;
      updateBox(deskRef.current, (p) => {
        clipRef.current?.setAttribute("height", String(p * H));
      });
      updateBox(mobRef.current, (p) => {
        if (fillRef.current) fillRef.current.style.height = `${p * 100}%`;
      });
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const titleColor = (item: Item) =>
    item.title === "VibeMarket" ? "var(--fg-muted)" : item.color;

  return (
    <div>
      {/* Desktop: winding road */}
      <div
        ref={deskRef}
        className="relative mx-auto hidden w-full max-w-5xl md:block"
        style={{ aspectRatio: `1000 / ${H}` }}
      >
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox={`0 0 1000 ${H}`}
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <clipPath id="roadClip">
              <rect ref={clipRef} x="0" y="0" width="1000" height="0" />
            </clipPath>
          </defs>
          <path d={ROAD_D} stroke="var(--fg)" strokeOpacity="0.13" strokeWidth="46" strokeLinecap="round" />
          <g clipPath="url(#roadClip)">
            <path d={ROAD_D} stroke="var(--fg)" strokeWidth="46" strokeLinecap="round" />
            <path
              d={ROAD_D}
              stroke="#ffffff"
              strokeWidth="5"
              strokeDasharray="16 22"
              className="road-dash-anim"
            />
          </g>
          <polygon points="500,4376 476,4316 524,4316" fill="var(--fg)" />
        </svg>

        {ITEMS.map((item, i) => {
          const leftSide = stopX(i) === 320;
          const topPct = (stopY(i) / H) * 100;
          const leftPct = (stopX(i) / 1000) * 100;
          return (
            <div key={item.title}>
              <div
                className="absolute z-10"
                style={{ top: `${topPct}%`, left: `${leftPct}%`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  data-stop={stopY(i) / H}
                  className="rj-pin flex h-11 w-11 items-center justify-center rounded-[14px] border-[3px] border-white font-mono text-sm font-bold text-white"
                  style={{ background: item.color }}
                >
                  {String(i + 1).padStart(2, "0")}
                </div>
              </div>
              <div
                data-stop={stopY(i) / H}
                className="rj-banner vf-card absolute w-[30%] p-6"
                style={{
                  top: `${topPct}%`,
                  ...(leftSide ? { left: "0.5%" } : { right: "0.5%" }),
                }}
              >
                <p className="mb-2 text-xs font-bold" style={{ color: item.color }}>
                  {item.phase}
                </p>
                <h3 className="text-lg font-bold leading-snug tracking-tight" style={{ color: titleColor(item) }}>
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-muted)]">{item.body}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile: straight road, cards on the right */}
      <div ref={mobRef} className="relative md:hidden">
        <div className="absolute bottom-2 left-[17px] top-2 w-[10px] rounded-full bg-[var(--fg)] opacity-[0.13]" />
        <div
          ref={fillRef}
          className="absolute left-[17px] top-2 w-[10px] rounded-full bg-[var(--fg)]"
          style={{ height: "0%" }}
        />
        <div className="space-y-4">
          {ITEMS.map((item, i) => (
            <div key={item.title} className="relative flex gap-4">
              <div
                data-stop={(i + 0.5) / ITEMS.length}
                className="rj-pin relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border-[3px] border-white font-mono text-sm font-bold text-white"
                style={{ background: item.color }}
              >
                {String(i + 1).padStart(2, "0")}
              </div>
              <div
                data-stop={(i + 0.5) / ITEMS.length}
                className="rj-card vf-card flex-1 p-5"
              >
                <p className="mb-1.5 text-xs font-bold" style={{ color: item.color }}>
                  {item.phase}
                </p>
                <h3 className="text-base font-bold leading-snug tracking-tight" style={{ color: titleColor(item) }}>
                  {item.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Destination */}
      <div className="mx-auto mt-16 max-w-xl text-center">
        <p className="mb-3 text-xs font-bold tracking-widest text-[var(--fg-muted)]">THE DESTINATION</p>
        <p className="text-2xl font-bold tracking-tight">A dollar sent is a dollar received.</p>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
          Stablecoin payments for everyone, everywhere. That is where this road ends.
        </p>
      </div>
    </div>
  );
}
