"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ROUTES } from "@/constants/routes";

type Section = {
  name: string;
  href: string;
  icon: React.ReactNode;
};

const iconProps = {
  width: 28,
  height: 28,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

// Same icons and hrefs as the AppShell nav, in wheel order,
// clockwise from the top.
const SECTIONS: Section[] = [
  {
    name: "Home",
    href: ROUTES.HOME_PAGE,
    icon: (
      <svg {...iconProps}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.8V21h14V9.8" />
        <path d="M9.5 21v-6h5v6" />
      </svg>
    ),
  },
  {
    name: "Vibrain",
    href: ROUTES.VIBRAIN,
    icon: (
      <svg {...iconProps}>
        <path d="M3 12h4l3 8 4-16 3 8h4" />
      </svg>
    ),
  },
  {
    name: "Square",
    href: ROUTES.SQUARE,
    icon: (
      <svg {...iconProps}>
        <path d="M4 4h16v16H4z" />
        <path d="M4 12h16" />
        <path d="M12 4v16" />
      </svg>
    ),
  },
  {
    name: "Earn",
    href: ROUTES.EARN,
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v10" />
        <path d="M15.2 9.2c-.6-.8-1.8-1.2-3.2-1.2-1.9 0-3.2 1-3.2 2.2 0 2.9 6.6 1.6 6.6 4.4 0 1.2-1.5 2.2-3.4 2.2-1.5 0-2.8-.6-3.4-1.4" />
      </svg>
    ),
  },
  {
    name: "Dashboard",
    href: ROUTES.DASHBOARD,
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="3" width="7" height="7" />
        <rect x="14" y="3" width="7" height="7" />
        <rect x="14" y="14" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" />
      </svg>
    ),
  },
  {
    name: "Quick Pay",
    href: ROUTES.BULK_PAY,
    icon: (
      <svg {...iconProps}>
        <path d="M12 2 2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </svg>
    ),
  },
  {
    name: "AI",
    href: ROUTES.BULK_PAY_AI,
    icon: (
      <svg {...iconProps}>
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
      </svg>
    ),
  },
  {
    name: "CSV",
    href: ROUTES.BULK_PAY_UPLOAD,
    icon: (
      <svg {...iconProps}>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <path d="M17 8l-5-5-5 5" />
        <path d="M12 3v12" />
      </svg>
    ),
  },
  {
    name: "Scheduled",
    href: ROUTES.SCHEDULED,
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    ),
  },
  {
    name: "Profile",
    href: ROUTES.SOCIAL_PROFILE,
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="4" />
        <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" />
      </svg>
    ),
  },
];

const COUNT = SECTIONS.length;
const DETENT = 360 / COUNT;

function indexForAngle(angle: number): number {
  return ((Math.round(-angle / DETENT) % COUNT) + COUNT) % COUNT;
}

export function SectionWheel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [mounted, setMounted] = useState(false);
  const [angle, setAngle] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const angleRef = useRef(0);
  const pathnameRef = useRef(pathname);
  const audioRef = useRef<AudioContext | null>(null);
  const wheelAccRef = useRef(0);
  const wheelLockUntilRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    startPointerAngle: number;
    startAngle: number;
    startIndex: number;
    moved: boolean;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);

  pathnameRef.current = pathname;

  const currentIndex = SECTIONS.findIndex((s) => s.href === pathname);
  const selectedIndex = indexForAngle(angle);
  const selected = SECTIONS[selectedIndex];

  useEffect(() => {
    setMounted(true);
  }, []);

  const tick = useCallback(() => {
    if (reducedMotion) return;
    try {
      if (!audioRef.current) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return;
        audioRef.current = new Ctor();
      }
      const ctx = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = "square";
      osc.frequency.setValueAtTime(1800, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    } catch {
      // Audio is a nicety only; the wheel must keep working without it.
    }
  }, [reducedMotion]);

  // Live preview: navigate the page behind the wheel, keep it open.
  const previewTo = useCallback(
    (index: number) => {
      const href = SECTIONS[index].href;
      if (href !== pathnameRef.current) {
        router.push(href);
      }
    },
    [router],
  );

  const applyAngle = useCallback(
    (nextAngle: number, prevIndex: number) => {
      angleRef.current = nextAngle;
      setAngle(nextAngle);
      const nextIndex = indexForAngle(nextAngle);
      if (nextIndex !== prevIndex) {
        tick();
        previewTo(nextIndex);
      }
    },
    [previewTo, tick],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      const prevIndex = indexForAngle(angleRef.current);
      // Snap from the current resting detent so a press mid-animation
      // retargets cleanly from the nearest detent of the live angle.
      const base = Math.round(angleRef.current / DETENT) * DETENT;
      applyAngle(base - dir * DETENT, prevIndex);
    },
    [applyAngle],
  );

  const pointerAngleAt = useCallback(
    (clientX: number, clientY: number): number | null => {
      const el = discRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const x = clientX - (rect.left + rect.width / 2);
      const y = clientY - (rect.top + rect.height / 2);
      return (Math.atan2(y, x) * 180) / Math.PI;
    },
    [],
  );

  // Open: initialise rotation from the actual current pathname, lock
  // the page behind, prepare audio on this user gesture, focus dialog.
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const idx = SECTIONS.findIndex((s) => s.href === pathnameRef.current);
    const start = idx >= 0 ? -idx * DETENT : 0;
    angleRef.current = start;
    setAngle(start);
    wheelAccRef.current = 0;
    wheelLockUntilRef.current = 0;
    try {
      if (!audioRef.current) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (Ctor) audioRef.current = new Ctor();
      }
      if (audioRef.current?.state === "suspended") {
        void audioRef.current.resume();
      }
    } catch {
      // See tick(): audio failure must never break the wheel.
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => dialogRef.current?.focus());
    return () => {
      document.body.style.overflow = prevOverflow;
      cancelAnimationFrame(raf);
    };
  }, [open ]);

  // Keyboard: Escape closes only; arrows step one detent per press.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, step]);

  // Drag tracking lives on window, not on the disc, and never uses
  // pointer capture: capturing on the disc would retarget the
  // pointerup and swallow the click on node and hub buttons.
  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const pa = pointerAngleAt(e.clientX, e.clientY);
      if (pa === null) return;
      let delta = pa - drag.startPointerAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      if (Math.abs(delta) > 4) drag.moved = true;
      const next = drag.startAngle + delta;
      angleRef.current = next;
      setAngle(next);
    };
    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      if (drag.moved) {
        suppressClickUntilRef.current = performance.now() + 250;
      }
      const snapped = Math.round(angleRef.current / DETENT) * DETENT;
      applyAngle(snapped, drag.startIndex);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [open, applyAngle, pointerAngleAt]);

  if (!open || !mounted) return null;

  const transition =
    dragging || reducedMotion
      ? "none"
      : "transform 260ms var(--ease-settle)";

  const handleWheel = (e: React.WheelEvent) => {
    const now = performance.now();
    if (now < wheelLockUntilRef.current) return;
    wheelAccRef.current += e.deltaY;
    if (Math.abs(wheelAccRef.current) >= 50) {
      const dir = wheelAccRef.current > 0 ? 1 : -1;
      wheelAccRef.current = 0;
      wheelLockUntilRef.current = now + 180;
      step(dir as 1 | -1);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const pa = pointerAngleAt(e.clientX, e.clientY);
    if (pa === null) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startPointerAngle: pa,
      startAngle: angleRef.current,
      startIndex: indexForAngle(angleRef.current),
      moved: false,
    };
    setDragging(true);
  };

  const handleNodeClick = (index: number) => {
    if (performance.now() < suppressClickUntilRef.current) return;
    // Direct jump: select, navigate, close. No rotate-to-top first.
    if (index !== selectedIndex) tick();
    previewTo(index);
    onClose();
  };

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="All sections"
      tabIndex={-1}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 backdrop-blur outline-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onWheel={handleWheel}
    >
      <div
        className="relative"
        style={{
          width: "min(92vw, 520px)",
          height: "min(92vw, 520px)",
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Close button, top-right of the disc */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close section wheel"
          className="absolute right-1 top-1 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[var(--fg)] transition-colors hover:bg-[var(--glass-strong)] pressable"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        {/* Fixed notch at 12 o'clock */}
        <div className="pointer-events-none absolute left-1/2 top-0 z-20 flex -translate-x-1/2 flex-col items-center gap-1 pt-[5px]">
          <span className="block h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
          <span className="block h-3 w-[2px] bg-[var(--line)]" />
        </div>

        {/* Disc */}
        <div
          ref={discRef}
          className="absolute inset-0 cursor-grab touch-none rounded-full border border-[var(--line)] bg-[var(--glass-strong)] active:cursor-grabbing"
          onPointerDown={handlePointerDown}
        >
          {/* Inner flat surface inside the ring band */}
          <div className="pointer-events-none absolute inset-[14px] rounded-full bg-[var(--bg-raised)]" />

          {/* Rotating layer: tick marks and nodes */}
          <div
            className="absolute inset-0"
            style={{ transform: `rotate(${angle}deg)`, transition }}
          >
            {SECTIONS.map((section, i) => {
              const rad = (i * DETENT * Math.PI) / 180;
              const tickLeft = 50 + 47.5 * Math.sin(rad);
              const tickTop = 50 - 47.5 * Math.cos(rad);
              const nodeLeft = 50 + 38 * Math.sin(rad);
              const nodeTop = 50 - 38 * Math.cos(rad);
              const isSelected = i === selectedIndex;
              const isCurrent = i === currentIndex;
              return (
                <div key={section.href}>
                  <span
                    aria-hidden="true"
                    className="absolute block h-2.5 w-[2px] bg-[var(--line)]"
                    style={{
                      left: `${tickLeft}%`,
                      top: `${tickTop}%`,
                      transform: `translate(-50%, -50%) rotate(${i * DETENT}deg)`,
                    }}
                  />
                  <div
                    className="absolute"
                    style={{
                      left: `${nodeLeft}%`,
                      top: `${nodeTop}%`,
                      transform: "translate(-50%, -50%)",
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`Select ${section.name}`}
                      onClick={() => handleNodeClick(i)}
                      className={
                        "flex flex-col items-center justify-center gap-0.5 rounded-full border pressable " +
                        (isSelected
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--line)] bg-[var(--bg-raised)] text-[var(--fg)]")
                      }
                      style={{
                        width: "min(84px, 21vw)",
                        height: "min(84px, 21vw)",
                        minWidth: 72,
                        minHeight: 72,
                        transform: `rotate(${-angle}deg)`,
                        transition,
                      }}
                    >
                      <span aria-hidden="true">{section.icon}</span>
                      <span
                        aria-hidden="true"
                        className="block h-1.5 w-1.5 rounded-full"
                        style={{
                          background: isCurrent
                            ? isSelected
                              ? "#ffffff"
                              : "var(--accent)"
                            : "transparent",
                        }}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Hub: close only, never navigates */}
          <button
            type="button"
            onClick={() => {
              if (performance.now() < suppressClickUntilRef.current) return;
              onClose();
            }}
            aria-label="Close section wheel"
            className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full text-white pressable"
            style={{
              width: "min(150px, 38vw)",
              height: "min(150px, 38vw)",
              background: "var(--fg)",
              border: "2px solid var(--accent)",
            }}
          >
            <span aria-hidden="true">{selected.icon}</span>
            <span className="text-sm font-bold leading-tight">{selected.name}</span>
            <span
              className="font-mono text-[10px] uppercase tracking-widest"
              style={{ color: "rgba(255, 255, 255, 0.55)" }}
            >
              Tap to close
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
