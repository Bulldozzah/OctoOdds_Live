// Server-only half of the mobile-money checkout. Never imported by client code
// (payments.ts loads it dynamically inside server functions): it holds the
// Zoyk merchant secret and the Supabase service-role key, which is the only
// way to mark an account paid — users can't write their own paid status.
//
// Flow: startPayment() records a pending order and asks Zoyk to push a prompt
// to the customer's phone. The result arrives either through Zoyk's callback
// (/api/zoyk-callback) or through the page polling checkPayment(). Both paths
// re-read the status from Zoyk and call grantIfPaid(), which is idempotent.

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServerOnlyFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { addMonths } from "date-fns";
import { SALE_PLAN } from "./supabase";
import {
  PAY_STATUS,
  isFinalStatus,
  signatureString,
  zambianMsisdn,
  type Network,
  type PaymentConfig,
  type PaymentState,
} from "./payments";

const env = createServerOnlyFn((name: string) => process.env[name] ?? "");

/** Zambian provider ids that need no extra fields ("check with your manager"). */
const DEFAULT_PROVIDERS: Record<Network, number> = { airtel: 289, mtn: 875, zamtel: 876 };
const SIMULATOR = 14;

interface Settings {
  base: string;
  publicId: string;
  merchantId: string;
  secret: string;
  amount: string;
  currency: string;
  country: string;
  sandbox: boolean;
  siteUrl: string;
  providers: Record<Network, number>;
}

function settings(): Settings {
  const providers = { ...DEFAULT_PROVIDERS };
  // ZOYK_PROVIDERS="airtel:289,mtn:875,zamtel:876" overrides the defaults.
  for (const pair of env("ZOYK_PROVIDERS").split(",")) {
    const [k, v] = pair.split(":").map((s) => s.trim());
    if (k && v && k in providers && Number(v) > 0) providers[k as Network] = Number(v);
  }
  return {
    base: (env("ZOYK_BASE_URL") || "https://api.zoyktech.com").replace(/\/$/, ""),
    publicId: env("ZOYK_PUBLIC_ID"),
    merchantId: env("ZOYK_MERCHANT_ID"),
    secret: env("ZOYK_SECRET_KEY"),
    amount: env("ZOYK_AMOUNT"),
    currency: env("ZOYK_CURRENCY") || "ZMW",
    country: env("ZOYK_COUNTRY") || "ZM",
    sandbox: env("ZOYK_SANDBOX") === "1",
    siteUrl: env("PUBLIC_SITE_URL").replace(/\/$/, ""),
    providers,
  };
}

const configured = (s: Settings): boolean =>
  !!(s.publicId && s.merchantId && s.secret && /^\d+\.\d{2}$/.test(s.amount)) &&
  !!env("SUPABASE_SERVICE_ROLE_KEY");

export function paymentConfig(): PaymentConfig {
  const s = settings();
  return { enabled: configured(s), amount: s.amount, currency: s.currency, sandbox: s.sandbox };
}

const sign = (data: Record<string, unknown>, secret: string): string =>
  createHmac("sha512", secret)
    .update(signatureString(data as Parameters<typeof signatureString>[0]))
    .digest("hex")
    .toLowerCase();

interface ZoykResponse {
  order_id?: string;
  status?: number;
  result?: { code?: number | string; message?: string };
  provider_result?: { code?: number | string; message?: string };
  extra?: { customer_message?: string };
}

async function zoyk(path: "payment_c2b" | "status", body: Record<string, unknown>) {
  const s = settings();
  const payload = { ...body, signature: sign(body, s.secret) };
  const res = await fetch(`${s.base}/${s.publicId}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Payment gateway error (${res.status}). Please try again.`);
  return (await res.json()) as ZoykResponse;
}

const supabaseUrl = () => (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ?? "";

/** Service-role client: bypasses row-level security, so only used for payments and grants. */
const admin = (): SupabaseClient =>
  createClient(supabaseUrl(), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

async function userId(accessToken: string): Promise<string> {
  if (!accessToken) throw new Error("Sign in to pay.");
  const { data, error } = await admin().auth.getUser(accessToken);
  if (error || !data.user) throw new Error("Your session has expired — sign in again.");
  return data.user.id;
}

interface PaymentRow {
  order_id: string;
  user_id: string;
  amount: string;
  currency: string;
  status: number;
  granted_at: string | null;
}

/**
 * Adds one month to the account once the gateway reports success. Claiming
 * granted_at first (only where it is still null) makes a callback and a poll
 * that arrive together grant the month exactly once.
 */
async function grantIfPaid(orderId: string, status: number): Promise<boolean> {
  const db = admin();
  await db
    .from("payments")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("order_id", orderId);
  if (status !== PAY_STATUS.success) return false;

  const { data: claimed } = await db
    .from("payments")
    .update({ granted_at: new Date().toISOString() })
    .eq("order_id", orderId)
    .is("granted_at", null)
    .select("user_id")
    .maybeSingle();
  if (!claimed) return true; // already granted by the other path

  const uid = (claimed as { user_id: string }).user_id;
  const { data: profile } = await db
    .from("profiles")
    .select("is_paid,subscription_expires_at")
    .eq("id", uid)
    .single();
  const now = new Date();
  const current = profile?.subscription_expires_at
    ? new Date(profile.subscription_expires_at as string)
    : null;
  // Paying early extends the current month rather than wasting what's left.
  const from = profile?.is_paid && current && current > now ? current : now;
  const { error } = await db
    .from("profiles")
    .update({
      is_paid: true,
      subscription_plan: SALE_PLAN.id,
      subscription_started_at: now.toISOString(),
      subscription_expires_at: addMonths(from, SALE_PLAN.months).toISOString(),
    })
    .eq("id", uid);
  if (error) {
    // Release the claim so the next poll or callback retries the grant.
    await db.from("payments").update({ granted_at: null }).eq("order_id", orderId);
    throw new Error(
      "Payment received, but unlocking failed — we'll retry. Contact support if it persists.",
    );
  }
  return true;
}

const stateOf = (row: PaymentRow, r: ZoykResponse, granted: boolean): PaymentState => ({
  orderId: row.order_id,
  status: r.status ?? row.status,
  message: r.extra?.customer_message || r.provider_result?.message || r.result?.message || "",
  granted,
});

export async function startPayment(
  accessToken: string,
  phone: string,
  network: Network,
): Promise<PaymentState> {
  const s = settings();
  if (!configured(s)) throw new Error("Mobile-money payments aren't switched on yet.");
  const uid = await userId(accessToken);
  const msisdn = zambianMsisdn(phone);
  if (!msisdn) throw new Error("Enter a Zambian mobile number, e.g. 0971234567.");
  const providerId = s.sandbox ? SIMULATOR : s.providers[network];
  if (!providerId) throw new Error("Pick your mobile-money network.");

  const orderId = `octo-${randomUUID()}`;
  const db = admin();
  const { error } = await db.from("payments").insert({
    order_id: orderId,
    user_id: uid,
    provider_id: providerId,
    // Only the last digits: enough to recognise a payment, not a contact list.
    phone_last4: msisdn.slice(-4),
    amount: s.amount,
    currency: s.currency,
    status: PAY_STATUS.initiated,
  });
  if (error) throw new Error("Couldn't start the payment. Please try again.");

  const body: Record<string, unknown> = {
    merchant_id: s.merchantId,
    customer_id: msisdn,
    order_id: orderId,
    amount: s.amount,
    currency: s.currency,
    country: s.country,
    provider_id: providerId,
  };
  if (s.siteUrl) body["callback_url"] = `${s.siteUrl}/api/zoyk-callback`;

  const r = await zoyk("payment_c2b", body);
  const code = Number(r.result?.code ?? 0);
  const status = code === 0 ? (r.status ?? PAY_STATUS.inProgress) : PAY_STATUS.failed;
  await db.from("payments").update({ status }).eq("order_id", orderId);
  if (code !== 0) throw new Error(r.result?.message || "The payment was declined.");
  const row: PaymentRow = {
    order_id: orderId,
    user_id: uid,
    amount: s.amount,
    currency: s.currency,
    status,
    granted_at: null,
  };
  return stateOf(row, r, await grantIfPaid(orderId, status));
}

/** Re-reads the order from the gateway, so a missed callback can't strand a payment. */
async function refresh(row: PaymentRow): Promise<PaymentState> {
  if (row.granted_at) return stateOf(row, {}, true);
  if (isFinalStatus(row.status) && row.status !== PAY_STATUS.success)
    return stateOf(row, {}, false);
  const s = settings();
  const r = await zoyk("status", { merchant_id: s.merchantId, order_id: row.order_id });
  const status = r.status ?? row.status;
  return stateOf(row, r, await grantIfPaid(row.order_id, status));
}

const ROW = "order_id,user_id,amount,currency,status,granted_at";

export async function checkPayment(accessToken: string, orderId: string): Promise<PaymentState> {
  const uid = await userId(accessToken);
  const { data } = await admin()
    .from("payments")
    .select(ROW)
    .eq("order_id", orderId)
    .eq("user_id", uid)
    .maybeSingle();
  if (!data) throw new Error("Payment not found.");
  return refresh(data as PaymentRow);
}

/**
 * Zoyk's asynchronous result. The signature proves it came from the gateway;
 * the status is then re-read from the gateway anyway, and the amount must
 * match what this order was created for.
 */
export async function handleCallback(raw: string): Promise<number> {
  const s = settings();
  if (!configured(s)) return 503;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return 400;
  }
  const given = String(body["signature"] ?? "").toLowerCase();
  const expected = sign(body, s.secret);
  if (
    given.length !== expected.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  )
    return 401;

  const { data } = await admin()
    .from("payments")
    .select(ROW)
    .eq("order_id", String(body["order_id"] ?? ""))
    .maybeSingle();
  // Unknown order or mismatched amount: acknowledge so the gateway stops retrying.
  if (!data) return 200;
  const row = data as PaymentRow;
  if (Number(body["amount"]) !== Number(row.amount)) return 200;
  await refresh(row);
  return 200;
}
