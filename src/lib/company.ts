/**
 * Company facts used across the site, legal pages, receipts and emails. Edit here, not in pages.
 * Contact addresses use the custom domain once NEXT_PUBLIC_CONTACT_DOMAIN is set (e.g. "providia.ng");
 * until then the site points people to in-app support instead of printing an address nobody reads.
 */
const domain = (process.env.NEXT_PUBLIC_CONTACT_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export const COMPANY = {
  name: "Providia",
  /** Registered legal name and address, shown once CAC registration is done. */
  legalName: process.env.NEXT_PUBLIC_COMPANY_LEGAL_NAME || "Providia",
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS || "",
  country: "Nigeria",
  domain,
  email: (box: "support" | "privacy" | "security" | "legal" | "billing" | "editorial") => (domain ? `${box}@${domain}` : ""),
  /** Where people reach us when no email domain is configured yet. */
  supportPath: "/app/support",
};

/** Contact line for policies: an email once the domain is live, otherwise in-app support. */
export function contactLine(box: Parameters<typeof COMPANY.email>[0]) {
  const e = COMPANY.email(box);
  return e ? `email ${e}` : "use Help & support in the app (Me › Help & support)";
}

/** Service providers (sub-processors). Keep in sync with the Privacy Policy. */
export const PROVIDERS = {
  hosting: { who: "Vercel Inc.", where: "United States and EU edge locations" },
  database: { who: "Supabase Inc.", where: "European Union (Ireland)" },
  email: { who: "Brevo (Sendinblue SAS)", where: "France (EU)" },
  ai: { who: "Groq, Inc. (hosted open models)", where: "United States" },
  payments: { who: "Paystack", where: "Nigeria" },
};

/** Legacy NGN base for Plus. Live prices and currencies come from the server price book (price_book table, src/domain/pricing/pricing.ts). */
export const PLUS = {
  priceNgn: 5500,
  label: "₦5,500",
  period: "month",
  /** How many months a student can pay for at once. Plus is a one-off payment, not a subscription. */
  monthOptions: [1, 3, 12] as const,
  /** Free Plus trial, once per account and once per network in any 12 months (supabase/migrations/0017). */
  trialDays: 7,
  /** A first payment is refunded in full if asked for within this many days (Refund & Cancellation Policy). */
  refundDays: 7,
  referralRewardMonths: 3,
};

export const formatNgn = (n: number) => `₦${n.toLocaleString("en-NG")}`;
