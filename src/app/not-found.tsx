import Link from "next/link";

// Route-level not-found state (quality plan section 3): says what
// happened and gives the next step.
export default function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      <h1 className="text-2xl font-bold">This page does not exist</h1>
      <p className="mt-3 text-sm" style={{ color: "var(--fg-muted)" }}>
        The link may be old or typed wrong. Go back to the home page and
        open what you need from there.
      </p>
      <Link href="/" className="vf-btn-primary mt-6 inline-flex items-center px-6">
        Go to home
      </Link>
    </main>
  );
}
