"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { erc20Abi, parseUnits } from "viem";
import { toast } from "sonner";
import { authFetch } from "@/lib/appFetch";
import { arc } from "@/constants/chains";
import { BATCHPAY_V2_ABI } from "@/services/bulkPayService";
import { downloadOrder, type KartProduct } from "./KartClient";

interface Receipt {
  product: string; priceUsdc: string; feeUsdc: string;
  sellerNetUsdc: string; txHash: string | null;
  explorer: string | null; fileHashSha256: string; paidAt: string | null;
}

export function ProductClient({ id }: { id: string }) {
  const [product, setProduct] = useState<KartProduct | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [paidOrderId, setPaidOrderId] = useState<string | null>(null);
  const { ready, authenticated, login } = usePrivy();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: arc.id });
  const { writeContractAsync } = useWriteContract();

  const load = useCallback(async () => {
    const res = await authFetch("/api/kart/products/" + id);
    const data = await res.json().catch(() => null);
    if (!res.ok) { setError(data?.error ?? "Product not found."); return; }
    setProduct(data.product);
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="vf-card p-6 text-sm">{error}</div>;
  if (!product) return <div className="vf-card p-6 text-sm">Loading product...</div>;

  async function buy() {
    if (!product) return;
    if (!authenticated || !isConnected || !address) {
      toast.message("Sign in first. A VibeFlow wallet is created for you at sign-in.");
      login();
      return;
    }
    if (!publicClient) { toast.error("Arc connection is not ready. Try again."); return; }
    setBusy(true);
    try {
      setStep("Creating your order...");
      const res = await authFetch("/api/kart/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not create the order.");
      const c = data.checkout;
      const total = parseUnits(c.totalUsdc, 6);
      const net = parseUnits(c.sellerNetUsdc, 6);
      const fee = parseUnits(c.feeUsdc, 6);

      const balance = await publicClient.readContract({
        address: c.token, abi: erc20Abi, functionName: "balanceOf",
        args: [address],
      });
      if (balance < total) {
        throw new Error("Not enough USDC on Arc for this product. Add funds first, then buy.");
      }
      const allowance = await publicClient.readContract({
        address: c.token, abi: erc20Abi, functionName: "allowance",
        args: [address, c.batchPay],
      });
      if (allowance < total) {
        setStep("Approve exactly " + c.totalUsdc + " USDC in your wallet...");
        const approveHash = await writeContractAsync({
          chainId: arc.id, address: c.token, abi: erc20Abi,
          functionName: "approve", args: [c.batchPay, total],
        });
        const approveReceipt = await publicClient.waitForTransactionReceipt({
          hash: approveHash, timeout: 120_000,
        });
        if (approveReceipt.status !== "success") {
          throw new Error("Approval failed onchain. Nothing was paid.");
        }
      }
      const args = [
        c.token, [c.sellerWallet], [net], ["VibeKart: " + product.title],
        c.feeRecipient, fee, "VibeKart order " + data.order.id,
      ] as const;
      setStep("Checking the payment before your wallet opens...");
      await publicClient.simulateContract({
        account: address, address: c.batchPay, abi: BATCHPAY_V2_ABI,
        functionName: "disperse", args,
      });
      setStep("Sign the payment. Seller and fee are paid in one transaction...");
      const hash = await writeContractAsync({
        chainId: arc.id, address: c.batchPay, abi: BATCHPAY_V2_ABI,
        functionName: "disperse", args,
      });
      const txReceipt = await publicClient.waitForTransactionReceipt({
        hash, timeout: 120_000,
      });
      if (txReceipt.status !== "success") {
        throw new Error("Payment failed onchain. Nothing was charged.");
      }
      setStep("Payment sent. Verifying on Arc...");
      const verify = await authFetch(
        "/api/kart/orders/" + data.order.id + "/verify", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txHash: hash }),
        });
      const vdata = await verify.json().catch(() => null);
      if (!verify.ok) {
        throw new Error(vdata?.error
          || "Paid, but verification is pending. Open VibeKart again in a minute, your order is saved.");
      }
      setReceipt(vdata.receipt);
      setPaidOrderId(data.order.id);
      setStep(null);
      toast.success("Verified on Arc. Your download is ready.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Checkout failed.";
      toast.error(msg.includes("rejected") || msg.includes("denied")
        ? "Cancelled in the wallet. Nothing was paid." : msg);
      setStep(null);
    } finally { setBusy(false); }
  }

  const onSale = product.status === "approved";
  return (
    <div className="space-y-6">
      <Link href="/kart" className="text-sm font-semibold text-[var(--accent-strong)]">
        Back to VibeKart
      </Link>
      <section className="vf-card p-5 sm:p-7">
        <p className="text-xs font-semibold text-[var(--fg-muted)]">
          {product.category}
          {product.sellerHandle ? " · seller @" + product.sellerHandle : ""}
          {product.ratingCount ? " · " + product.ratingAvg + " stars (" + product.ratingCount + " buyer ratings)" : " · no buyer ratings yet"}
          {!onSale ? " · " + product.status.replace("_", " ") : ""}
        </p>
        <h1 className="mt-2 text-[30px] font-bold leading-tight tracking-tight">
          {product.title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--fg-muted)]">
          {product.description}
        </p>
        {product.previewText && (
          <>
            <h2 className="mt-6 font-semibold">Preview</h2>
            <pre className="mt-2 whitespace-pre-wrap rounded-[14px] bg-[var(--glass-strong)] p-4 font-mono text-xs leading-relaxed">
              {product.previewText}
            </pre>
          </>
        )}
        <dl className="mt-6 space-y-2 border-t border-[var(--line)] pt-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--fg-muted)]">Delivery file</dt>
            <dd className="font-mono">{product.fileName} · {product.fileSizeBytes} bytes</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="shrink-0 text-[var(--fg-muted)]">File sha256</dt>
            <dd className="break-all text-right font-mono text-xs">{product.fileHash}</dd>
          </div>
        </dl>
        <h2 className="mt-6 font-semibold">License</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{product.license}</p>
        <h2 className="mt-4 font-semibold">Refund policy</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{product.refundPolicy}</p>
      </section>

      <section className="vf-card p-5 sm:p-7" aria-label="Checkout">
        <h2 className="text-lg font-semibold tracking-tight">Checkout, USDC on Arc</h2>
        <dl className="mt-4 space-y-2 font-mono text-sm">
          <div className="flex justify-between"><dt>Price</dt><dd>{product.priceUsdc} USDC</dd></div>
          <div className="flex justify-between">
            <dt>VibeFlow fee, 5 percent</dt><dd>{product.feeUsdc} USDC</dd>
          </div>
          <div className="flex justify-between">
            <dt>Seller receives</dt><dd>{product.sellerNetUsdc} USDC</dd>
          </div>
          <div className="flex justify-between border-t border-[var(--line)] pt-2 font-semibold">
            <dt>You pay in total</dt><dd>{product.priceUsdc} USDC</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm leading-relaxed text-[var(--fg-muted)]">
          You approve exactly the total, never more. One transaction pays the
          seller and the fee together. The small Arc network fee is shown by
          your wallet before you confirm. Card payment is not live yet, you
          need USDC in your VibeFlow wallet. Buying needs your VibeID and X login.{" "}
          <Link className="font-semibold text-[var(--accent-strong)]" href="/add-funds">
            Add funds
          </Link>
        </p>
        {receipt ? (
          <div className="mt-5 rounded-[14px] bg-[var(--success-soft)] p-4 text-sm">
            <p className="font-semibold text-[var(--success)]">
              Paid and verified on Arc. This is your receipt.
            </p>
            <p className="mt-1 font-mono text-xs">
              {receipt.priceUsdc} USDC · fee {receipt.feeUsdc} · seller{" "}
              {receipt.sellerNetUsdc}
              {receipt.explorer ? <> · <a className="font-semibold underline" href={receipt.explorer} target="_blank" rel="noopener noreferrer">View tx</a></> : null}
            </p>
            {paidOrderId && (
              <button type="button" onClick={() => downloadOrder(paidOrderId)}
                className="vf-btn-primary pressable mt-4 min-h-[54px] w-full">
                Download {product.fileName}
              </button>
            )}
          </div>
        ) : onSale ? (
          <button type="button" onClick={buy} disabled={!ready || busy}
            className="vf-btn-primary pressable mt-5 min-h-[54px] w-full">
            {busy ? (step ?? "Working...")
              : authenticated
                ? "Buy for " + product.priceUsdc + " USDC"
                : "Sign in and buy"}
          </button>
        ) : (
          <p className="mt-5 rounded-[14px] bg-[var(--warn-soft)] p-4 text-sm">
            This product is not on sale yet. It lists after the scan passes or the owner approves it.
          </p>
        )}
        {step && busy && (
          <p className="mt-3 text-sm text-[var(--fg-muted)]" role="status">{step}</p>
        )}
      </section>

      {onSale && <KartReviews productId={product.id} refreshKey={paidOrderId ?? ""} />}
    </div>
  );
}

interface KartReview {
  id: string; rating: number; comment: string;
  buyerHandle: string | null; createdAt: string;
}

function KartReviews({ productId, refreshKey }: { productId: string; refreshKey: string }) {
  const [reviews, setReviews] = useState<KartReview[]>([]);
  const [avg, setAvg] = useState<number | null>(null);
  const [canReview, setCanReview] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await authFetch("/api/kart/products/" + productId + "/reviews");
    const data = await res.json().catch(() => null);
    if (!res.ok) return;
    setReviews(data.reviews); setAvg(data.ratingAvg);
    setCanReview(Boolean(data.canReview));
    if (data.mine) { setRating(data.mine.rating); setComment(data.mine.comment); }
  }, [productId]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  async function submit() {
    setBusy(true);
    const res = await authFetch("/api/kart/products/" + productId + "/reviews", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, comment }),
    });
    const data = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) { toast.error(data?.error || "Could not save your rating."); return; }
    toast.success("Rating saved. Thank you.");
    void load();
  }

  return (
    <section className="vf-card p-5 sm:p-7" aria-label="Buyer ratings">
      <h2 className="text-lg font-semibold tracking-tight">
        Buyer ratings{avg ? " · " + avg + " stars (" + reviews.length + ")" : ""}
      </h2>
      {reviews.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--fg-muted)]">
          No buyer ratings yet. Only buyers who paid can rate, so every
          rating here is from a real purchase.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-[var(--line)]">
          {reviews.map((r) => (
            <div key={r.id} className="py-3">
              <p className="text-sm font-semibold">
                {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}
                {r.buyerHandle ? " · @" + r.buyerHandle : " · buyer"}
              </p>
              {r.comment && (
                <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{r.comment}</p>
              )}
            </div>
          ))}
        </div>
      )}
      {canReview && (
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <p className="text-sm font-semibold">Your rating, you bought this</p>
          <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n}
                aria-label={n + " stars"} onClick={() => setRating(n)}
                className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--line)] text-lg">
                {n <= rating ? "★" : "☆"}
              </button>
            ))}
          </div>
          <label className="mt-3 block text-sm font-semibold" htmlFor="kart-comment">
            Comment (optional)
          </label>
          <textarea id="kart-comment" className="vf-input mt-1.5 w-full" rows={3}
            value={comment} maxLength={1000}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Was it worth the USDC? What worked, what did not." />
          <button type="button" onClick={submit} disabled={busy}
            className="mt-3 min-h-[44px] rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Saving..." : "Save rating"}
          </button>
        </div>
      )}
    </section>
  );
}
