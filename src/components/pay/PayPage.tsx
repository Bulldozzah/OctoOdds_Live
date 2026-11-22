import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2, Mail, RefreshCw, Smartphone, XCircle } from "lucide-react";
import { toast } from "sonner";
import PricingSection, { planIcons, type PricingPlan } from "@/components/ui/pricing-section";
import { useAuth } from "@/lib/auth";
import { FREE_LIMITS } from "@/lib/access";
import { SALE_PLAN } from "@/lib/supabase";
import { PAYMENT_METHODS, SUPPORT_EMAIL } from "@/lib/legal";
import {
  NETWORKS,
  PAY_STATUS,
  checkMobilePayment,
  fetchPaymentConfig,
  isFinalStatus,
  networkOf,
  startMobilePayment,
  zambianMsisdn,
  type Network,
  type PaymentConfig,
  type PaymentState,
} from "@/lib/payments";

const POLL_MS = 5000;
/** The gateway says callbacks arrive within 2–3 minutes; give it a little longer. */
const POLL_LIMIT_MS = 4 * 60_000;

const FREE_PLAN: PricingPlan = {
  name: "Free",
  description: "Try the tools on real odds before you pay.",
  price: 0,
  period: "always",
  features: [
    { text: `${FREE_LIMITS.calcsPer24h} calculations every 24 hours`, icon: planIcons.calculator },
    {
      text: `${FREE_LIMITS.scansTotal} live scans, one football league each`,
      icon: planIcons.scanner,
    },
    { text: "Edge, My Bets and Stats visible but locked", icon: planIcons.edge },
  ],
  includes: [
    "Free includes:",
    `Up to ${FREE_LIMITS.maxEvents} events per calculation`,
    "Unlimited Demo scans",
    "The read-only sample tour",
  ],
};

/**
 * Buying the one plan on sale. With the Zoyk gateway configured the customer
 * pays by mobile money right here and access unlocks automatically; otherwise
 * the page falls back to paying manually and emailing proof.
 */
export function PayPage() {
  const { user, session, profile, tier, refreshProfile } = useAuth();
  const [config, setConfig] = useState<PaymentConfig | null>(null);

  useEffect(() => {
    fetchPaymentConfig()
      .then(setConfig)
      .catch(() => setConfig({ enabled: false, amount: "", currency: "", sandbox: false }));
  }, []);

  const charge =
    config?.enabled && config.amount
      ? `Charged as ${config.currency} ${config.amount} by mobile money`
      : undefined;
  const plan: PricingPlan = {
    name: "Full access",
    description: "Every OctoOdds tool, unlimited, for one calendar month.",
    price: SALE_PLAN.price,
    period: "1 month · paid once",
    note: charge,
    features: [
      { text: "Unlimited calculations, up to 4 events", icon: planIcons.calculator },
      { text: "Unlimited scans: every 3-way sport, by date", icon: planIcons.scanner },
      { text: "Edge, My Bets and Stats unlocked", icon: planIcons.edge },
    ],
    includes: [
      "Everything in Free, plus:",
      "Turbo, saved plans and PDF export",
      "Force rescan and multi-league scans",
      "No auto-renewal — never charged again",
    ],
  };

  const full = tier === "full";
  const action = full ? (
    <div className="flex h-12 items-center justify-center gap-2 rounded-xl bg-up/15 text-sm font-bold text-up">
      <CheckCircle2 className="h-5 w-5" /> You have full access
    </div>
  ) : (
    <a
      href="#checkout"
      className="btn-cta flex h-12 w-full items-center justify-center rounded-xl text-base"
    >
      Pay ${SALE_PLAN.price} · get 1 month
    </a>
  );

  return (
    <main className="mx-auto max-w-[1100px] space-y-3 px-2 py-3 sm:px-3">
      <PricingSection
        title="One plan,"
        highlight="one payment"
        subtitle="Full access for a month. No subscription, no auto-renewal, no card details stored."
        free={FREE_PLAN}
        plan={plan}
        action={action}
      />

      {!full && (
        <section
          id="checkout"
          className="scroll-mt-20 space-y-3 rounded-md bg-card p-4 shadow-card"
        >
          {!user ? (
            <p className="text-sm">
              <Link to="/login" className="font-semibold text-primary underline">
                Log in or register
              </Link>{" "}
              to buy full access.
            </p>
          ) : config === null ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading payment options…
            </p>
          ) : config.enabled ? (
            <MobileMoneyCheckout
              token={session?.access_token ?? ""}
              config={config}
              onPaid={() => void refreshProfile()}
            />
          ) : (
            <ManualPayment email={profile?.email || user.email || ""} onRefresh={refreshProfile} />
          )}
          <p className="text-[11px] text-muted-foreground">
            One month from the moment payment is confirmed; paying early adds a month to the current
            one. Non-refundable — you bear any network or provider charges. See the{" "}
            <Link to="/refunds" className="underline">
              refunds &amp; cancellation policy
            </Link>{" "}
            and{" "}
            <Link to="/terms" className="underline">
              terms
            </Link>
            . OctoOdds is an analytics tool — it never takes or places bets. 18+.
          </p>
        </section>
      )}
    </main>
  );
}

function MobileMoneyCheckout({
  token,
  config,
  onPaid,
}: {
  token: string;
  config: PaymentConfig;
  onPaid: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [network, setNetwork] = useState<Network>("airtel");
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<PaymentState | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const startedAt = useRef(0);

  const msisdn = zambianMsisdn(phone);
  // Pick the network from the number as it's typed; the user can still change it.
  useEffect(() => {
    const n = msisdn && networkOf(msisdn);
    if (n) setNetwork(n);
  }, [msisdn]);

  const pending = !!payment && !payment.granted && !isFinalStatus(payment.status);
  useEffect(() => {
    if (!pending || !payment) return;
    const id = setInterval(() => {
      if (Date.now() - startedAt.current > POLL_LIMIT_MS) {
        setTimedOut(true);
        clearInterval(id);
        return;
      }
      checkMobilePayment(token, payment.orderId)
        .then((p) => {
          setPayment(p);
          if (p.granted) {
            toast.success("Payment confirmed — full access is on");
            onPaid();
          }
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [pending, payment, token, onPaid]);

  const pay = async () => {
    if (!msisdn) {
      toast.error("Enter a Zambian mobile number, e.g. 0971234567");
      return;
    }
    setBusy(true);
    setTimedOut(false);
    try {
      startedAt.current = Date.now();
      const p = await startMobilePayment(token, msisdn, network);
      setPayment(p);
      if (p.granted) onPaid();
    } catch (e) {
      toast.error("Payment didn't start", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const checkNow = () =>
    payment &&
    checkMobilePayment(token, payment.orderId)
      .then((p) => {
        setPayment(p);
        if (p.granted) onPaid();
      })
      .catch((e: Error) => toast.error("Couldn't check the payment", { description: e.message }));

  if (payment?.granted || payment?.status === PAY_STATUS.success) {
    return (
      <p className="flex items-center gap-2 text-sm font-semibold text-up">
        <CheckCircle2 className="h-5 w-5" /> Payment confirmed. Full access is on for one month.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide">
        <Smartphone className="h-4 w-4 text-primary" /> Pay with mobile money
        {config.sandbox && (
          <span className="rounded bg-gold/25 px-1.5 py-0.5 text-[10px] text-secondary-foreground">
            Test mode
          </span>
        )}
      </h2>

      {pending ? (
        <div className="space-y-2 rounded-md bg-muted/60 p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <Loader2 className="h-4 w-4 animate-spin" />
            Approve the {config.currency} {config.amount} prompt on your phone
          </p>
          <p className="text-muted-foreground">
            {payment?.message && payment.message !== "OK"
              ? payment.message
              : "Enter your mobile-money PIN when the prompt appears. This page updates by itself."}
          </p>
          {timedOut && (
            <p className="text-muted-foreground">
              Still waiting on the network. If money left your account, it will unlock shortly — or
              email {SUPPORT_EMAIL} with the order{" "}
              <code className="rounded bg-card px-1">{payment?.orderId}</code>.
            </p>
          )}
          <button
            onClick={() => void checkNow()}
            className="flex h-8 items-center gap-1.5 rounded-md border border-input px-3 text-xs font-bold uppercase text-secondary-foreground hover:bg-muted"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Check now
          </button>
        </div>
      ) : (
        <>
          {payment && isFinalStatus(payment.status) && (
            <p className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <XCircle className="h-4 w-4 shrink-0" />
              The payment{" "}
              {payment.status === PAY_STATUS.cancelled ? "was cancelled" : "didn't go through"}
              {payment.message && payment.message !== "OK" ? ` — ${payment.message}` : ""}. If money
              left your account anyway, email support with the order; otherwise try again.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="space-y-1">
              <span className="block text-[11px] font-bold uppercase text-secondary-foreground">
                Mobile number
              </span>
              <input
                inputMode="tel"
                autoComplete="tel"
                placeholder="0971234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-10 w-full rounded-md border-2 border-lime-500 bg-card px-3 text-sm font-semibold tabular-nums outline-none focus:ring-2 focus:ring-lime-400"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold uppercase text-secondary-foreground">
                Network
              </span>
              <select
                value={network}
                onChange={(e) => setNetwork(e.target.value as Network)}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-ring"
              >
                {NETWORKS.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => void pay()}
              disabled={busy || !msisdn}
              className="btn-cta h-10 px-5 text-sm disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Pay {config.currency} {config.amount}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Zambian Airtel, MTN and Zamtel numbers. You'll get a prompt on this phone to approve the
            payment with your PIN — OctoOdds never sees your PIN.
          </p>
        </>
      )}
    </div>
  );
}

function ManualPayment({ email, onRefresh }: { email: string; onRefresh: () => Promise<void> }) {
  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `OctoOdds ${SALE_PLAN.name} access`,
  )}&body=${encodeURIComponent(
    `Hello,\n\nI'd like ${SALE_PLAN.name} of full access ($${SALE_PLAN.price}).\nAccount email: ${email}\n\nPayment reference / proof attached:\n`,
  )}`;
  return (
    <div className="space-y-3">
      <h2 className="font-display text-sm font-bold uppercase tracking-wide">How to pay</h2>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>
          Pay <b>${SALE_PLAN.price}</b> (or the local-currency equivalent)
          {PAYMENT_METHODS.length ? " using one of these:" : "."}
          {PAYMENT_METHODS.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {PAYMENT_METHODS.map((m) => (
                <li key={m.label} className="rounded bg-muted px-3 py-1.5">
                  <b>{m.label}:</b> <span className="tabular-nums">{m.detail}</span>
                </li>
              ))}
            </ul>
          ) : (
            <> Email us first and we'll reply with the payment details.</>
          )}
        </li>
        <li>
          Email the payment reference or a screenshot to{" "}
          <a href={mailto} className="font-semibold text-primary underline">
            {SUPPORT_EMAIL}
          </a>
          {email ? `, mentioning ${email}` : ""}.
        </li>
        <li>Access opens as soon as we confirm the payment, for one calendar month.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <a href={mailto} className="btn-cta h-9 px-4 text-xs">
          <Mail className="h-4 w-4" /> Email {SUPPORT_EMAIL}
        </a>
        <button
          onClick={() => void onRefresh()}
          className="flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-xs font-bold uppercase text-secondary-foreground hover:bg-muted"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh status
        </button>
      </div>
    </div>
  );
}
