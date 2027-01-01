"use client";

/**
 * VibeKart by VibeFlow (2027-01-01). Design spec, Carbon + Ant
 * pairing for a SaaS surface: 8px spacing steps, hairline list
 * rows instead of stacked boxes, one accent, fee lines set like
 * a table, 44px tap targets, sentence-case headings. Tokens and
 * radius come from DESIGN.md, nothing improvised here.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { authFetch } from "@/lib/appFetch";

export interface KartProduct {
  id: string; title: string; description: string; category: string;
  priceUsdc: string; feeUsdc: string; sellerNetUsdc: string;
  feePercent: number; license: string; refundPolicy: string;
  previewText: string; fileName: string; fileType: string;
  fileSizeBytes: number; fileHash: string;
  sellerHandle: string | null; sellerWallet: string;
  status: string; reviewNote?: string | null; createdAt: string;
  scanStatus?: string | null; scanNote?: string | null;
  ratingAvg?: number | null; ratingCount?: number; deliveryType?: string;
}
interface KartOrder {
  id: string; productId: string; productTitle: string | null;
  priceUsdc: string; feeUsdc: string; sellerNetUsdc: string;
  status: string; txHash: string | null; explorer: string | null;
  downloadCount: number; paidAt: string | null;
}

const labelCls = "mb-1.5 block text-sm font-semibold text-[var(--fg)]";
const statusLabel: Record<string, string> = {
  draft: "Draft", pending_review: "In review",
  approved: "Live", rejected: "Rejected",
  created: "Not paid yet", paid: "Paid",
};

export async function downloadOrder(orderId: string) {
  const res = await authFetch("/api/kart/orders/" + orderId + "/download");
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    toast.error(data?.error || "Download failed. Try again.");
    return;
  }
  if ((res.headers.get("Content-Type") || "").includes("application/json")) {
    const data = await res.json().catch(() => null);
    if (data?.deliveryLink) { window.open(data.deliveryLink, "_blank", "noopener"); return; }
    toast.error("Delivery link missing. Contact the seller.");
    return;
  }
  const blob = await res.blob();
  const name = (res.headers.get("Content-Disposition") || "")
    .match(/filename="([^"]+)"/)?.[1] || "vibekart-download.md";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

async function getJson(url: string) {
  const res = await authFetch(url);
  const data = await res.json().catch(() => null);
  return { ok: res.ok, data };
}

export function KartHome() {
  const [products, setProducts] = useState<KartProduct[] | null>(null);
  const [mine, setMine] = useState<KartProduct[]>([]);
  const [orders, setOrders] = useState<KartOrder[]>([]);
  const [sales, setSales] = useState<KartOrder[]>([]);
  const [review, setReview] = useState<KartProduct[]>([]);
  const [isOwner, setIsOwner] = useState(false);

  const load = useCallback(async () => {
    const pub = await getJson("/api/kart/products");
    setProducts(pub.ok ? pub.data.products : []);
    const my = await getJson("/api/kart/products?mine=1");
    if (my.ok) setMine(my.data.products);
    const ord = await getJson("/api/kart/orders");
    if (ord.ok) { setOrders(ord.data.orders); setSales(ord.data.sales); }
    const rev = await getJson("/api/kart/products?review=1");
    if (rev.ok) { setIsOwner(true); setReview(rev.data.products.filter((x: KartProduct) => x.status === "pending_review")); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(id: string, action: string) {
    const res = await authFetch("/api/kart/products/" + id, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) { toast.error(data?.error || "Could not update."); return; }
    toast.success(data.product.status === "approved" ? "Live now. The AI scan passed." : data.product.status === "pending_review" ? "Sent for owner check. " + (data.product.scanNote ?? "") : "Updated: " + (statusLabel[data.product.status] ?? data.product.status));
    void load();
  }

  return (
    <div className="space-y-8">
      <section className="vf-card p-5 sm:p-7" aria-label="How VibeKart works">
        <h2 className="text-lg font-semibold tracking-tight">Digital products, paid in USDC</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
          AI agent skills, prompt packs, templates and guides. The buyer pays in USDC
          on Arc, the seller receives 95 percent in the same transaction, and the
          VibeFlow fee is 5 percent, shown as its own line before signing. The
          download unlocks only after the payment verifies onchain.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
          Card payment is not live yet. Buyers need USDC in their VibeFlow wallet.
          Selling and buying both need your VibeID and X login, no VibeID means no listing and no purchase. A basic AI scan checks new products for empty files, copied work
          signs, and scam patterns. Pass lists automatically, flagged
          products wait for the owner. The scan is basic, not a guarantee,
          buyer ratings carry the rest.
        </p>
      </section>

      <section aria-label="Products">
        <h2 className="text-lg font-semibold tracking-tight">On sale</h2>
        {products === null ? (
          <p className="mt-3 text-sm text-[var(--fg-muted)]">Loading products...</p>
        ) : products.length === 0 ? (
          <div className="vf-card mt-4 p-5 sm:p-7">
            <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
              No products are live yet. Selling something? Add it below, a
              basic AI scan checks it and it lists automatically if it passes.
            </p>
          </div>
        ) : (
          <div className="vf-card mt-4 divide-y divide-[var(--line)]">
            {products.map((p) => (
              <Link key={p.id} href={"/kart/" + p.id}
                className="flex min-h-[44px] items-center justify-between gap-4 px-5 py-4 sm:px-7">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.title}</span>
                  <span className="mt-0.5 block text-sm text-[var(--fg-muted)]">
                    {p.category}
                    {p.sellerHandle ? " · @" + p.sellerHandle : ""}
                    {" · "}{p.fileName}
                    {p.ratingCount ? " · " + p.ratingAvg + " stars (" + p.ratingCount + ")" : ""}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-sm font-semibold">
                  {p.priceUsdc} USDC
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {review.length > 0 && (
        <section aria-label="Review queue">
          <h2 className="text-lg font-semibold tracking-tight">Review queue, owner only</h2>
          <div className="vf-card mt-4 divide-y divide-[var(--line)]">
            {review.map((p) => (
              <div key={p.id} className="px-5 py-4 sm:px-7">
                <p className="font-semibold">{p.title}</p>
                <p className="mt-1 text-sm text-[var(--fg-muted)]">
                  {p.category} · {p.priceUsdc} USDC
                  {p.sellerHandle ? " · @" + p.sellerHandle : ""} · {p.fileName}
                  {" · sha256 "}{p.fileHash.slice(0, 12)}...
                </p>
                <p className="mt-1 text-sm text-[var(--fg-muted)]">{p.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={"/kart/" + p.id}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-4 text-sm font-semibold">
                    View product page
                  </Link>
                  <button type="button" onClick={() => act(p.id, "approve")}
                    className="min-h-[44px] rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white">
                    Approve and list
                  </button>
                  <button type="button" onClick={() => act(p.id, "reject")}
                    className="min-h-[44px] rounded-full border border-[var(--line)] px-4 text-sm font-semibold text-[var(--danger)]">
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <SellForm onDone={load} />

      {mine.length > 0 && (
        <section aria-label="Your products">
          <h2 className="text-lg font-semibold tracking-tight">Your products</h2>
          <div className="vf-card mt-4 divide-y divide-[var(--line)]">
            {mine.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-7">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.title}</span>
                  <span className="text-sm text-[var(--fg-muted)]">
                    {p.priceUsdc} USDC · you receive {p.sellerNetUsdc} USDC per sale
                    {p.reviewNote ? " · " + p.reviewNote : ""}{p.scanNote ? " · " + p.scanNote : ""}{p.ratingCount ? " · " + p.ratingAvg + " stars (" + p.ratingCount + ")" : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="rounded-full bg-[var(--glass-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--fg-muted)]">
                    {statusLabel[p.status] ?? p.status}
                  </span>
                  {p.status === "draft" && (
                    <button type="button" onClick={() => act(p.id, "submit")}
                      className="min-h-[44px] rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white">
                      Send to review
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {(orders.length > 0 || sales.length > 0) && (
        <section aria-label="Orders and sales">
          <h2 className="text-lg font-semibold tracking-tight">Your orders and sales</h2>
          <div className="vf-card mt-4 divide-y divide-[var(--line)]">
            {orders.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-7">
                <span>
                  <span className="block font-semibold">{o.productTitle}</span>
                  <span className="text-sm text-[var(--fg-muted)]">
                    Bought · {o.priceUsdc} USDC · {statusLabel[o.status] ?? o.status}
                    {o.explorer ? <> · <a className="font-semibold text-[var(--accent-strong)]" href={o.explorer} target="_blank" rel="noopener noreferrer">View tx</a></> : null}
                  </span>
                </span>
                {o.status === "paid" && (
                  <button type="button" onClick={() => downloadOrder(o.id)}
                    className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white">
                    Download
                  </button>
                )}
              </div>
            ))}
            {sales.map((o) => (
              <div key={o.id} className="px-5 py-4 sm:px-7">
                <p className="font-semibold">{o.productTitle}</p>
                <p className="text-sm text-[var(--fg-muted)]">
                  Sale · buyer paid {o.priceUsdc} USDC · fee {o.feeUsdc} · you received{" "}
                  {o.sellerNetUsdc} USDC · {statusLabel[o.status] ?? o.status}
                  {o.explorer ? <> · <a className="font-semibold text-[var(--accent-strong)]" href={o.explorer} target="_blank" rel="noopener noreferrer">View tx</a></> : null}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SellForm({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("AI skill");
  const [price, setPrice] = useState("");
  const [license, setLicense] = useState(
    "Personal and commercial use in your own projects. Do not resell or redistribute the file itself.");
  const [refundPolicy, setRefundPolicy] = useState(
    "Refund before download, or if the file is broken or not as described, with proof. After download there is no chargeback onchain, so refunds are sent back manually when approved.");
  const [previewText, setPreviewText] = useState("");
  const [fileName, setFileName] = useState("skill.md");
  const [content, setContent] = useState("");
  const [deliveryLink, setDeliveryLink] = useState("");
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(draft: boolean) {
    setBusy(true);
    try {
      const res = await authFetch("/api/kart/products", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title, description, category, priceUsdc: Number(price),
          license, refundPolicy, previewText, fileName,
          deliveryContent: "", deliveryLink, rightsConfirmed: rights, draft,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { toast.error(data?.error || "Could not save."); return; }
      toast.success(draft
        ? "Draft saved. Only you can see it."
        : data.product.status === "approved" ? "Live now. The AI scan passed." : "Flagged by the scan, owner will check it.");
      setTitle(""); setDescription(""); setPrice("");
      setPreviewText(""); setContent(""); setDeliveryLink(""); setRights(false);
      onDone();
    } catch {
      toast.error("Could not save. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  const priceNum = Number(price);
  const fee = priceNum > 0 ? (priceNum * 0.05).toFixed(6).replace(/\.?0+$/, "") : "0";
  const net = priceNum > 0 ? (priceNum * 0.95).toFixed(6).replace(/\.?0+$/, "") : "0";

  return (
    <section className="vf-card p-5 sm:p-7" aria-label="Sell a digital product">
      <h2 className="text-lg font-semibold tracking-tight">Sell a digital product</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        A basic AI scan checks every product first for empty files, copied work signs, and scam patterns. Pass lists automatically, flagged waits for the owner. The scan is basic, not a guarantee. You receive 95 percent of every
        sale in USDC, in the same transaction the buyer signs. No minimum payout,
        no hold. Delivery is your Google Drive or Dropbox link, no upload here, so big files are fine. The scan opens the link and checks it matches your description. A closed or wrong link is rejected.
      </p>
      <div className="mt-5 space-y-4">
        <div><label className={labelCls} htmlFor="k-title">Title</label>
          <input id="k-title" className="vf-input w-full" value={title}
            onChange={(e) => setTitle(e.target.value)} maxLength={120}
            placeholder="Arc payments agent skill" /></div>
        <div><label className={labelCls} htmlFor="k-desc">What the buyer gets</label>
          <textarea id="k-desc" className="vf-input w-full" rows={4} value={description}
            onChange={(e) => setDescription(e.target.value)} maxLength={2000}
            placeholder="Exactly what is inside, what it does, and what it does not do." /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={labelCls} htmlFor="k-cat">Category</label>
            <select id="k-cat" className="vf-input w-full" value={category}
              onChange={(e) => setCategory(e.target.value)}>
              {["AI skill", "Prompt pack", "Template", "Guide", "Other digital product"]
                .map((c) => <option key={c} value={c}>{c}</option>)}
            </select></div>
          <div><label className={labelCls} htmlFor="k-price">Price (USDC)</label>
            <input id="k-price" className="vf-input w-full" inputMode="decimal"
              value={price} onChange={(e) => setPrice(e.target.value)} placeholder="10" /></div>
        </div>
        {priceNum > 0 && (
          <dl className="space-y-1.5 border-y border-[var(--line)] py-3 font-mono text-sm">
            <div className="flex justify-between"><dt>Buyer pays</dt><dd>{price} USDC</dd></div>
            <div className="flex justify-between"><dt>VibeFlow fee, 5 percent</dt><dd>{fee} USDC</dd></div>
            <div className="flex justify-between font-semibold"><dt>You receive</dt><dd>{net} USDC</dd></div>
          </dl>
        )}
        <div><label className={labelCls} htmlFor="k-preview">Preview or sample (public)</label>
          <textarea id="k-preview" className="vf-input w-full" rows={3} value={previewText}
            onChange={(e) => setPreviewText(e.target.value)} maxLength={2000}
            placeholder="A short sample so buyers can judge before paying. Never paste the full product here." /></div>
        <div><label className={labelCls} htmlFor="k-license">License</label>
          <textarea id="k-license" className="vf-input w-full" rows={2} value={license}
            onChange={(e) => setLicense(e.target.value)} maxLength={500} /></div>
        <div><label className={labelCls} htmlFor="k-refund">Refund policy</label>
          <textarea id="k-refund" className="vf-input w-full" rows={2} value={refundPolicy}
            onChange={(e) => setRefundPolicy(e.target.value)} maxLength={500} /></div>
        <div><label className={labelCls} htmlFor="k-link">Delivery link, Google Drive or Dropbox (private until paid)</label>
          <input id="k-link" className="vf-input w-full" value={deliveryLink}
            onChange={(e) => setDeliveryLink(e.target.value)} maxLength={1000}
            placeholder="https://drive.google.com/file/d/... or https://www.dropbox.com/..." />
          <p className="mt-1.5 text-sm text-[var(--fg-muted)]">
            Share it as anyone with the link. Buyers get this link only after
            payment verifies. The scan opens it first, a closed link or a link
            to something else is rejected.
          </p></div>
        <label className="flex min-h-[44px] items-start gap-3 text-sm">
          <input type="checkbox" checked={rights} className="mt-1 h-5 w-5"
            onChange={(e) => setRights(e.target.checked)} />
          <span>I own the rights to sell this product. It is not copied from someone else.</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => submit(false)}
            className="vf-btn-primary vf-btn-primary-auto pressable">
            {busy ? "Saving..." : "Send to review"}
          </button>
          <button type="button" disabled={busy} onClick={() => submit(true)}
            className="min-h-[54px] rounded-full border border-[var(--line)] px-5 text-sm font-semibold">
            Save draft
          </button>
        </div>
      </div>
    </section>
  );
}
