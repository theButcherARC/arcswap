"use client";

import { authFetch } from "@/lib/appFetch";
import { useCallback, useEffect, useState } from "react";
import { useAccount, useSignMessage } from "wagmi";
import { TipButton } from "@/components/square/TipButton";
import { SquareRequests } from "@/components/square/SquareRequests";
import { PageHeader } from "@/components/ui/PageHeader";
import { ConnectXPrompt } from "@/components/auth/ConnectXPrompt";

type Post = {
  id: string;
  walletAddress: string;
  handle: string | null;
  content: string;
  createdAt: string;
};

const MAX_CONTENT = 500;
const PAGE_SIZE = 50;

function shortAddr(a: string): string {
  return a.slice(0, 6) + "..." + a.slice(-4);
}
function timeAgo(iso: string): string {
  const sec = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return sec + "s";
  if (sec < 3600) return Math.round(sec / 60) + "m";
  if (sec < 86400) return Math.round(sec / 3600) + "h";
  return Math.round(sec / 86400) + "d";
}

export function SquareFeed() {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [posts, setPosts] = useState<Post[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/square/posts", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { posts: Post[] };
      setPosts(json.posts);
      setLoaded(true);
    } catch {
      // Keep showing the last good feed.
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [load]);

  async function publish() {
    const content = draft.trim();
    if (!content || !address || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const timestamp = Date.now();
      const message = "VibeSquare post\n" + timestamp + "\n" + content;
      const signature = await signMessageAsync({ message });
      const res = await authFetch("/api/square/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, content, signature, timestamp }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Post failed");
      setPosts((prev) => [json.post as Post, ...prev]);
      setDraft("");
      setNote("Posted. It is live in the Square.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Post failed, try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="VibeSquare"
        subtitle="The people layer talking. Posts are signed by your wallet, no gas, no transaction. Tip any post in USDC, straight to its author, and settle pay requests in one tap."
        badge="V1"
      />

      {/* Composer */}
      <div className="vf-card mb-10 p-5 transition-colors focus-within:border-[var(--accent)] sm:p-6">
        {isConnected ? (
          <>
            <textarea
              aria-label="Post to the Square"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_CONTENT}
              rows={3}
              placeholder="Post to the Square"
              className="vf-input w-full resize-none px-4 py-3 leading-relaxed outline-none placeholder:text-[var(--fg-faint)]"
            />
            <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3">
              <span className="text-xs font-medium text-[var(--fg-faint)]">
                {draft.length} / {MAX_CONTENT} . POSTING AS{" "}
                {address ? shortAddr(address).toUpperCase() : ""}
              </span>
              <button
                onClick={publish}
                disabled={busy || !draft.trim()}
                className="vf-btn-primary vf-btn-primary-auto pressable"
              >
                {busy ? "Signing..." : "Post"}
              </button>
            </div>
          </>
        ) : (
          <p className="py-2 text-sm text-[var(--fg-muted)]">
            Sign in to post. Your VibeFlow wallet signs your posts.
          </p>
        )}
        {note && (
          <p className="mt-3 text-xs text-[var(--fg-muted)]">{note}</p>
        )}
      </div>

      {/* Square posting identity is VibeID-gated: Google-only accounts
          post as an address until they connect X (Phase C1). */}
      <div className="mb-10 empty:hidden">
        <ConnectXPrompt
          compact
          subtitle="Connect X so your posts carry your handle instead of a raw address."
        />
      </div>

      <SquareRequests />

      {/* Feed */}
      {!loaded && (
        <div className="space-y-6" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <article key={i} className="vf-card p-5 sm:p-6">
              <div className="mb-2.5 h-4 w-32 max-w-full animate-pulse rounded bg-[var(--glass-strong)]" />
              <div className="h-3.5 w-full animate-pulse rounded bg-[var(--glass-strong)]" />
              <div className="mt-2 h-3.5 w-2/3 animate-pulse rounded bg-[var(--glass-strong)]" />
              <div className="mt-3 h-8 w-20 animate-pulse rounded-full bg-[var(--glass-strong)]" />
            </article>
          ))}
        </div>
      )}
      {loaded && posts.length === 0 && (
        <div className="vf-card p-10 text-center">
          <p className="text-sm text-[var(--fg-muted)]">
            No posts yet. Be the first voice in the Square.
          </p>
        </div>
      )}
      {posts.length > 0 && (
      <>
      <div className="space-y-6">
        {posts.slice(0, visibleCount).map((p) => (
          <article key={p.id} className="vf-card p-5 sm:p-6">
            <div className="mb-1.5 flex items-center gap-2">
              <span
                className="min-w-0 truncate text-sm font-semibold text-[var(--fg)]"
                title={p.handle ? "@" + p.handle : p.walletAddress}
              >
                {p.handle ? "@" + p.handle : shortAddr(p.walletAddress)}
              </span>
              <span className="shrink-0 text-xs text-[var(--fg-faint)]">
                {timeAgo(p.createdAt)}
              </span>
            </div>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--fg)]">
              {p.content}
            </p>
            <div className="mt-3">
              <TipButton to={p.walletAddress} handle={p.handle} />
            </div>
          </article>
        ))}
      </div>
      {posts.length > visibleCount && (
        <button
          onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
          className="vf-btn-ghost mt-3 w-full pressable"
        >
          Show more ({posts.length - visibleCount} more post
          {posts.length - visibleCount !== 1 ? "s" : ""})
        </button>
      )}
      </>
      )}
    </div>
  );
}
