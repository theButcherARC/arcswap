import Link from "next/link";
import { CONSENT_EFFECTIVE, CONSENT_VERSION } from "@/lib/consent";
import { ROUTES } from "@/constants/routes";

/**
 * Shared shell for the public Terms and Privacy pages
 * (Haroon order, 2026-12-20). Interior system: page header,
 * one white card, plain sections. Version and effective date
 * are shown at the top and match the consent record.
 */
export function LegalPage({
  title,
  subtitle,
  sections,
}: {
  title: string;
  subtitle: string;
  sections: { heading: string; body: string[] }[];
}) {
  return (
    <main className="min-h-screen bg-[var(--bg)] px-4 pb-20 pt-28 text-[var(--fg)] sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-faint)]">
          Version {CONSENT_VERSION}, effective {CONSENT_EFFECTIVE}
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)] sm:text-base">
          {subtitle}
        </p>

        <article className="vf-card mt-8 p-5 sm:p-7">
          {sections.map((section, i) => (
            <section
              key={section.heading}
              className={i > 0 ? "mt-7 border-t border-[var(--line)] pt-7" : ""}
            >
              <h2 className="text-lg font-bold leading-snug">{section.heading}</h2>
              {section.body.map((paragraph) => (
                <p
                  key={paragraph.slice(0, 40)}
                  className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]"
                >
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </article>

        <p className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link
            href={ROUTES.TERMS}
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--fg-muted)] underline underline-offset-4"
          >
            Terms of Service
          </Link>
          <Link
            href={ROUTES.PRIVACY}
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--fg-muted)] underline underline-offset-4"
          >
            Privacy Policy
          </Link>
          <Link
            href={ROUTES.WELCOME}
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]"
          >
            Back to VibeFlow
          </Link>
        </p>
      </div>
    </main>
  );
}
