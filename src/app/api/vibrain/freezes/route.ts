import { NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { FREEZE_ARC } from "../../../../data/freeze-arc";
import { FREEZE_ETH_A } from "../../../../data/freeze-ethereum-a";
import { FREEZE_ETH_B } from "../../../../data/freeze-ethereum-b";

export const dynamic = "force-dynamic";

// Vibrain USDC freeze watch. Circle can freeze USDC at any address; the
// USDC contract records each act as a Blacklisted / UnBlacklisted event.
// Live coverage is Arc and Ethereum: each chain's full history sits in a
// scanned snapshot (src/data/freeze-*.ts) and this route adds a live tail
// from the snapshot block to the chain tip on every request, so a freeze
// shows here minutes after it lands. All-chains totals come from the
// Eagle freeze tracker's public record and are labeled with their date.
const BL =
  "0xffa4e6181777692565cf28528fc88fd1516ea86b56da075235fa575af6a4b855";
const UN =
  "0x117e3210bb9aa7d9baff172026820255c6f6c30ba8999d1c2fd88e2848137c4e";

type RawEvent = [number, string, string, string, number];
type FreezeEvent = {
  block: number;
  kind: "freeze" | "unfreeze";
  address: string;
  tx: string;
  logIndex: number;
};

type ChainCfg = {
  id: "arc" | "ethereum";
  name: string;
  rpc: string;
  logsRpc?: string;
  usdc: string;
  span: number;
  explorer: string;
  snapshot: {
    throughBlock: number;
    events: FreezeEvent[];
    // Standing state at throughBlock, when precomputed: the route then
    // only reads balances for addresses the live tail touched, plus the
    // known balance holders. Needed on Arc, whose public RPC rejects
    // the full frozen-set balance scan from server egress IPs.
    frozen?: string[];
    lockedUsdc?: number;
    balances?: Record<string, number>;
  };
};

function toEvents(raw: RawEvent[]): FreezeEvent[] {
  return raw.map(([block, k, address, tx, logIndex]) => ({
    block,
    kind: k === "f" ? "freeze" : "unfreeze",
    address,
    tx,
    logIndex,
  }));
}

const CHAINS: ChainCfg[] = [
  {
    id: "arc",
    name: "Arc",
    rpc: "https://rpc.mainnet.arc.io",
    usdc: "0x3600000000000000000000000000000000000000",
    span: 9000, // the Arc public RPC rejects wider getLogs ranges
    explorer: "https://explorer.arc.io",
    snapshot: {
      throughBlock: FREEZE_ARC.throughBlock,
      events: toEvents(FREEZE_ARC.events),
      frozen: FREEZE_ARC.frozen,
      lockedUsdc: FREEZE_ARC.lockedUsdc,
      balances: FREEZE_ARC.balances,
    },
  },
  {
    id: "ethereum",
    name: "Ethereum",
    // The Tenderly public gateway rate-limits batch requests (batches
    // over ~5 calls fail), so eth_call work runs on publicnode, whose
    // batches are fine; only archive getLogs needs Tenderly.
    rpc: "https://ethereum-rpc.publicnode.com",
    logsRpc: "https://gateway.tenderly.co/public/mainnet",
    usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    span: 9999,
    explorer: "https://etherscan.io",
    snapshot: {
      throughBlock: 26311304,
      events: toEvents([...FREEZE_ETH_A, ...FREEZE_ETH_B]),
    },
  },
];

async function rpc(
  url: string,
  calls: [string, unknown[]][],
): Promise<any[]> {
  const single = calls.length === 1;
  const payload = single
    ? { jsonrpc: "2.0", id: 1, method: calls[0][0], params: calls[0][1] }
    : calls.map(([method, params], i) => ({
        jsonrpc: "2.0",
        id: i + 1,
        method,
        params,
      }));
  const attempt = async (): Promise<any[]> => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    if (!res.ok) throw new Error("RPC status " + res.status);
    const out = await res.json();
    const arr = Array.isArray(out) ? out : [out];
    arr.sort((a: any, b: any) => a.id - b.id);
    return arr.map((r: any) => {
      if (r.error)
        throw new Error(
          calls[0][0] +
            (single ? "" : " x" + calls.length) +
            ": " +
            (r.error.message ?? "RPC error"),
        );
      return r.result;
    });
  };
  try {
    return await attempt();
  } catch {
    await new Promise((res) => setTimeout(res, 700));
    return attempt();
  }
}

function padAddr(a: string): string {
  return a.toLowerCase().replace("0x", "").padStart(64, "0");
}

async function processChain(cfg: ChainCfg) {
  const [latestHex] = await rpc(cfg.rpc, [["eth_blockNumber", []]]);
  const latest = parseInt(latestHex, 16);

  // Live tail, sequential single getLogs calls (both RPCs throttle
  // batched getLogs hard).
  const tail: FreezeEvent[] = [];
  const logsRpc = cfg.logsRpc ?? cfg.rpc;
  let firstSpan = true;
  for (let s = cfg.snapshot.throughBlock + 1; s <= latest; s += cfg.span) {
    const e = Math.min(s + cfg.span - 1, latest);
    // Public RPCs rate-limit rapid-fire getLogs; pace the spans and
    // retry a span with growing backoff before giving up on the chain.
    if (!firstSpan) await new Promise((res) => setTimeout(res, 400));
    firstSpan = false;
    let logs: any[] | undefined;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3 && logs === undefined; attempt++) {
      try {
        [logs] = await rpc(logsRpc, [
          [
            "eth_getLogs",
            [
              {
                address: cfg.usdc,
                topics: [[BL, UN]],
                fromBlock: "0x" + s.toString(16),
                toBlock: "0x" + e.toString(16),
              },
            ],
          ],
        ]);
      } catch (err) {
        lastErr = err;
        await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
      }
    }
    if (logs === undefined) throw lastErr ?? new Error("getLogs failed");
    for (const lg of logs ?? []) {
      tail.push({
        block: parseInt(lg.blockNumber, 16),
        kind:
          (lg.topics[0] as string).toLowerCase() === BL
            ? "freeze"
            : "unfreeze",
        address: "0x" + (lg.topics[1] as string).slice(-40),
        tx: lg.transactionHash,
        logIndex: parseInt(lg.logIndex, 16),
      });
    }
  }

  const events = [...cfg.snapshot.events, ...tail].sort(
    (a, b) => a.block - b.block || a.logIndex - b.logIndex,
  );
  const state = new Map<string, "freeze" | "unfreeze">();
  for (const ev of events) state.set(ev.address.toLowerCase(), ev.kind);
  const frozenNow = [...state.entries()]
    .filter(([, k]) => k === "freeze")
    .map(([a]) => a);

  let locked = 0;
  if (cfg.snapshot.lockedUsdc !== undefined && cfg.snapshot.frozen) {
    // Delta mode: start from the snapshot's standing locked total and
    // adjust only for what the tail changed, plus drift on the known
    // balance holders. A frozen address cannot send, so its balance at
    // unfreeze time equals what was locked; rare inflows while frozen
    // are the only approximation.
    locked = cfg.snapshot.lockedUsdc;
    const snapBalances = cfg.snapshot.balances ?? {};
    const tailAddrs = [...new Set(tail.map((e) => e.address.toLowerCase()))];
    const fetchAddrs = [
      ...new Set([...tailAddrs, ...Object.keys(snapBalances)]),
    ];
    const balNow = new Map<string, number>();
    if (fetchAddrs.length) {
      const bals = await rpc(
        cfg.rpc,
        fetchAddrs.map(
          (a) =>
            [
              "eth_call",
              [{ to: cfg.usdc, data: "0x70a08231" + padAddr(a) }, "latest"],
            ] as [string, unknown[]],
        ),
      );
      fetchAddrs.forEach((a, i) => {
        if (bals[i]) balNow.set(a, Number(BigInt(bals[i])) / 1e6);
      });
    }
    const tailSet = new Set(tailAddrs);
    for (const [a, oldBal] of Object.entries(snapBalances)) {
      if (!tailSet.has(a) && balNow.has(a)) {
        locked += (balNow.get(a) as number) - oldBal;
      }
    }
    const frozenSet = new Set(cfg.snapshot.frozen);
    for (const ev of tail) {
      const a = ev.address.toLowerCase();
      const b = balNow.get(a) ?? snapBalances[a] ?? 0;
      if (ev.kind === "freeze" && !frozenSet.has(a)) {
        locked += b;
        frozenSet.add(a);
      } else if (ev.kind === "unfreeze" && frozenSet.has(a)) {
        locked -= b;
        frozenSet.delete(a);
      }
    }
    locked = Math.round(locked * 100) / 100;
  } else {
    for (let i = 0; i < frozenNow.length; i += 100) {
      const chunk = frozenNow.slice(i, i + 100);
      const bals = await rpc(
        cfg.rpc,
        chunk.map(
          (a) =>
            [
              "eth_call",
              [{ to: cfg.usdc, data: "0x70a08231" + padAddr(a) }, "latest"],
            ] as [string, unknown[]],
        ),
      );
      for (const b of bals) if (b) locked += Number(BigInt(b)) / 1e6;
    }
  }

  const latestEvents = [...events].slice(-10).reverse();
  const blocks = [...new Set(latestEvents.map((e) => e.block))];
  const tsByBlock = new Map<number, number>();
  if (blocks.length) {
    const bres = await rpc(
      cfg.rpc,
      blocks.map(
        (b) =>
          [
            "eth_getBlockByNumber",
            ["0x" + b.toString(16), false],
          ] as [string, unknown[]],
      ),
    );
    blocks.forEach((b, i) => {
      if (bres[i]) tsByBlock.set(b, parseInt(bres[i].timestamp, 16));
    });
  }

  const lastFreezeEvent = [...events]
    .reverse()
    .find((e) => e.kind === "freeze");
  let lastFreeze: any = null;
  if (lastFreezeEvent) {
    if (!tsByBlock.has(lastFreezeEvent.block)) {
      const [b] = await rpc(cfg.rpc, [
        [
          "eth_getBlockByNumber",
          ["0x" + lastFreezeEvent.block.toString(16), false],
        ],
      ]);
      if (b) tsByBlock.set(lastFreezeEvent.block, parseInt(b.timestamp, 16));
    }
    const [bal] = await rpc(cfg.rpc, [
      [
        "eth_call",
        [
          {
            to: cfg.usdc,
            data: "0x70a08231" + padAddr(lastFreezeEvent.address),
          },
          "latest",
        ],
      ],
    ]);
    lastFreeze = {
      chain: cfg.id,
      chainName: cfg.name,
      explorer: cfg.explorer,
      address: lastFreezeEvent.address,
      tx: lastFreezeEvent.tx,
      block: lastFreezeEvent.block,
      ts: tsByBlock.get(lastFreezeEvent.block) ?? null,
      balance: bal ? Math.round((Number(BigInt(bal)) / 1e6) * 100) / 100 : 0,
    };
  }

  return {
    id: cfg.id,
    name: cfg.name,
    explorer: cfg.explorer,
    frozenCount: frozenNow.length,
    lockedUsdc: Math.round(locked * 100) / 100,
    totalFreezes: events.filter((e) => e.kind === "freeze").length,
    totalUnfreezes: events.filter((e) => e.kind === "unfreeze").length,
    events: latestEvents.map((e) => ({
      ...e,
      ts: tsByBlock.get(e.block) ?? null,
    })),
    throughBlock: latest,
    lastFreeze,
  };
}

// Warm-instance cache: the full computation reads two chains end to
// end, and public RPC rate limits are per egress IP, so collapsing
// bursts of visitors into one computation every few minutes keeps the
// panel reliable. Freeze events still surface within minutes.
let FULL_CACHE: { at: number; body: unknown } | null = null;
const FULL_TTL_MS = 180000;

export async function GET(req: Request) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session, resolved by requireAppSession.
  const session = await requireAppSession(req);
  if (!session) return unauthorized();
  const params = new URL(req.url).searchParams;
  const check = params.get("check");
  if (check) {
    const cfg =
      CHAINS.find((c) => c.id === params.get("chain")) ?? CHAINS[0];
    if (!/^0x[0-9a-fA-F]{40}$/.test(check)) {
      return NextResponse.json(
        { error: "That does not look like an address" },
        { status: 400 },
      );
    }
    try {
      const [bl, bal] = await rpc(cfg.rpc, [
        [
          "eth_call",
          [{ to: cfg.usdc, data: "0xfe575a87" + padAddr(check) }, "latest"],
        ],
        [
          "eth_call",
          [{ to: cfg.usdc, data: "0x70a08231" + padAddr(check) }, "latest"],
        ],
      ]);
      return NextResponse.json({
        address: check.toLowerCase(),
        chain: cfg.id,
        frozen: bl ? BigInt(bl) === BigInt(1) : false,
        balance: bal ? Math.round((Number(BigInt(bal)) / 1e6) * 100) / 100 : 0,
      });
    } catch (e) {
      console.error("freezes: address check failed", e);
      return NextResponse.json(
        { error: "Check unavailable right now" },
        { status: 502 },
      );
    }
  }

  if (FULL_CACHE && Date.now() - FULL_CACHE.at < FULL_TTL_MS) {
    return NextResponse.json(FULL_CACHE.body);
  }

  const errors: Record<string, string> = {};
  const results = await Promise.all(
    CHAINS.map(async (cfg) => {
      try {
        return await processChain(cfg);
      } catch (e) {
        // Raw upstream messages stay in the server log only; the
        // response carries a generic message per chain.
        console.error("freezes: " + cfg.id + " chain read failed", e);
        errors[cfg.id] = "Freeze data unavailable right now";
        return null;
      }
    }),
  );
  const chains = results.filter(Boolean) as any[];
  if (!chains.length) {
    return NextResponse.json(
      { error: "Freeze data unavailable right now", errors },
      { status: 502 },
    );
  }
  const lastFreeze =
    chains
      .map((c) => c.lastFreeze)
      .filter(Boolean)
      .sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0))[0] ?? null;

  const body = {
    global: {
      // All-chains USDC freeze record, from the Eagle freeze tracker's
      // public USDC page. A dated third-party snapshot, labeled as such
      // in the UI; the live figures are our own contract reads.
      asOf: "Oct 30, 2026",
      source: "Eagle freeze tracker",
      sourceUrl: "https://eaglevirtual.com/usdc-blacklist",
      freezes: 12797,
      unfreezes: 1736,
      wallets: 2072,
      chains: 28,
      frozenUsd: 1396074721.68,
      monthFreezes: 229,
      monthLabel: "October 2026 so far",
      biggest: {
        amount: 823000000,
        chain: "Ethereum",
        date: "Oct 29, 2026",
        note: "one address, after the Binance hack",
      },
    },
    chains: Object.fromEntries(chains.map((c) => [c.id, c])),
    lastFreeze,
    errors,
  };
  if (chains.length === CHAINS.length) {
    FULL_CACHE = { at: Date.now(), body };
  }
  return NextResponse.json(body);
}
