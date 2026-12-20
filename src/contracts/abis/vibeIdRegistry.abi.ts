/**
 * VibeID Registry ABI (Phase D).
 *
 * Source: Sourcify verified contract, exact match, Arc Mainnet
 * 0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8 (verified 2026-11-29).
 * The testnet registry 0x6ac5cb9a51e2d994ef564b7033525d75bbc1b488
 * answers the same interface (resolve and handleOf read live on
 * both networks during the Phase D build).
 *
 * Contract rules, from the verified source: handles are 3 to 30
 * bytes, lowercase a-z, 0-9 and underscore after normalization;
 * one handle per address; register, updateAddress and
 * releaseHandle are owner actions. releaseHandle is deliberately
 * not surfaced in the app (plan decision, default no).
 */
export const VIBE_ID_REGISTRY_ABI = [
  {
    type: "error",
    name: "HandleAlreadyOwned",
    inputs: [{ name: "owner", type: "address" }],
  },
  {
    type: "error",
    name: "HandleNotOwned",
    inputs: [
      { name: "handle", type: "string" },
      { name: "caller", type: "address" },
    ],
  },
  {
    type: "error",
    name: "HandleTaken",
    inputs: [{ name: "handle", type: "string" }],
  },
  { type: "error", name: "InvalidHandle", inputs: [] },
  { type: "error", name: "ZeroAddress", inputs: [] },
  {
    type: "event",
    name: "HandleRegistered",
    inputs: [
      { name: "handle", type: "string", indexed: true },
      { name: "owner", type: "address", indexed: true },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "HandleReleased",
    inputs: [
      { name: "handle", type: "string", indexed: true },
      { name: "owner", type: "address", indexed: true },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "HandleTransferred",
    inputs: [
      { name: "handle", type: "string", indexed: true },
      { name: "oldOwner", type: "address", indexed: true },
      { name: "newOwner", type: "address", indexed: true },
    ],
    anonymous: false,
  },
  {
    type: "function",
    name: "handleOf",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "handle", type: "string" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "register",
    inputs: [{ name: "handle", type: "string" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "resolve",
    inputs: [{ name: "handle", type: "string" }],
    outputs: [{ name: "owner", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "updateAddress",
    inputs: [
      { name: "handle", type: "string" },
      { name: "newAddress", type: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;
