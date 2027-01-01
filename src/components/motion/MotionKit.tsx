"use client";

// Copy-in animation components, Haroon order 2027-01-01.
// React Bits, Magic UI, Animate UI aur affectUI npm package nahi hain,
// copy-in registry hain. Yahan unke khayal par apna code hai, kisi ka
// code copy nahi: BlurText aur Marquee (React Bits khayal), BorderBeam
// aur AnimatedList (Magic UI khayal), AnimatedToggle (Animate UI khayal),
// AgentProgress (affectUI khayal, sirf progress rows, dashboard nahi).
// Liquid Glass React sirf React 19 hai, app React 18 hai, is liye
// LiquidGlass CSS backdrop-filter se hai. Motion spring har jagah.
import { motion, useReducedMotion } from "motion/react";
import { springGentle, springSnappy, SETTLE_POINTS } from "@/lib/motionTokens";

export function LiquidGlass({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[24px] border border-white/50 bg-white/55 shadow-[0_10px_30px_rgba(11,13,22,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl backdrop-saturate-150 ${className}`}
    >
      {children}
    </div>
  );
}

export function BorderBeam({ className = "" }: { className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`}>
      <motion.span
        className="absolute h-24 w-24 rounded-full bg-[var(--accent)] opacity-25 blur-2xl"
        animate={{ offsetDistance: ["0%", "100%"] } as never}
        style={{ offsetPath: "rect(0 auto auto 0 round 24px)" } as never}
        transition={{ duration: 7, repeat: Infinity, ease: "linear" }}
      />
    </span>
  );
}

export function Marquee({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={`overflow-hidden ${className}`} aria-hidden="true">
      <motion.div
        className="flex w-max gap-8"
        animate={reduce ? undefined : { x: ["0%", "-50%"] }}
        transition={{ duration: 28, repeat: Infinity, ease: "linear" }}
      >
        <div className="flex gap-8">{children}</div>
        <div className="flex gap-8">{children}</div>
      </motion.div>
    </div>
  );
}

export function BlurText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <span className={className}>
      {text.split(" ").map((word, i) => (
        <motion.span
          key={i}
          className="inline-block"
          initial={reduce ? false : { opacity: 0, filter: "blur(8px)", y: 8 }}
          whileInView={{ opacity: 1, filter: "blur(0px)", y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ ...springGentle, delay: i * 0.05 }}
        >
          {word}
          {i < text.split(" ").length - 1 ? "\u00A0" : ""}
        </motion.span>
      ))}
    </span>
  );
}

export function AnimatedList({
  children,
  className = "",
}: {
  children: React.ReactNode[];
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={className}>
      {children.map((child, i) => (
        <motion.div
          key={i}
          initial={reduce ? false : { opacity: 0, y: 14, scale: 0.98 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, margin: "-30px" }}
          transition={{ ...springGentle, delay: i * 0.07 }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}

export function AnimatedToggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors duration-200 ${
        on ? "bg-[var(--accent)]" : "bg-[var(--glass-strong)]"
      }`}
    >
      <motion.span
        layout
        transition={springSnappy}
        className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow ${
          on ? "right-1" : "left-1"
        }`}
      />
    </button>
  );
}

export function AgentProgress({
  steps,
}: {
  steps: { label: string; state: "done" | "active" | "waiting" }[];
}) {
  const reduce = useReducedMotion();
  return (
    <ol className="space-y-2">
      {steps.map((step, i) => (
        <motion.li
          key={step.label}
          initial={reduce ? false : { opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, ease: SETTLE_POINTS, delay: i * 0.08 }}
          className="flex items-center gap-3 text-sm"
        >
          <span
            aria-hidden="true"
            className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
              step.state === "done"
                ? "bg-[var(--success)] text-white"
                : step.state === "active"
                  ? "animate-pulse bg-[var(--accent)] text-white"
                  : "bg-[var(--glass-strong)] text-[var(--fg-faint)]"
            }`}
          >
            {step.state === "done" ? "\u2713" : i + 1}
          </span>
          <span className={step.state === "waiting" ? "text-[var(--fg-faint)]" : "text-[var(--fg)]"}>
            {step.label}
          </span>
        </motion.li>
      ))}
    </ol>
  );
}
