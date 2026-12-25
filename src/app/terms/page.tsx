import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service - VibeFlow",
  description:
    "The plain terms for using VibeFlow: non-custodial wallet, final onchain payments, fees shown before you sign, and your account responsibility.",
};

const SECTIONS = [
  {
    heading: "What VibeFlow is",
    body: [
      "VibeFlow is a payments app on Arc. It helps you send USDC, claim a VibeID handle, and use related tools inside the app. VibeFlow is software, not a bank, not an exchange, and not a custodian.",
      "By creating an account or using VibeFlow, you agree to these terms and to the Privacy Policy. If you do not agree, do not use the app.",
    ],
  },
  {
    heading: "Your wallet, your keys, your funds",
    body: [
      "VibeFlow is non-custodial. Your wallet is created for your account at sign-in and is controlled by your logins and your device. VibeFlow never holds your funds and never holds your private keys.",
      "Because of that, VibeFlow cannot move, freeze, recover, or refund money in your wallet. If you export your wallet key, anyone who has that key controls the wallet. Keep it somewhere only you can reach, and never share it.",
    ],
  },
  {
    heading: "Payments are final",
    body: [
      "Onchain transactions cannot be reversed. Once you sign and a payment is sent, VibeFlow cannot undo it, even if the address, handle, or amount was wrong. Check the recipient, the amount, and the network on the review card before you sign.",
      "Network fees are paid to the network, not to VibeFlow, and they can change. The app shows a live fee estimate before signing where it can; the final fee is set by the network when the transaction runs.",
    ],
  },
  {
    heading: "Fees",
    body: [
      "BatchPay charges a protocol fee of 0.2% of the batch total, with a minimum fee of 0.01 USDC. The exact fee is shown on the review card before you sign.",
      "Other tools in the app may carry their own fee. Where a fee applies, it is stated on the screen before you confirm. If a screen does not state a VibeFlow fee, VibeFlow does not take one for that action, though network fees still apply.",
    ],
  },
  {
    heading: "Your account and backup responsibility",
    body: [
      "Keeping access to your account is your responsibility. VibeFlow asks every account to set a backup password and link a backup login, and offers a passkey and optional two-factor authentication, because a suspended or locked social account can otherwise lock you out of your wallet.",
      "Your backup password protects your VibeFlow account. It never touches your wallet keys and it cannot by itself recover your wallet. Your wallet is protected by your wallet login, your backup login, and your passkey.",
      "You are responsible for activity signed from your account and wallet. If you believe someone else has access, change your password, review your connected apps in Account security, and move your funds to a wallet only you control.",
    ],
  },
  {
    heading: "VibeID handles",
    body: [
      "Your username comes from your X account. Without X there is no username and no VibeID. Claiming a VibeID writes the handle onchain in the VibeID registry, linked to your wallet address. A handle is 3 to 30 lowercase letters, numbers, or underscores, and one wallet can hold one handle.",
      "Handles are first come, first served onchain. A claimed handle does not prove who a person is; it only proves that the wallet controls that handle. Always confirm you are paying the right person before sending.",
      "Do not claim a handle to impersonate another person or project. VibeFlow may hide impersonating or abusive handles inside the app, though the onchain record itself cannot be edited by VibeFlow.",
    ],
  },
  {
    heading: "Fair use",
    body: [
      "Use VibeFlow only for lawful purposes. Do not use it to defraud, impersonate, spam, or harm other people, and do not try to break, overload, or gain unauthorized access to the app or other accounts.",
      "VibeFlow may limit or close app access for accounts that abuse the service. Closing app access does not move or freeze funds in your wallet, which remains yours.",
    ],
  },
  {
    heading: "No financial advice",
    body: [
      "Nothing in VibeFlow is financial, investment, tax, or legal advice. Prices, balances, and network information shown in the app can be delayed or wrong. You make your own decisions and carry your own risk.",
    ],
  },
  {
    heading: "No warranty: service as it is",
    body: [
      "VibeFlow is provided as it is and as available. Features can change, pause, or be removed. The app depends on networks, wallet providers, and other services outside VibeFlow's control, and those can fail or change without notice.",
      "To the extent the law allows, VibeFlow is not liable for losses from transactions you signed, lost access to your accounts or keys, network failures, or third-party services. Nothing in these terms removes rights you have under applicable law that cannot be removed by agreement.",
    ],
  },
  {
    heading: "Changes to these terms",
    body: [
      "When these terms or the Privacy Policy change in a way that matters, the version at the top of this page changes and you will be asked to agree again inside the app before continuing to use your account. The version you agreed to, and the date, are shown in Account security.",
    ],
  },
  {
    heading: "Contact",
    body: [
      "Questions about these terms: contact the founder, Haroon, on X at @The_Last_Dip (x.com/The_Last_Dip). There is no support desk that can recover wallets or reverse payments, so please do not send your password, key, or codes to anyone claiming to help.",
    ],
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      subtitle="The plain agreement for using VibeFlow. Short on purpose: your wallet is yours, payments are final, fees are shown before you sign."
      sections={SECTIONS}
    />
  );
}
