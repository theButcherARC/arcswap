// src/app/api/agent/route.ts
// Server-side Next.js API route - keeps GROQ_API_KEY secret

import { NextRequest, NextResponse } from "next/server";
import { SYSTEM_PROMPT } from "@/services/agentService";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

/** Resolve identifier (0x or @handle) to wallet address */
async function resolveIdentifier(identifier: string, baseUrl: string, authorization: string | null): Promise<string | null> {
  const trimmed = identifier.trim();
  
  // Already a wallet address
  if (/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
    return trimmed;
  }
  
  // VibeID handle - resolve via /api/social/resolve
  if (trimmed.startsWith("@")) {
    try {
      const url = `${baseUrl}/api/social/resolve?username=${encodeURIComponent(trimmed)}`;
      const res = await fetch(url, {
        cache: "no-store",
        // Forward the caller session: /api/social/resolve is behind
        // the Phase C1 wall like every other app API route.
        headers: authorization ? { Authorization: authorization } : undefined,
      });
      const data = await res.json();
      if (res.ok && data.address) {
        return data.address;
      }
    } catch (e) {
      console.error("[v0] Resolve identifier error:", e);
    }
    return null;
  }
  
  return null;
}

/** Parse CSV/multi-line format with support for split amounts */
function tryParseCSV(input: string): { recipients: any[]; token: string; totalAmount: string } | null {
  const text = input.trim();
  
  // Check for "split X$" or "split X USDC" at end
  const splitMatch = text.match(/split\s+([\d.]+)\s*(?:USDC|\$)?(?:\s|$)/i);
  const splitAmount = splitMatch ? parseFloat(splitMatch[1]) : null;
  
  // Remove split instruction from text
  const cleanText = text.replace(/split\s+[\d.]+\s*(?:USDC|\$)?/i, '').trim();
  
  // Split into lines and filter
  const lines = cleanText.split('\n').map(l => l.trim()).filter(l => l && !l.match(/^\s*$/));
  
  if (lines.length === 0) return null;
  
  const recipients = [];
  
  for (const line of lines) {
    // Skip if line doesn't contain an address/handle/vibeID
    if (!/0x[a-fA-F0-9]{40}|@\w+/i.test(line)) continue;
    
    // Parse line: extract name, address, and optional amount
    // Patterns: "Name,0x...", "Name,0x...,amount", "0x...,amount", etc.
    const parts = line.split(',').map(p => p.trim()).filter(p => p);
    
    if (parts.length < 2) continue;
    
    // Find address (0x or @handle)
    const addrIdx = parts.findIndex(p => /^(0x[a-fA-F0-9]{40}|@\w+)$/i.test(p));
    if (addrIdx === -1) continue;
    
    const address = parts[addrIdx];
    
    // Extract name (usually first part)
    let name = parts[0];
    if (addrIdx === 0) {
      name = parts.length > 1 ? parts[1] : "Recipient";
    }
    
    // Extract amount from remaining parts (skip name and address)
    let amount = null;
    for (let i = 0; i < parts.length; i++) {
      if (i !== addrIdx && i !== 0) {
        const numMatch = parts[i].match(/[\d.]+/);
        if (numMatch) {
          amount = numMatch[0];
          break;
        }
      }
    }
    
    // If no amount found in this line, use split amount (will distribute later)
    if (!amount && !splitAmount) {
      amount = "0";
    } else if (!amount && splitAmount) {
      amount = null; // Mark for later distribution
    }
    
    recipients.push({ name: name.substring(0, 50), address, amount });
  }
  
  if (recipients.length === 0) return null;
  
  // If split amount exists, distribute it evenly among recipients with no amount
  let totalAmount = 0;
  if (splitAmount) {
    const amountPerRecipient = splitAmount / recipients.length;
    for (const r of recipients) {
      if (r.amount === null) {
        r.amount = amountPerRecipient.toString();
      }
      totalAmount += parseFloat(r.amount || "0");
    }
  } else {
    totalAmount = recipients.reduce((sum, r) => sum + (parseFloat(r.amount || "0") || 0), 0);
  }
  
  return {
    recipients,
    token: "USDC",
    totalAmount: totalAmount.toString(),
  };
}

/** Normalize a memo coming back from the AI parser: only a real string
 *  counts, it is trimmed and capped at the form's 100-char limit, and an
 *  empty result becomes undefined so the field can be dropped entirely.
 *  A memo is never created here, only cleaned. */
function cleanMemo(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, 100);
  return trimmed ? trimmed : undefined;
}

// Per-account cap on the paid AI call (audit 2026-12-23). In-memory
// per instance, so it is a bill brake, not a hard quota.
const agentCalls = new Map<string, number[]>();
const AGENT_LIMIT = 30;
const AGENT_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session, resolved by requireAppSession.
  const session = await requireAppSession(req);
  if (!session) return unauthorized();
  try {
    const { instruction } = await req.json();

    if (
      !instruction ||
      typeof instruction !== "string" ||
      instruction.length > 20000
    ) {
      return NextResponse.json(
        { error: "Missing instruction" },
        { status: 400 }
      );
    }

    // Get base URL for internal API calls
    const baseUrl = req.nextUrl.origin;

    // Try direct CSV parsing first. The fast path is only trusted when it
    // accounts for EVERY identifier in the instruction. Prose that merely
    // lists comma-separated addresses (a natural-language request naming
    // several wallets) must fall through to the AI parser below, which is
    // the path that also extracts per-recipient and batch memos.
    const csvParsed = tryParseCSV(instruction);
    const identifierCount = (
      instruction.match(/0x[a-fA-F0-9]{40}|@\w+/gi) || []
    ).length;
    if (
      csvParsed &&
      csvParsed.recipients.length > 0 &&
      csvParsed.recipients.length >= identifierCount
    ) {
      // Validate and resolve CSV-parsed data
      const resolved = [];
      for (const recipient of csvParsed.recipients) {
        const walletAddress = await resolveIdentifier(recipient.address, baseUrl, req.headers.get("authorization"));
        if (!walletAddress) {
          return NextResponse.json(
            {
              recipients: [],
              token: "USDC",
              totalAmount: "0",
              error: `Invalid identifier: ${recipient.address}. Use a wallet address (0x...) or a VibeID handle (@username).`,
            },
            { status: 200 }
          );
        }
        resolved.push({
          ...recipient,
          address: walletAddress,
        });
      }
      return NextResponse.json({
        recipients: resolved,
        token: csvParsed.token,
        totalAmount: csvParsed.totalAmount,
      });
    }

    const callerKey = session.appUserId ?? session.privyUserId ?? "unknown";
    const now = Date.now();
    const recent = (agentCalls.get(callerKey) ?? []).filter(
      (t) => now - t < AGENT_WINDOW_MS,
    );
    if (recent.length >= AGENT_LIMIT) {
      return NextResponse.json(
        { error: "AI limit reached for this hour. Try again later." },
        { status: 429 },
      );
    }
    recent.push(now);
    agentCalls.set(callerKey, recent);

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Groq API key not configured" },
        { status: 500 }
      );
    }

    const groqRes = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        temperature: 0.1,
        max_tokens: 1024,
        messages: [
          {
            role: "system",
            content: SYSTEM_PROMPT,
          },
          {
            role: "user",
            content: instruction,
          },
        ],
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error("Groq error:", errText);
      return NextResponse.json(
        { error: "AI service unavailable right now. Try again." },
        { status: 502 }
      );
    }

    const groqData = await groqRes.json();
    const rawText = groqData?.choices?.[0]?.message?.content ?? "";

    // Strip any markdown fences if Groq adds them
    const cleaned = rawText
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return NextResponse.json(
        {
          recipients: [],
          token: "USDC",
          totalAmount: "0",
          error: "Could not parse AI response. Try rephrasing.",
        },
        { status: 200 }
      );
    }

    // Resolve all identifiers to wallet addresses
    if (parsed.recipients && Array.isArray(parsed.recipients)) {
      const resolved = [];
      for (const recipient of parsed.recipients) {
        const walletAddress = await resolveIdentifier(recipient.address, baseUrl, req.headers.get("authorization"));
        if (!walletAddress) {
          return NextResponse.json(
            {
              recipients: [],
              token: "USDC",
              totalAmount: "0",
              error: `Could not resolve identifier: ${recipient.address}. Use a wallet address (0x...) or a VibeID handle (@username).`,
            },
            { status: 200 }
          );
        }
        const cleaned = { ...recipient, address: walletAddress };
        const memo = cleanMemo(recipient.memo);
        if (memo) {
          cleaned.memo = memo;
        } else {
          delete cleaned.memo;
        }
        resolved.push(cleaned);
      }
      parsed.recipients = resolved;
    }

    // Normalize the batch memo the same way: kept only when the AI
    // actually returned one, so an absent batch memo stays absent.
    const batchMemo = cleanMemo(parsed.batchMemo);
    if (batchMemo) {
      parsed.batchMemo = batchMemo;
    } else {
      delete parsed.batchMemo;
    }

    return NextResponse.json(parsed);
  } catch (err) {
    console.error("Agent route error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
