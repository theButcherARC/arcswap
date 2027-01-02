"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/appFetch";

type Link = {
  id: string; slug: string; referenceCode: string; title: string;
  amount: string; fee: string; paidAmount: string; remaining: string;
  status: string; dueAt: string | null; expiresAt: string | null;
  payments: { txHash: string; amount: string; paidAt: string; explorer: string }[];
  events: { kind: string; detail: string | null; createdAt: string }[];
};

const inputCls =
  "w-full rounded-[14px] border border-[var(--line)] bg-white px-4 py-3 text-base outline-none focus:ring-2 focus:ring-[var(--accent)]";

export default function GetPaidPage() {
  const [links, setLinks] = useState<Link[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "", description: "", amount: "", scope: "", terms: "",
    clientName: "", invoiceNumber: "", dueAt: "", expiresAt: "",
  });

  const load = useCallback(async () => {
    const res = await authFetch("/api/pay-links");
    const data = await res.json().catch(() => null);
    if (res.ok) setLinks(data.links ?? []);
    else setNote(data?.error ?? "Sign in to see your payment links");
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setNote(null);
    const res = await authFetch("/api/pay-links", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) { setNote(data?.error ?? "Could not create the link"); return; }
    setForm({ title: "", description: "", amount: "", scope: "", terms: "", clientName: "", invoiceNumber: "", dueAt: "", expiresAt: "" });
    setNote("Link ready. Copy it and send it to your client.");
    load();
  }

  async function act(id: string, action: string) {
    await authFetch("/api/pay-links/" + id, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, days: 30 }),
    });
    load();
  }

  function downloadProofPack() {
    const rows = [["Reference", "Title", "Amount USDC", "Paid USDC", "Status", "Tx", "Paid at"]];
    for (const l of links) {
      if (!l.payments.length) rows.push([l.referenceCode, l.title, l.amount, l.paidAmount, l.status, "", ""]);
      for (const p of l.payments) rows.push([l.referenceCode, l.title, l.amount, p.amount, l.status, p.txHash, String(p.paidAt)]);
    }
    const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "vibeflow-proof-pack.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const totalPaid = links.reduce((s, l) => s + Number(l.paidAmount || 0), 0);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-20 pt-10 sm:px-6">
      <p className="mono-label">Get Paid Link</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Get paid from abroad</h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Make a named payment link. Your client opens it, sees the work,
        the terms and the exact total before paying, and pays in USDC on Arc.
        A payment counts only after it is verified onchain.
      </p>

      <form onSubmit={create} className="vf-card mt-8 space-y-4 p-6">
        <h2 className="text-lg font-semibold">New payment link</h2>
        <label className="block text-sm font-semibold">Title
          <input className={inputCls} value={form.title} required maxLength={120}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Logo design for your startup" /></label>
        <label className="block text-sm font-semibold">What the client is paying for
          <textarea className={inputCls} value={form.description} required maxLength={600} rows={3}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Final logo files, source files and two revisions" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Amount (USDC)
            <input className={inputCls} value={form.amount} required inputMode="decimal"
              onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="250" /></label>
          <label className="block text-sm font-semibold">Client name (private)
            <input className={inputCls} value={form.clientName} maxLength={80}
              onChange={(e) => setForm({ ...form, clientName: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Due date
            <input type="date" className={inputCls} value={form.dueAt}
              onChange={(e) => setForm({ ...form, dueAt: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Link expires
            <input type="date" className={inputCls} value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Invoice number (optional)
            <input className={inputCls} value={form.invoiceNumber} maxLength={40}
              onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} /></label>
        </div>
        <label className="block text-sm font-semibold">Scope and timeline
          <textarea className={inputCls} value={form.scope} maxLength={600} rows={2}
            onChange={(e) => setForm({ ...form, scope: e.target.value })}
            placeholder="Delivery in 5 days. Done means final files shared and approved." /></label>
        <label className="block text-sm font-semibold">Payment terms
          <textarea className={inputCls} value={form.terms} maxLength={600} rows={2}
            onChange={(e) => setForm({ ...form, terms: e.target.value })}
            placeholder="Full payment before final files. Partial payments are tracked on this link." /></label>
        <p className="text-sm text-[var(--fg-muted)]">
          VibeFlow fee on this link: <span className="font-mono">0.00 USDC</span>.
          The client pays the amount above, plus the small Arc network fee shown by their wallet.
        </p>
        <button disabled={busy} className="vf-btn-primary pressable w-full min-h-[54px]">
          {busy ? "Creating..." : "Create payment link"}
        </button>
        {note && <p className="text-sm text-[var(--fg-muted)]" role="status">{note}</p>}
      </form>

      <section className="vf-card mt-6 p-6" aria-label="Proof Pack">
        <h2 className="text-lg font-semibold">Proof Pack</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
          Total verified received through your links:{" "}
          <span className="font-mono font-semibold text-[var(--fg)]">{totalPaid.toFixed(2)} USDC</span>.
          Download your income statement with reference codes and transaction proof.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[var(--fg-muted)]" lang="ur">
          Pakistan rehnumai: bank mein paisa late waqt PRC (Proceeds Realization Certificate)
          zaroor mangain aur purpose code 9186 check karain, ye freelancing aur IT services
          ki aamdani ka code hai. Ghalat code par tax zyada kat sakta hai. Ye rehnumai hai,
          tax mashwara nahi, apne bank ya tax advisor se confirm karain.
        </p>
        <button onClick={downloadProofPack} className="vf-btn-primary vf-btn-primary-auto pressable mt-4 min-h-[44px]">
          Download income statement (CSV)
        </button>
      </section>

      <section className="mt-8 space-y-4" aria-label="Your links">
        <h2 className="text-lg font-semibold">Your links</h2>
        {!links.length && <p className="text-sm text-[var(--fg-muted)]">No links yet. Your first link will appear here with its status history.</p>}
        {links.map((l) => {
          const url = typeof window !== "undefined" ? window.location.origin + "/pay/" + l.slug : "/pay/" + l.slug;
          return (
            <article key={l.id} className="vf-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{l.title}</h3>
                <span className="rounded-full bg-[var(--glass-strong)] px-3 py-1 text-xs font-semibold">{l.status.replace("_", " ")}</span>
              </div>
              <p className="mt-2 font-mono text-sm">
                {l.paidAmount} / {l.amount} USDC paid, {l.remaining} remaining
              </p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">Reference {l.referenceCode}</p>
              <p className="mt-2 break-all text-sm text-[var(--accent-strong)]">{url}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="vf-btn-primary vf-btn-primary-auto pressable min-h-[44px]"
                  onClick={() => navigator.clipboard?.writeText(url)}>Copy link</button>
                <a className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-4 text-sm font-semibold" target="_blank" rel="noreferrer"
                  href={"https://wa.me/?text=" + encodeURIComponent("Payment link for " + l.title + ": " + url)}>WhatsApp</a>
                <a className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-4 text-sm font-semibold" target="_blank" rel="noreferrer"
                  href={"https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent("Payment link for " + l.title)}>Telegram</a>
                {l.status === "paused"
                  ? <button className="pressable min-h-[44px] rounded-full border border-[var(--line)] px-4 text-sm font-semibold" onClick={() => act(l.id, "resume")}>Resume</button>
                  : <button className="pressable min-h-[44px] rounded-full border border-[var(--line)] px-4 text-sm font-semibold" onClick={() => act(l.id, "pause")}>Pause</button>}
                <button className="pressable min-h-[44px] rounded-full border border-[var(--line)] px-4 text-sm font-semibold" onClick={() => act(l.id, "renew")}>Renew 30 days</button>
              </div>
              {!!l.events.length && (
                <ul className="mt-4 space-y-1 border-t border-[var(--line)] pt-3 text-xs text-[var(--fg-muted)]">
                  {l.events.slice(0, 6).map((e, i) => (
                    <li key={i}>{new Date(e.createdAt).toLocaleString()}: {e.detail ?? e.kind}</li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </section>
    </main>
  );
}
