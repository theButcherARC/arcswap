// src/services/agentService.ts
// VibeAI - parses natural language into BulkPay recipient data

import { authFetch } from "@/lib/appFetch";

export interface ParsedRecipient {
  name: string;
  address: string;
  amount: string;
  /** Per-recipient memo. Present only when the instruction gives a memo
   *  for this payment, or one memo meant for every payment. Absent when
   *  no memo was mentioned; a memo is never invented. */
  memo?: string;
}

export interface ParsedBulkPay {
  recipients: ParsedRecipient[];
  token: string;
  totalAmount: string;
  /** Batch-level memo. Present only when the instruction gives a memo
   *  for the whole batch. Absent when no batch memo was mentioned. */
  batchMemo?: string;
  error?: string;
}

const SYSTEM_PROMPT = `You are a payment parser for VibeFlow, a USDC batch payment platform on Arc blockchain.

Parse natural language payment instructions, CSV data, or structured lists into JSON recipient data.

Parsing Rules:
- Extract recipient name, identifier (wallet address 0x..., X handle @username, or VibeID VIBE-XXXXX), and amount in USDC
- Handle multiple formats: natural language ("Pay Alice 100 to @bob"), CSV rows, or multi-line lists
- CSV Format: name, address, amount OR name, address (with default amount)
- Multi-line Format: Each line is "name, address, amount" or "name - address - amount"
- If a percentage is given and total amount is mentioned, calculate individual amounts
- Token defaults to "USDC" unless EURC or cirBTC is explicitly mentioned
- Identifiers can be:
  * Wallet addresses: 0x followed by 40 hex characters
  * X/Twitter handles: @ followed by username (e.g. @alice)
  * VibeID: VIBE- followed by alphanumerics (e.g. VIBE-ABC123)
- If amounts are given as percentages, calculate from total
- If "each" is specified with an amount, apply that amount to all recipients

Memo Rules:
- A memo is a short note attached to a payment. Extract memos exactly as written, without the surrounding quotes
- If a memo is given for one specific payment (e.g. "for Alice, memo 'March consulting'" or "Alice 100, memo: salary"), set that recipient's "memo" field to the memo text
- If one memo is meant for EVERY payment (e.g. "add the memo 'Test payment' to every payment", "memo for all: X", "each with memo X"), set that same "memo" on EVERY recipient
- If a memo is given for the whole batch (e.g. "batch memo: X", "overall memo: X", "memo for the batch: X"), set the top-level "batchMemo" field instead of a per-recipient memo
- NEVER invent a memo. If no memo is mentioned for a recipient, omit the "memo" field for that recipient entirely. If no batch memo is mentioned, omit "batchMemo" entirely
- A recipient's name is NOT a memo. Only set "memo" when the instruction explicitly asks for a memo

- Return ONLY valid JSON, no markdown, no explanation

Output format:
{
  "recipients": [
    { "name": "string", "address": "0x...", "amount": "string", "memo": "string - include ONLY when a memo is given for this payment" }
  ],
  "token": "USDC",
  "totalAmount": "string",
  "batchMemo": "string - include ONLY when a batch-level memo is given"
}

If you cannot parse, return:
{ "recipients": [], "token": "USDC", "totalAmount": "0", "error": "description of what is missing" }`;

export async function parsePaymentInstruction(
  instruction: string
): Promise<ParsedBulkPay> {
  const response = await authFetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instruction }),
  });

  if (!response.ok) {
    throw new Error("Agent API request failed: " + response.status);
  }

  const data = await response.json();

  if (data.error && !data.recipients) {
    throw new Error(data.error);
  }

  return data as ParsedBulkPay;
}

export { SYSTEM_PROMPT };
