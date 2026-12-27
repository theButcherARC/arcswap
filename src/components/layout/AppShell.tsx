"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AccountButton } from "@/components/wallet/AccountButton";
import { PasswordPrompt } from "@/components/auth/PasswordPrompt";
import { ConsentPrompt } from "@/components/auth/ConsentPrompt";
import { BackupLoginPrompt } from "@/components/auth/BackupLoginPrompt";
import { IdentityPrompt } from "@/components/auth/IdentityPrompt";
import { NetworkSwitcher } from "@/components/wallet/NetworkSwitcher";
import { LogoMark } from "@/components/brand/Logo";
import { SectionWheel } from "@/components/layout/SectionWheel";
import { Toaster } from "sonner";
import { ROUTES } from "@/constants/routes";

type NavItem = {
  label: string;
  href: string;
  icon: React.ReactNode;
};

const iconProps = {
  width: 15,
  height: 15,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/* Main sections in the top pill nav (RelayPay shell, Dec 10 2026).
   Every other section (AI, CSV Upload, Scheduled, Profile) lives in
   the Section Wheel, which is the mobile nav as well. */
const PILL_NAV: NavItem[] = [
  {
    label: "Home",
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
    label: "Vibrain",
    href: ROUTES.VIBRAIN,
    icon: (
      <svg {...iconProps}>
        <path d="M3 12h4l3 8 4-16 3 8h4" />
      </svg>
    ),
  },
  {
    label: "Square",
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
    label: "Get Paid",
    href: ROUTES.GET_PAID,
    icon: (<svg {...iconProps}><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>),
  },
  {
    label: "Earn",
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
    label: "Dashboard",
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
    label: "Quick Pay",
    href: ROUTES.BULK_PAY,
    icon: (
      <svg {...iconProps}>
        <path d="M12 2 2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </svg>
    ),
  },
];

function WheelButton({
  onClick,
  inPill = false,
}: {
  onClick: () => void;
  inPill?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="All sections"
      className={
        inPill
          ? "ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-raised)] text-[var(--fg-muted)] shadow-[0_2px_8px_rgba(11,13,22,0.08)] transition-colors hover:text-[var(--fg)] pressable"
          : "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--bg-raised)] text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)] active:bg-black/[0.04] pressable"
      }
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.8" />
        <circle cx="12" cy="12" r="1.8" />
        <circle cx="19" cy="12" r="1.8" />
      </svg>
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [wheelOpen, setWheelOpen] = useState(false);
  const pathname = usePathname() || "";

  return (
    <div className="min-h-dvh bg-[var(--bg)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-full focus:border focus:border-[var(--line)] focus:bg-[var(--bg-raised)] focus:px-4 focus:text-sm focus:font-semibold focus:text-[var(--fg)]"
      >
        Skip to main content
      </a>
      {/* Top bar (RelayPay shell, Dec 10 2026): no sidebar, no drawer.
          Logo left, pill nav center on wide screens, wallet cluster
          right. On smaller screens the pill hides and the wheel
          button beside the wallet is the navigation. */}
      <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[var(--bg-raised)]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6">
          <Link
            href={ROUTES.HOME}
            className="flex shrink-0 items-center gap-2.5"
            aria-label="VibeFlow home"
          >
            <LogoMark size={28} />
            <span className="text-base font-semibold tracking-tight text-[var(--fg)]">
              VibeFlow
            </span>
          </Link>

          {/* Pill nav: wide screens only */}
          <nav
            className="mx-auto hidden items-center gap-1 rounded-full bg-[var(--glass-strong)] p-[5px] xl:flex"
            aria-label="App"
          >
            {PILL_NAV.map((item) => {
              const active =
                item.href === ROUTES.BULK_PAY
                  ? pathname.startsWith(ROUTES.BULK_PAY)
                  : pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors duration-150 pressable " +
                    (active
                      ? "bg-[var(--bg-raised)] font-bold text-[var(--fg)] shadow-[0_2px_8px_rgba(11,13,22,0.08)]"
                      : "text-[var(--fg-muted)] hover:text-[var(--fg)]")
                  }
                >
                  <span className={active ? "text-[var(--accent)]" : "text-[var(--fg-faint)]"}>
                    {item.icon}
                  </span>
                  {item.label}
                </Link>
              );
            })}
            <WheelButton onClick={() => setWheelOpen(true)} inPill />
          </nav>

          {/* Right cluster */}
          <div className="ml-auto flex shrink-0 items-center gap-2.5 xl:ml-0">
            <div className="hidden md:block">
              <NetworkSwitcher />
            </div>
            <span className="xl:hidden">
              <WheelButton onClick={() => setWheelOpen(true)} />
            </span>
            <AccountButton />
          </div>
        </div>
      </header>

      {/* Mandatory backup password prompt (Phase C2): returns each
          session until the password is set. */}
      <div className="onboarding-stack">
        <ConsentPrompt />
        <PasswordPrompt />
        <BackupLoginPrompt />
        <IdentityPrompt />
      </div>

      {/* Content: pages own their centered containers and their own
          main landmark, so this wrapper is only the skip-link target,
          not a second main. */}
      <div id="main-content" tabIndex={-1} className="outline-none">
        {children}
      </div>

      {/* Section wheel: lives here so it survives app-page
          navigations underneath it and keeps its rotation state. */}
      <SectionWheel open={wheelOpen} onClose={() => setWheelOpen(false)} />

      {/* Back to website rides under the open wheel (the top bar has
          no clean room for it). Rendered by the shell, above the
          wheel overlay, so SectionWheel itself stays untouched. */}
      {wheelOpen ? (
        <Link
          href={ROUTES.HOME}
          className="fixed inset-x-0 bottom-6 z-[90] mx-auto w-fit text-sm font-medium text-white underline-offset-4 transition-opacity hover:underline active:opacity-70"
        >
          Back to website
        </Link>
      ) : null}

      {/* Toasts: undo windows for destructive actions only (row remove,
          scheduled cancel). Light theme pinned (never "system") and
          richColors off so toasts stay inside the locked design
          tokens. */}
      <Toaster
        position="top-center"
        theme="light"
        richColors={false}
        toastOptions={{
          classNames: {
            toast:
              "!bg-[var(--bg-raised)] !border-[var(--line)] !text-[var(--fg)] !shadow-none",
            description: "!text-[var(--fg-muted)]",
            actionButton: "!bg-[var(--accent)] !text-white",
          },
        }}
      />
    </div>
  );
}
