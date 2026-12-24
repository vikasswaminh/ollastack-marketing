// Plan data for the marketing site, read at BUILD time from the app's public
// catalog (https://login.ollastack.com/api/billing/catalog) so the published
// prices and limits can't drift from what checkout actually sells. If the
// fetch fails, the build falls back to the snapshot below (billing catalog v2,
// 2026-12-24) and logs a warning — it never fails the build.
//
// Used by /pricing, the homepage pricing section and the JSON-LD offers.

const CATALOG_URL = "https://login.ollastack.com/api/billing/catalog";
export const APP = "https://login.ollastack.com";

export interface CatalogPlan {
  tier: "free" | "developer" | "pro" | "business";
  planKey: string;
  label: string;
  submissionsMonthly: number | null;
  forms: number | null;
  recipientsPerForm: number | null;
  inboxes: number | null;
  inboundMonthly: number | null;
  outboundMonthly: number | null;
  outboundDaily: number | null;
  mailboxRetentionDays: number | null;
  aiCreditsMonthly: number | null;
  members: number | null;
  domains: number | null;
  formRules: number | null;
  mailRules: number | null;
  priceMonthlyCents: number | null;
  priceAnnualCents: number | null;
}

const SNAPSHOT: CatalogPlan[] = [
  { tier: "free", planKey: "free", label: "Free", submissionsMonthly: 50, forms: 5, recipientsPerForm: 2, inboxes: 3, inboundMonthly: 1000, outboundMonthly: 500, outboundDaily: 25, mailboxRetentionDays: 3, aiCreditsMonthly: 25, members: 1, domains: 0, formRules: 2, mailRules: 1, priceMonthlyCents: 0, priceAnnualCents: 0 },
  { tier: "developer", planKey: "solo", label: "Developer", submissionsMonthly: 500, forms: 100, recipientsPerForm: 4, inboxes: 5, inboundMonthly: 10000, outboundMonthly: 5000, outboundDaily: 250, mailboxRetentionDays: 30, aiCreditsMonthly: 250, members: 2, domains: 1, formRules: 10, mailRules: 10, priceMonthlyCents: 900, priceAnnualCents: 9000 },
  { tier: "pro", planKey: "team", label: "Pro", submissionsMonthly: 5000, forms: null, recipientsPerForm: 10, inboxes: 20, inboundMonthly: 50000, outboundMonthly: 20000, outboundDaily: 1000, mailboxRetentionDays: 90, aiCreditsMonthly: 2500, members: 10, domains: 3, formRules: 50, mailRules: 50, priceMonthlyCents: 2900, priceAnnualCents: 29000 },
  { tier: "business", planKey: "business", label: "Business", submissionsMonthly: 20000, forms: null, recipientsPerForm: 25, inboxes: 50, inboundMonthly: 200000, outboundMonthly: 75000, outboundDaily: 5000, mailboxRetentionDays: 180, aiCreditsMonthly: 10000, members: 25, domains: 10, formRules: 200, mailRules: 200, priceMonthlyCents: 7900, priceAnnualCents: 79000 },
];

async function load(): Promise<CatalogPlan[]> {
  try {
    const res = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { data?: { plans?: CatalogPlan[] } };
    const plans = body.data?.plans;
    if (!Array.isArray(plans) || plans.length !== 4) throw new Error("unexpected catalog shape");
    return plans;
  } catch (err) {
    console.warn(`[pricing] catalog fetch failed (${err instanceof Error ? err.message : err}); using snapshot`);
    return SNAPSHOT;
  }
}

export const PLANS: CatalogPlan[] = await load();

export const fmt = (n: number | null, unlimited = "Unlimited") =>
  n === null ? unlimited : n.toLocaleString("en-US");
export const dollars = (cents: number | null) => `$${((cents ?? 0) / 100).toLocaleString("en-US")}`;

export const BLURB: Record<CatalogPlan["tier"], string> = {
  free: "For trying it out and side projects.",
  developer: "For developers shipping their first agent-backed form or inbox.",
  pro: "For teams running agent integrations at volume.",
  business: "For high-volume agents and larger teams.",
};

/** Where each tier's CTA goes. /upgrade forks logged-in → billing, anonymous → register. */
export const ctaHref = (p: CatalogPlan) =>
  p.tier === "free" ? `${APP}/register` : `${APP}/upgrade?plan=${p.planKey}`;
export const ctaLabel = (p: CatalogPlan) => (p.tier === "free" ? "Start free" : `Get ${p.label}`);

/** The per-tier limit lines shown on cards, in display order. */
export function limitLines(p: CatalogPlan): string[] {
  return [
    `<strong>${fmt(p.submissionsMonthly)}</strong> form submissions / month`,
    p.forms === null ? `<strong>Unlimited</strong> forms` : `Up to <strong>${fmt(p.forms)}</strong> forms`,
    `<strong>${fmt(p.inboxes)}</strong> agent + test inboxes`,
    `<strong>${fmt(p.outboundMonthly)}</strong> emails sent / month (up to ${fmt(p.outboundDaily)} / day)`,
    `<strong>${fmt(p.inboundMonthly)}</strong> emails received / month`,
    `<strong>${fmt(p.aiCreditsMonthly)}</strong> AI credits / month`,
    `${fmt(p.mailboxRetentionDays)}-day mailbox retention`,
    `${fmt(p.members)} team member${p.members === 1 ? "" : "s"}`,
    `${fmt(p.recipientsPerForm)} notification recipients per form`,
  ];
}
