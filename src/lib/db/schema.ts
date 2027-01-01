import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

// ── Better Auth tables ──────────────────────────────────────────────────────

export const user = pgTable('user', {
  id:            text('id').primaryKey(),
  name:          text('name').notNull(),
  email:         text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image:         text('image'),
  username:      text('username'),
  // Dormant legacy column (Phase E): the old payment code. Not
  // read, shown, or resolved anywhere; kept so historical rows
  // stay intact. The claimed handle is the only VibeID.
  vibeId:        text('vibeId').unique(),
  createdAt:     timestamp('createdAt').notNull().defaultNow(),
  updatedAt:     timestamp('updatedAt').notNull().defaultNow(),
})

export const session = pgTable('session', {
  id:         text('id').primaryKey(),
  expiresAt:  timestamp('expiresAt').notNull(),
  token:      text('token').notNull().unique(),
  createdAt:  timestamp('createdAt').notNull().defaultNow(),
  updatedAt:  timestamp('updatedAt').notNull().defaultNow(),
  ipAddress:  text('ipAddress'),
  userAgent:  text('userAgent'),
  userId:     text('userId').notNull().references(() => user.id),
})

export const account = pgTable('account', {
  id:                     text('id').primaryKey(),
  accountId:              text('accountId').notNull(),
  providerId:             text('providerId').notNull(),
  userId:                 text('userId').notNull().references(() => user.id),
  accessToken:            text('accessToken'),
  refreshToken:           text('refreshToken'),
  idToken:                text('idToken'),
  accessTokenExpiresAt:   timestamp('accessTokenExpiresAt'),
  refreshTokenExpiresAt:  timestamp('refreshTokenExpiresAt'),
  scope:                  text('scope'),
  password:               text('password'),
  createdAt:              timestamp('createdAt').notNull().defaultNow(),
  updatedAt:              timestamp('updatedAt').notNull().defaultNow(),
})

export const verification = pgTable('verification', {
  id:          text('id').primaryKey(),
  identifier:  text('identifier').notNull(),
  value:       text('value').notNull(),
  expiresAt:   timestamp('expiresAt').notNull(),
  createdAt:   timestamp('createdAt').notNull().defaultNow(),
  updatedAt:   timestamp('updatedAt').notNull().defaultNow(),
})

// ── Social Pay table ────────────────────────────────────────────────────────

export const socialProfiles = pgTable('social_profiles', {
  id:            text('id').primaryKey(),
  username:      text('username').notNull().unique(), // X username (unique identifier)
  xUserId:       text('xUserId'),                       // X user ID for future use
  walletAddress: text('walletAddress').notNull(),
  userId:        text('userId'),
  verified:      boolean('verified').notNull().default(false),
  addedByAdmin:  boolean('addedByAdmin').notNull().default(false),
  createdAt:     timestamp('createdAt').notNull().defaultNow(),
  updatedAt:     timestamp('updatedAt').notNull().defaultNow(),
})

// ── Public profile extras (bio, telegram, display name override) ──────────
// Filled from the profile page; everything public on /u/<handle> reads these
// first and falls back to the X-provided name on the user row.
export const userProfiles = pgTable('user_profiles', {
  userId:      text('userId').primaryKey().references(() => user.id),
  displayName: text('displayName'),
  bio:         text('bio'),
  telegram:    text('telegram'),
  updatedAt:   timestamp('updatedAt').notNull().defaultNow(),
})

// ── Scheduled payments table ───────────────────────────────────────────────

export const scheduledBatches = pgTable('scheduled_batches', {
  id:           text('id').primaryKey(),
  userId:       text('userId').notNull().references(() => user.id),
  tokenSymbol:  text('tokenSymbol').notNull(),              // USDC or EURC
  totalAmount:  text('totalAmount').notNull(),              // total as decimal string
  recipients:   text('recipients').notNull(),               // JSON: [{ name, address, amount }]
  memo:         text('memo'),
  scheduledFor: timestamp('scheduledFor').notNull(),
  status:       text('status').notNull().default('pending'), // pending | sent | cancelled
  txHash:       text('txHash'),
  createdAt:    timestamp('createdAt').notNull().defaultNow(),
  updatedAt:    timestamp('updatedAt').notNull().defaultNow(),
})

// ── VibeSquare feed table ───────────────────────────────────────────────────

export const squarePosts = pgTable('square_posts', {
  id:            text('id').primaryKey(),
  walletAddress: text('walletAddress').notNull(),
  handle:        text('handle'),                            // linked X handle, when known
  content:       text('content').notNull(),
  createdAt:     timestamp('createdAt').notNull().defaultNow(),
})

export const squareRequests = pgTable('square_requests', {
  id:            text('id').primaryKey(),
  walletAddress: text('walletAddress').notNull(),
  handle:        text('handle'),                            // linked X handle, when known
  amount:        text('amount').notNull(),                   // USDC amount, decimal string
  note:          text('note').notNull(),                     // what the request is for
  status:        text('status').notNull().default('open'),   // open | closed
  createdAt:     timestamp('createdAt').notNull().defaultNow(),
})

// ── Privy account linking record (VibeWallet Phase C1) ─────────────────────
// Maps a Privy user (the X and Google login surface) to the app user
// record. Created on first Privy login by /api/account/link from a
// verified Privy identity token. Accounts are never linked by matching
// email alone; the only automatic match to a legacy app user is the X
// account subject recorded by the old Better Auth Twitter provider.
export const privyLinks = pgTable('privy_links', {
  id:                    text('id').primaryKey(),
  privyUserId:           text('privyUserId').notNull().unique(),
  userId:                text('userId').notNull().references(() => user.id),
  embeddedWalletAddress: text('embeddedWalletAddress'),
  xSubject:              text('xSubject'),
  xUsername:             text('xUsername'),
  googleSubject:         text('googleSubject'),
  googleEmail:           text('googleEmail'),
  createdAt:             timestamp('createdAt').notNull().defaultNow(),
  updatedAt:             timestamp('updatedAt').notNull().defaultNow(),
})

// ── Password login attempts (VibeWallet Phase C2) ──────────────────────────
// Failed password sign-in and code-send attempts, for the per-account
// lockout (5 failed sign-ins per 15 minutes) and IP throttling. Rows
// are pruned by age on write; the table is created on first use, the
// same pattern as privy_links, so C2 ships without a manual migration.
export const passwordLoginAttempts = pgTable('password_login_attempts', {
  id:        text('id').primaryKey(),
  userId:    text('userId'),
  ipAddress: text('ipAddress'),
  kind:      text('kind').notNull(), // sign-in-failed | code-sent | totp-failed
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})

// ── TOTP two-factor (VibeWallet Phase C3) ───────────────────────────────────
// Optional authenticator-app 2FA. The secret is AES-256-GCM encrypted
// with the app secret, backup codes are HMAC digests only, and
// lastUsedCounter makes every TOTP code single-use. A row with
// enabled=false is a pending enrolment that never verified. Created
// on first use, the same pattern as privy_links, so C3 ships without
// a manual migration.
export const twoFactor = pgTable('two_factor', {
  id:              text('id').primaryKey(),
  userId:          text('userId').notNull().unique().references(() => user.id),
  secretEncrypted: text('secretEncrypted').notNull(),
  enabled:         boolean('enabled').notNull().default(false),
  backupCodes:     text('backupCodes').notNull().default('[]'), // JSON HMAC digests
  lastUsedCounter: text('lastUsedCounter'),
  createdAt:       timestamp('createdAt').notNull().defaultNow(),
  updatedAt:       timestamp('updatedAt').notNull().defaultNow(),
})

// ── VibeID claim cache (VibeWallet Phase D) ────────────────────────────────
// The registry contract is the truth for handles; this table only
// caches a verified claim for display and password sign-in by
// handle. Rows are written only after the server reads resolve()
// onchain and matches it to the account's embedded wallet.
// Created on first use, the same pattern as privy_links.
export const vibeidClaims = pgTable('vibeid_claims', {
  id:            text('id').primaryKey(),
  userId:        text('userId').notNull().references(() => user.id),
  handle:        text('handle').notNull(),
  walletAddress: text('walletAddress').notNull(),
  chainId:       integer('chainId').notNull(),
  txHash:        text('txHash'),
  createdAt:     timestamp('createdAt').notNull().defaultNow(),
  updatedAt:     timestamp('updatedAt').notNull().defaultNow(),
})


// ── Consent records (Haroon order, 2026-12-20) ─────────────────────────────
// One row per agreement: account, Terms and Privacy version, and
// when it was agreed. A version bump asks again; old rows stay as
// the record. Created on first use, same pattern as privy_links.
export const consentRecords = pgTable('consent_records', {
  id:        text('id').primaryKey(),
  userId:    text('userId').notNull().references(() => user.id),
  version:   text('version').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})

// Get Paid Link v1 (2026-12-27). Created on first use.
export const payLinks = pgTable('pay_links', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  referenceCode: text('referenceCode').notNull().unique(),
  ownerUserId: text('ownerUserId').notNull().references(() => user.id),
  freelancerName: text('freelancerName').notNull(),
  handle: text('handle'),
  recipientWallet: text('recipientWallet').notNull(),
  clientName: text('clientName'),
  title: text('title').notNull(),
  description: text('description').notNull(),
  scope: text('scope'),
  terms: text('terms'),
  invoiceNumber: text('invoiceNumber'),
  amount: text('amount').notNull(),
  fee: text('fee').notNull().default('0'),
  status: text('status').notNull().default('active'),
  dueAt: timestamp('dueAt'),
  expiresAt: timestamp('expiresAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})
export const payLinkPayments = pgTable('pay_link_payments', {
  id: text('id').primaryKey(),
  payLinkId: text('payLinkId').notNull(),
  txHash: text('txHash').notNull().unique(),
  payerWallet: text('payerWallet').notNull(),
  amount: text('amount').notNull(),
  chainId: integer('chainId').notNull(),
  blockNumber: text('blockNumber'),
  paidAt: timestamp('paidAt').notNull().defaultNow(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})
export const payLinkEvents = pgTable('pay_link_events', {
  id: text('id').primaryKey(),
  payLinkId: text('payLinkId').notNull(),
  kind: text('kind').notNull(),
  detail: text('detail'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})

// V1.1 sections (2026-12-29). Draft and policy surfaces only:
// no table here moves money. Created on first use, same pattern
// as pay_links, so no manual migration ships with the code.
export const earnBounties = pgTable('earn_bounties', {
  id: text('id').primaryKey(),
  ownerUserId: text('ownerUserId').notNull().references(() => user.id),
  title: text('title').notNull(),
  description: text('description').notNull(),
  rewardAmount: text('rewardAmount').notNull(),
  status: text('status').notNull().default('draft'), // draft only until escrow contract is live
  deadlineAt: timestamp('deadlineAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})
export const scheduledAutomation = pgTable('scheduled_automation', {
  id: text('id').primaryKey(),
  ownerUserId: text('ownerUserId').notNull().references(() => user.id),
  perRunCap: text('perRunCap').notNull(),
  monthlyCap: text('monthlyCap').notNull(),
  status: text('status').notNull().default('active'), // active | revoked | expired (derived)
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})
export const creatorApplications = pgTable('creator_applications', {
  id: text('id').primaryKey(),
  ownerUserId: text('ownerUserId').notNull().references(() => user.id),
  handle: text('handle').notNull(),
  pitch: text('pitch').notNull(),
  links: text('links').notNull().default('[]'), // JSON array of https URLs, max 3
  status: text('status').notNull().default('pending'), // pending | approved | rejected (manual review)
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})
export const giveCampaigns = pgTable('give_campaigns', {
  id: text('id').primaryKey(),
  ownerUserId: text('ownerUserId').notNull().references(() => user.id),
  title: text('title').notNull(),
  cause: text('cause').notNull(),
  goalAmount: text('goalAmount').notNull(),
  status: text('status').notNull().default('draft'), // draft only until donation rails are live
  endsAt: timestamp('endsAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

// VibeKart by VibeFlow (2027-01-01). Digital products, approved
// sellers only, manual copyright review before a product lists.
// deliveryContent is never returned by a public route; only a
// buyer with a verified paid order can download it.
export const kartProducts = pgTable('kart_products', {
  id: text('id').primaryKey(),
  sellerUserId: text('sellerUserId').notNull().references(() => user.id),
  sellerHandle: text('sellerHandle'),
  sellerWallet: text('sellerWallet').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('AI skill'),
  priceUsdc: text('priceUsdc').notNull(),
  license: text('license').notNull(),
  refundPolicy: text('refundPolicy').notNull(),
  previewText: text('previewText').notNull().default(''),
  fileName: text('fileName').notNull(),
  fileType: text('fileType').notNull().default('text/markdown'),
  deliveryContent: text('deliveryContent').notNull(),
  deliveryLink: text('deliveryLink'), // Drive or Dropbox, buyer gets it after payment
  fileHash: text('fileHash').notNull(),
  status: text('status').notNull().default('pending_review'), // draft | pending_review | approved | rejected
  reviewNote: text('reviewNote'),
  scanStatus: text('scanStatus'), // pass | flag | null, AI basic scan, not a guarantee
  scanNote: text('scanNote'),
  scannedAt: timestamp('scannedAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})
export const kartOrders = pgTable('kart_orders', {
  id: text('id').primaryKey(),
  productId: text('productId').notNull(),
  buyerUserId: text('buyerUserId').notNull().references(() => user.id),
  sellerUserId: text('sellerUserId').notNull(),
  priceUsdc: text('priceUsdc').notNull(),
  feeUsdc: text('feeUsdc').notNull(),
  sellerNetUsdc: text('sellerNetUsdc').notNull(),
  status: text('status').notNull().default('created'), // created | paid
  txHash: text('txHash').unique(),
  payerWallet: text('payerWallet'),
  downloadCount: integer('downloadCount').notNull().default(0),
  paidAt: timestamp('paidAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

// Buyer ratings, only after a paid order (2027-01-01).
export const kartReviews = pgTable('kart_reviews', {
  id: text('id').primaryKey(),
  productId: text('productId').notNull(),
  buyerUserId: text('buyerUserId').notNull().references(() => user.id),
  buyerHandle: text('buyerHandle'),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull().default(''),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})
