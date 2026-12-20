# VibeFlow DESIGN.md

How VibeFlow should look and feel. AGENTS/build notes say how the project is built; this file is the design contract. When a screen is built or changed, follow this file. When the owner locks a new design decision, update this file in the same change.

## 1. Theme

Light premium (theme v2, owner decision Oct 29 2026, supersedes the dark theme). The people layer of Arc should feel like a quiet, expensive fintech product: paper-white surfaces, hairline borders instead of stacked boxes, one accent color, big confident headlines, and a lot of empty space. The owner avatar or character never appears anywhere in this product. Layout discipline comes from the owner's portfolio (haroon-web3.vercel.app): breathing space, very little text, one idea per view, clean and simple motion, never tacky or flashy. If a screen feels dense like a document, it is wrong.

## 2. Colors

Tokens live in src/app/globals.css and are the single source. Use the CSS variables, never raw hex in components.

- --bg #f5f6fa: page background.
- --bg-raised #ffffff: raised panels and cards.
- --glass #ffffff: card surfaces (strips, composer).
- --glass-strong #eceff6: hover and emphasis surface.
- --line rgba(11, 13, 22, 0.09): every border and divider. Hairlines only.
- --fg #0b0d16: primary text.
- --fg-muted #59637a: secondary text.
- --fg-faint #8b94a9: tertiary text, timestamps, hints.
- --accent #2775ca: USDC blue. The only accent. Primary actions, live indicators, links of consequence.
- --accent-soft rgba(39, 117, 202, 0.1): accent tint backgrounds.
- --data #1f6fd0: data blue for numbers' unit labels and chart-like details.
- --success #12805c: success and PASS states. --danger #c22744: errors and destructive actions. --warn #a35a08: warnings. Each has a soft tint (--success-soft, --danger-soft, --warn-soft) for badge and alert fills, on the --accent-soft pattern. Semantic UI uses these tokens, never Tailwind palette colors.
- --radius 16px: default corner radius.

The logo gradient (violet to blue V mark) is brand art and stays as it is; it never recolors the UI.
- The logo is always shown as a full official variant: never cropped, never set into a small black tile, never redrawn.
No other accent colors. No gradient washes on surfaces.

## 3. Typography

- Headlines: the app sans, bold, tight tracking, large. One statement per hero.
- Receipts and the proof page are the one exception to the sans: big amounts there set in a serif display face. Labels stay mono uppercase everywhere.
- Body: 14px, relaxed leading, --fg-muted for supporting copy. Secondary and meta text: 12px.
- Mono: uppercase labels (the .mono-label class) and all numbers (font-mono). Numbers are always live or clearly labelled as a window (for example, last ~10 min). Never show a number that is not real.
- Inputs and textareas are 16px or larger on mobile (smaller text triggers iOS zoom).

## 4. Components

- Primary button: --accent background, white text, pill or the landing's squared style per surface, label names the exact action (Post, Send tip, Launch App).
- Secondary button: hairline border, --fg-muted text, brightens on hover.
- Cards and strips: --glass or --bg-raised with a --line border, divided by hairlines (divide-y / gap-px grids), never shadow stacks.
- Interior cards (owner order, Dec 9 2026, adopting the RelayPay interior system): app-interior cards are white --bg-raised, radius 24px (sub-cards 16px), with one soft diffuse shadow, 0 10px 30px rgba(11, 13, 22, 0.05). This supersedes the flat, shadowless interior guidance for app screens; the landing keeps its own treatment. Page headers are a sentence-case bold H1 (~30px), one muted subtitle, and a pale pill badge naming the section. Card section headers are sentence-case bold (~18px) with a 42px --accent-soft icon chip and a muted subtitle, never mono uppercase. Inputs are white-filled with a semibold label above the field (helper text right-aligned on the label row), radius 14px, one accent focus ring. Segmented controls are pale --glass-strong pill containers with a white selected pill. Primary buttons are full pills (--accent, ~54px) living at the bottom of their card. Mono stays only for numbers and tiny status pills.
- Review step before signing is always one clean summary card: recipients, total, fee, then the sign action. Nothing moves before the user sees it.
- Auth wall and sign-in (Phase C1): app routes require sign-in; the landing, roadmap and public profiles stay public. The sign-in screen (/welcome) is one centered interior card (radius 24, soft shadow) on the page background with a minimal logo top row, no app chrome. Two doors only, Continue with X (filled --fg pill) and Continue with Google (white hairline pill), each at least 54px, full width. Copy states plainly that the wallet is created at sign-in and that X unlocks the VibeID name; it never promises a claimed handle before the claim exists. While sign-in state is being checked, app routes show the shell with a quiet skeleton card, never app content. A Google-only account roams the app; VibeID-gated surfaces (profile and claim, Square posting identity, pay by handle identity) show one shared inline connect-X prompt at the point of use, a sub-card with the reason in one line and a Connect X pill, never a dead end or a blocking modal. There is no Connect Wallet surface anywhere (Haroon, 2026-12-13): entry is Sign in, the embedded VibeFlow wallet created at sign-in is the app wallet and the default signer for every send, and the top bar identity is the profile control described below, never a wallet chip. An external wallet connects and disconnects only inside the Add funds section, as a funding source for transfer-in and CCTP bridge-in, and it never becomes the signer for sends. Copy outside Add funds never tells a user to connect a wallet; it says sign in, or add funds. The landing header carries Sign in (quiet text action) and Sign up (primary pill), both to /welcome, Sign up with mode=signup so the screen copy matches; Join with X is retired everywhere, hero CTAs say Sign up.
- Backup password and security settings (Phase C2): /welcome carries a third door under a hairline divider, VibeID or email plus password, with a forgot-password flow that emails a 6-digit reset code (15-minute expiry) to the verified email. The password is mandatory for every account: after sign-in a dismissible prompt card under the top bar keeps returning each session until it is set, and the copy says it is required and why. Account security lives at /settings/security in the interior system: backup password card (set or change, sign-in name shown, the rule and the wallet-keys isolation line under the field), verified email card (code entry, honest not-switched-on note when email sending is unconfigured), and password sessions card (sign out all password sessions, with the Privy session separation stated). A password session opens the account only; send surfaces tell a password-only visitor plainly to sign in with X or Google to sign payments, and the profile menu carries that same door. Password copy never promises wallet recovery: the password never touches wallet keys. Backup login is mandatory, not optional (Haroon, 2026-12-17): a signed-in user with only one social login gets the same returning prompt to link the second login (X arrivals link Google, Google arrivals link X), with the plain reason stated, if your X account is suspended, your backup login is how you keep your wallet. Connected apps show which logins are linked and which is missing, with the link action in place, on the profile page and in Account security from one shared component; linking always runs inside the active authenticated session and never by matching email alone.
- Passkey, key export, recovery (Phase C4, pulled up after C2): Account security carries a Passkey card (state shown, Add passkey in place, copy states it is another way back into the wallet if a social account is lost; prompted in settings, never a hard trap), an Export wallet key card (honest explanation, same address into MetaMask, same VibeID, anyone with the key controls the wallet, never share it; initiation gated behind backup password confirmation verified server-side, plus a TOTP code once two-factor is on; no password set means set one first; a password-only session is told to sign in with X or Google first), and a How recovery works card in plain words (password protects the app account, wallet login plus backup login plus passkey protect the wallet, suspension path, exported key is full control). The key is shown only inside the wallet provider's own secure window; our UI never displays, logs, or stores key material. Connected apps list the passkey as a row beside X and Google.
- Two-factor authentication (Phase C3): optional, never forced enrolment. Account security carries a Two-factor authentication card: off state explains in plain words what it protects with authenticator app examples; setup shows a QR code plus a manual entry key and turns on only after the first code verifies; backup codes (10, single-use each) show once with a save-them warning and a dismiss action. Once on, tier 1 actions ask for the 6-digit code inline where the action lives: changing the backup password, exporting the wallet key (on top of password confirmation), turning two-factor off (password plus code), and making new backup codes (code, old codes die). Code fields are numeric, one-time-code autocomplete, labelled Authenticator code, with one helper line saying why. Wrong codes get one plain error; lockout copy names the 15-minute wait. VibeID-gated surfaces ask the one shared requireVibeId helper in src/lib/access.ts and show the connect-X prompt inline; no surface re-derives the gate.
- Profile menu (Haroon, 2026-12-18): the top bar account control is a profile avatar button, like the big apps, not a wallet chip. Avatar image when the account has one, else clean initials on the accent-soft token. The dropdown is a white radius-24 card with soft shadow: header row with avatar, display name or @username, and VibeID or short wallet address as the secondary line; then icon menu items at least 44px, Profile, Connected apps (profile page section), Account security, Add funds, Copy wallet address; a hairline divider; Sign out. All settings live in this menu. It closes on outside press and Escape, Escape returns focus to the avatar, and items are keyboard reachable. The wallet address stays visible inside Add funds and on the profile page, just not as the top bar identity. A password-only session shows the same profile control, with Sign in with X or Google to sign payments in the menu. Signed out, the top bar shows Sign in.
- Funding surface (Add funds, Phase F): the embedded wallet card leads with the live balance in mono, then the address with copy and QR; funded state is a tiny mono status pill (Funded / Not funded yet). Each funding route is its own card with the same review-then-sign shape, honest step states, and fees shown from a live estimate before signing, never hardcoded.
- Every claim in copy is true of the implementation, not the intention. If a send approves tokens, the screen says it approves exactly that amount. "Zero approvals", "no fees", "instant" appear only when they are literally true of the flow.
- Batch receipts are a perforated payslip card. Proof checks are PASS-pill rows. Receipt and proof surfaces may use a warm paper tint with a faint dot grid; app screens never do.
- Live badge: small pill with a pulsing --accent dot and a mono LIVE label.
- Status tags are honest: Live now only when it works in production today, Coming soon otherwise.
- Feature names say what the thing does today. The bulk-pay drafting page is named AI, never AI Pay, never AI Payment Agent: the AI drafts, the user reviews and signs. A name never promises a capability the product does not have yet.
- The Built with Arc Studio badge stays: a small floating pill, bottom right, on app screens and the landing, linking to Arc Studio.

## 5. Layout

- App screens: max-w-3xl column for feed-like pages, max-w-5xl/6xl for data and landing.
- One section, one message. Sections separated by whitespace and hairlines, not boxes inside boxes.
- Everything reachable within two taps from the sidebar (mobile bottom bar: Home, Vibrain, Square, Earn, Pay).
- Landing: hero statement, live numbers strip, product screen, numbered how-it-works (1 Sign in, 2 Add recipients, 3 Review and send), features, FAQ, footer with the onchain contract proof row.
- The landing headline is locked: "The people layer of Arc." It never changes. Outcome wording goes in the subtext, never in the headline.

## 6. Elevation

Flat by design on the landing. Depth comes from surface color steps (bg, bg-raised, glass) and hairlines. Shadows are effectively banned except the product-preview treatment on the landing and, since Dec 9 2026, the single soft card shadow on app interiors defined in §4. Floating elements (USDC coins) belong on the landing only. Receipt and proof surfaces follow §4 instead: the perforated payslip card is a paper artifact, presented as one, not app chrome.

## 7. Do and do not

Do: whitespace, hairlines, mono numbers, live data, plain words, fees and totals upfront, empty states that say what happens next.
Do not: invented stats, fake balances or zeros presented as data, gradient text, emoji clusters, hype copy, more than one accent, animations that bounce or flash, a screen that needs a paragraph to explain itself.

## 8. Responsive behavior

Mobile first; the owner's phone is the acceptance test. Tap targets at least 44px. Tap feedback is instant (hover/active states, disabled while pending). Every send is simulated before the wallet opens so it does not fail at signing. A feature is not done until it has been checked at phone width.
- Fast load is part of done: a slow first paint on the owner's phone is a defect, not a polish item.
- Motion: feedback starts on pointer-down, never waits for release. Transitions use the settle curve (--ease-settle), critically damped, no overshoot. Drawers and menus stay interruptible: they can be reversed mid-motion and never lock input. Under prefers-reduced-motion, reveals show instantly with no transition and the drawer snaps.

## 9. Agent prompt guide

Build to this file first, then the code tokens. Where this file is silent, apply Vercel's Web Interface Guidelines (accessibility, focus, forms, loading and error states) and restrained taste: low variance, low motion, low density. Never invent a stat, a partner, or a feature state. Site copy is plain English; errors tell the user how to fix the problem. If a component needs a new color, size, or pattern, stop and extend this file instead of improvising.
