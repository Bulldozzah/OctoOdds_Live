/**
 * Facts the legal pages and the sign-up box share. Change them here once and
 * every policy, the footer links and the recorded acceptance stay in step.
 */
export const BUSINESS_NAME = "OctoOdds";
export const COMPANY_NAME = "Macxion Tech Solutions Limited";
export const COMPANY_REG_NO = "120241010361";
export const COMPANY_ADDRESS = "1/55504 Shantumbu, Lusaka South, Lusaka Province, Zambia";
export const SUPPORT_EMAIL = "support@octoodds.com";
export const MIN_AGE = 18;
export const GOVERNING_LAW = "the Republic of Zambia";
export const DATA_LAW = "the Data Protection Act No. 3 of 2021 of Zambia";
export const LAST_UPDATED = "24 November 2026";

/** One sentence naming who runs the service; shown on the Terms, Privacy, Refunds and About pages. */
export const OPERATOR_LINE = `${BUSINESS_NAME} is operated by ${COMPANY_NAME}, a private company limited by shares registered in ${GOVERNING_LAW} (company no. ${COMPANY_REG_NO}), registered office ${COMPANY_ADDRESS}. In these policies "we", "us" and "our" mean ${COMPANY_NAME}.`;

/**
 * Bump when the Terms, Privacy or Refund policy change in a way that needs
 * fresh agreement. Stored on the account at sign-up as proof of what was accepted.
 */
export const TERMS_VERSION = "2026-11-24";

export const LEGAL_LINKS = [
  { to: "/terms", label: "Terms & Conditions" },
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/cookies", label: "Cookie Policy" },
  { to: "/refunds", label: "Refunds & Cancellation" },
] as const;

/**
 * How customers pay for the one-month plan. Fill in the real accounts (mobile
 * money number, bank details) — while this is empty the Pay page asks people
 * to email support for payment details instead.
 */
export const PAYMENT_METHODS: { label: string; detail: string }[] = [];
