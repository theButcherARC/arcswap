"use client";

import { useLinkAccount, usePrivy } from "@privy-io/react-auth";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { requireVibeId } from "@/lib/access";

/**
 * Connect-X prompt for VibeID-gated surfaces (Phase C1).
 *
 * A Google-only account is a real account; the VibeID surfaces are
 * the one locked door, and this prompt is the key shown inline at
 * the point of use, never a dead end. Renders nothing when the
 * account already passes the shared VibeID gate (requireVibeId), so
 * gated surfaces can mount it unconditionally.
 */
export function ConnectXPrompt({
  title = "Connect X to unlock your VibeID",
  subtitle = "Your VibeID comes from your X username. Connect X once and people can pay you by your handle instead of a raw address.",
  compact = false,
}: {
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const { ready, authenticated, user } = usePrivy();
  const { linkTwitter } = useLinkAccount();

  const gate = requireVibeId(user, { authenticated });
  if (!ready || gate.allowed || gate.reason === "signed-out") return null;

  const button = (
    <button
      type="button"
      onClick={() => linkTwitter()}
      className="vf-btn-primary vf-btn-primary-auto pressable min-h-[44px]"
    >
      Connect X
    </button>
  );

  if (compact) {
    return (
      <div className="vf-card-sub flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="min-w-[220px] flex-1 text-sm leading-relaxed text-[var(--fg-muted)]">
          <span className="font-semibold text-[var(--fg)]">{title}.</span>{" "}
          {subtitle}
        </p>
        {button}
      </div>
    );
  }

  return (
    <section className="vf-card p-6">
      <SectionHeader
        icon={
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
          </svg>
        }
        title={title}
        subtitle={subtitle}
      />
      <div className="mt-5">{button}</div>
    </section>
  );
}
