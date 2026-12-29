"use client";

import { authFetch } from "@/lib/appFetch";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

/**
 * V1.1 draft surfaces. Every form here saves a draft or a policy
 * only. No form locks, collects or sends money, and the copy on
 * each page says exactly that.
 */

interface DraftItem { id: string; title?: string; handle?: string; status: string; rewardAmount?: string; goalAmount?: string }

function useDrafts(url: string, key: string) {
  const [items, setItems] = useState<DraftItem[] | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await authFetch(url);
      if (!res.ok) { setItems([]); return; }
      const data = await res.json();
      setItems(Array.isArray(data[key]) ? data[key] : []);
    } catch { setItems([]); }
  }, [url, key]);
  useEffect(() => { void load(); }, [load]);
  return { items, load };
}

async function postJson(url: string, body: unknown): Promise<boolean> {
  try {
    const res = await authFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(data.error || "Could not save. Try again."); return false; }
    return true;
  } catch { toast.error("Could not save. Check your connection and try again."); return false; }
}

const labelCls = "mb-1.5 block text-sm font-semibold text-[var(--fg)]";

export function BountyDraftForm() {
  const { items, load } = useDrafts("/api/earn/bounties", "bounties");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reward, setReward] = useState("");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Draft a bounty</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Drafts are private to you. Nothing is listed and no money is locked until the escrow
        contract is live and you fund it by signing yourself.
      </p>
      <div className="mt-5 space-y-4">
        <div><label className={labelCls} htmlFor="b-title">Title</label>
          <input id="b-title" className="vf-input w-full" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Design a landing hero for our Arc app" /></div>
        <div><label className={labelCls} htmlFor="b-desc">What done looks like</label>
          <textarea id="b-desc" className="vf-input w-full" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} placeholder="Deliverables, format, and how approval will be judged." /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={labelCls} htmlFor="b-reward">Reward (USDC)</label>
            <input id="b-reward" className="vf-input w-full" inputMode="decimal" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="100" /></div>
          <div><label className={labelCls} htmlFor="b-deadline">Deadline (optional)</label>
            <input id="b-deadline" type="date" className="vf-input w-full" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
        </div>
        <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable"
          onClick={async () => {
            setBusy(true);
            const ok = await postJson("/api/earn/bounties", {
              title, description, rewardAmount: Number(reward),
              deadlineAt: deadline ? new Date(deadline).toISOString() : undefined,
            });
            setBusy(false);
            if (ok) { toast.success("Bounty draft saved. Escrow is not live yet, so nothing is listed."); setTitle(""); setDescription(""); setReward(""); setDeadline(""); void load(); }
          }}>
          {busy ? "Saving..." : "Save bounty draft"}
        </button>
      </div>
      {items && items.length > 0 && (
        <div className="mt-6 divide-y divide-[var(--line)]">
          {items.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-3 py-3">
              <p className="text-sm font-medium text-[var(--fg)]">{b.title}</p>
              <p className="font-mono text-sm text-[var(--fg-muted)]">{b.rewardAmount} USDC · {b.status}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function GiveDraftForm() {
  const { items, load } = useDrafts("/api/give/campaigns", "campaigns");
  const [title, setTitle] = useState("");
  const [cause, setCause] = useState("");
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Draft a campaign</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Drafts are private to you and collect nothing. Donations open only when the giving rail
        is live with public receipts for every donation.
      </p>
      <div className="mt-5 space-y-4">
        <div><label className={labelCls} htmlFor="g-title">Title</label>
          <input id="g-title" className="vf-input w-full" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="School kits for 50 students" /></div>
        <div><label className={labelCls} htmlFor="g-cause">The cause, plainly</label>
          <textarea id="g-cause" className="vf-input w-full" rows={4} value={cause} onChange={(e) => setCause(e.target.value)} maxLength={2000} placeholder="Who it helps, what the money buys, and how you will show the receipts." /></div>
        <div><label className={labelCls} htmlFor="g-goal">Goal (USDC)</label>
          <input id="g-goal" className="vf-input w-full" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="500" /></div>
        <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable"
          onClick={async () => {
            setBusy(true);
            const ok = await postJson("/api/give/campaigns", { title, cause, goalAmount: Number(goal) });
            setBusy(false);
            if (ok) { toast.success("Campaign draft saved. Donations are not live yet."); setTitle(""); setCause(""); setGoal(""); void load(); }
          }}>
          {busy ? "Saving..." : "Save campaign draft"}
        </button>
      </div>
      {items && items.length > 0 && (
        <div className="mt-6 divide-y divide-[var(--line)]">
          {items.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-3">
              <p className="text-sm font-medium text-[var(--fg)]">{c.title}</p>
              <p className="font-mono text-sm text-[var(--fg-muted)]">{c.goalAmount} USDC · {c.status}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CreatorApplicationForm() {
  const { items, load } = useDrafts("/api/gigs/applications", "applications");
  const [handle, setHandle] = useState("");
  const [pitch, setPitch] = useState("");
  const [links, setLinks] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = items?.some((a) => a.status === "pending");
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Apply as a creator</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Applications are reviewed by a human. No gig is listed or promised yet, and applying
        costs nothing.
      </p>
      {pending ? (
        <p className="mt-5 text-sm font-medium text-[var(--fg)]">Your application is in review. We will announce the first gigs in the Square when they open.</p>
      ) : (
        <div className="mt-5 space-y-4">
          <div><label className={labelCls} htmlFor="c-handle">VibeID handle</label>
            <input id="c-handle" className="vf-input w-full" value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={31} placeholder="@yourhandle" /></div>
          <div><label className={labelCls} htmlFor="c-pitch">What you make</label>
            <textarea id="c-pitch" className="vf-input w-full" rows={4} value={pitch} onChange={(e) => setPitch(e.target.value)} maxLength={1000} placeholder="Videos, threads, design, community work. Say what you have already shipped." /></div>
          <div><label className={labelCls} htmlFor="c-links">Portfolio links (one per line, up to 3)</label>
            <textarea id="c-links" className="vf-input w-full" rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://x.com/you/status/..." /></div>
          <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable"
            onClick={async () => {
              setBusy(true);
              const ok = await postJson("/api/gigs/applications", {
                handle, pitch,
                links: links.split("\n").map((l) => l.trim()).filter(Boolean),
              });
              setBusy(false);
              if (ok) { toast.success("Application sent for review."); void load(); }
            }}>
            {busy ? "Sending..." : "Send application"}
          </button>
        </div>
      )}
    </div>
  );
}
