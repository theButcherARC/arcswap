"use client";

import Link from 'next/link';
import { HeaderVolume } from './HeaderVolume';
import { LogoMark } from '@/components/brand/Logo';
import { ROUTES } from '@/constants/routes';

export function Header() {

  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg-raised)_86%,transparent)] backdrop-blur-2xl">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-[var(--header-h)] items-center justify-between gap-3 sm:gap-6">
          {/* Logo */}
          <Link href={ROUTES.HOME} className="flex shrink-0 items-center gap-2.5 group">
            <span className="transition-opacity duration-300 group-hover:opacity-80">
              <LogoMark size={40} />
            </span>
            <span className="hidden sm:inline font-semibold text-lg tracking-tight text-[var(--fg)]">
              VibeFlow
            </span>
          </Link>

          {/* Live Arc volume (Haroon, Oct 29: replaces the Home button) */}
          <div className="hidden flex-1 justify-center min-[560px]:flex">
            <HeaderVolume />
          </div>

          {/* Right Side */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            <a
              href="https://x.com/The_Last_Dip"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:block text-[var(--fg-faint)] hover:text-[var(--fg)] transition-colors p-2"
              aria-label="Follow us on X"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
            {/* Sign in and Sign up are the only doors (Haroon,
                2026-12-13). Both land on /welcome; Sign up carries
                the mode so the screen copy matches the intent. */}
            <Link
              href={ROUTES.WELCOME}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap px-2 text-sm font-semibold text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)] pressable sm:px-3"
            >
              Sign in
            </Link>
            <Link
              href={ROUTES.WELCOME + "?mode=signup"}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--fg)] px-4 text-sm font-semibold text-[var(--bg-raised)] transition-opacity hover:opacity-85 pressable sm:px-5"
            >
              Sign up
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
