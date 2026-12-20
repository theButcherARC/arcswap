import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy - VibeFlow",
  description:
    "What VibeFlow stores, what is public onchain, and what VibeFlow never sees: your keys and your funds stay yours.",
};

const SECTIONS = [
  {
    heading: "The short version",
    body: [
      "VibeFlow stores the account details needed to run the app: your linked logins, your profile, and your app settings. Your wallet keys are never stored by VibeFlow and are never visible to it. Your payments happen onchain, where they are public by nature.",
    ],
  },
  {
    heading: "What VibeFlow stores",
    body: [
      "Account records: the identifiers of your linked X and Google logins, your X username, your wallet address, and when the account was created. If you set a backup password, only a strong one-way hash of it is stored, never the password itself.",
      "Profile and app data: your display name, bio, and other profile fields you choose to add, your claimed VibeID handle, your schedules and drafts, and your security settings such as whether two-factor authentication is on. Two-factor secrets are stored encrypted, and backup codes are stored only as one-way digests.",
      "Consent records: which version of the Terms and Privacy Policy you agreed to, and when. This is shown to you in Account security.",
      "Email: if you add and verify an email for password reset codes, that address is stored for that purpose. An email that arrives through a social login is not treated as verified until you prove it with a code.",
    ],
  },
  {
    heading: "What VibeFlow never sees",
    body: [
      "Your private keys and seed phrases. The embedded wallet is provided by our wallet provider and signing happens through it; when you export your key, it is shown inside the provider's own secure window and VibeFlow cannot access it.",
      "Your social account passwords. Sign-in happens with X, Google, or a passkey on your device; VibeFlow receives confirmation that you signed in, not your password for those services.",
    ],
  },
  {
    heading: "What is public onchain",
    body: [
      "Arc is a public blockchain. Wallet addresses, balances, transactions, and claimed VibeID handles are visible to anyone, forever, whether or not they use VibeFlow. Your public profile page shows the profile details you chose to publish and your handle.",
      "Think before putting personal details in a display name, bio, or payment note. Onchain records cannot be edited or deleted by VibeFlow.",
    ],
  },
  {
    heading: "Service providers",
    body: [
      "VibeFlow relies on a small number of providers to run: a wallet and login provider for embedded wallets and social sign-in, hosting and database providers for the app, and an email provider for reset codes when email sending is switched on. Each receives only what it needs to do its job.",
      "VibeFlow does not sell your personal data. Data is shared outside these providers only where the law requires it, or to protect the service and its users from abuse.",
    ],
  },
  {
    heading: "Cookies and sessions",
    body: [
      "The app uses the session cookies and local storage needed to keep you signed in and remember choices such as your network. There are no advertising trackers in the app. Signing out ends the session on that device; Account security can sign out every password session.",
    ],
  },
  {
    heading: "Keeping and deleting data",
    body: [
      "Account data is kept while your account exists. If you want your app account data deleted, contact VibeFlow on X at @The_Last_Dip from the account concerned. Deleting app data does not delete onchain records, your wallet, or your claimed handle, which live on the blockchain and stay under your control.",
    ],
  },
  {
    heading: "Your responsibility",
    body: [
      "Anyone with your exported key, your unlocked device, or your signed-in session can act as you. Guard your key like cash, keep your backup login and passkey in place, and never share codes with anyone. VibeFlow will never ask for your password, key, or codes.",
    ],
  },
  {
    heading: "Changes to this policy",
    body: [
      "When this policy or the Terms change in a way that matters, the version at the top of this page changes and you will be asked to agree again inside the app. The version you agreed to, and the date, are shown in Account security.",
    ],
  },
  {
    heading: "Contact",
    body: [
      "Questions about privacy: reach VibeFlow on X at @The_Last_Dip. Please do not send passwords, keys, or codes in any message.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      subtitle="What the app stores, what is public onchain, and what VibeFlow never sees. Plain words, no dark corners."
      sections={SECTIONS}
    />
  );
}
