import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Pale pill badge naming the section, shown at the right. */
  badge?: string;
  badgeIcon?: ReactNode;
  className?: string;
}

/**
 * RelayPay page header shape (Dec 9 2026): sentence-case bold H1,
 * one muted subtitle line, and a pale pill badge naming the section
 * on the right. On narrow screens the badge wraps under the title
 * block instead of colliding with it.
 */
export function PageHeader({
  title,
  subtitle,
  badge,
  badgeIcon,
  className = "",
}: PageHeaderProps) {
  return (
    <div
      className={
        "mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 sm:mb-8 " +
        className
      }
    >
      <div className="min-w-0">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight text-[var(--fg)]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1.5 max-w-md text-[15px] leading-relaxed text-[var(--fg-muted)]">
            {subtitle}
          </p>
        ) : null}
      </div>
      {badge ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--glass-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--fg-muted)]">
          {badgeIcon}
          {badge}
        </span>
      ) : null}
    </div>
  );
}
