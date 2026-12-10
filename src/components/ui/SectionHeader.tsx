import type { ReactNode } from "react";

interface SectionHeaderProps {
  /** Stroke icon rendered at 20px inside the chip. */
  icon: ReactNode;
  title: string;
  subtitle?: string;
  /** Ghost button or count badge at the right of the header row. */
  right?: ReactNode;
  className?: string;
}

/**
 * Card section header (RelayPay system, Dec 9 2026): 42px icon chip
 * in --accent-soft, bold sentence-case title, muted subtitle under
 * it, and an optional ghost action or badge at the right.
 */
export function SectionHeader({
  icon,
  title,
  subtitle,
  right,
  className = "",
}: SectionHeaderProps) {
  return (
    <div
      className={"flex flex-wrap items-start justify-between gap-3 " + className}
    >
      <div className="flex min-w-[220px] flex-1 items-start gap-3.5">
        <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-snug text-[var(--fg)]">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-sm text-[var(--fg-muted)]">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}
