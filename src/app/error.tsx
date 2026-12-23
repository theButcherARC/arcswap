"use client";

// Route-level error state (quality plan section 3 and 7): honest
// failure with a way out, never a blank screen or a stack trace.
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      <h1 className="text-2xl font-bold">Something broke on this screen</h1>
      <p className="mt-3 text-sm" style={{ color: "var(--fg-muted)" }}>
        Your wallet and money are not affected. Try loading the screen
        again. If it keeps failing, wait a minute and come back.
      </p>
      <button type="button" onClick={reset} className="vf-btn-primary mt-6 px-6">
        Try again
      </button>
    </main>
  );
}
