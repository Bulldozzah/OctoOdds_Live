/**
 * Mobile-money checkout for the one-month plan through the Zoyk payment
 * gateway (C2B: the customer approves a push prompt on their phone). This
 * module is client-safe: pure helpers plus the server-function wrappers. The
 * merchant secret and the service-role writes live in payments-server.ts.
 */
import { createServerFn } from "@tanstack/react-start";

/** Zoyk operation status codes (see the API's "Status Codes" table). */
export const PAY_STATUS = {
  undefined: -1,
  initiated: 0,
  inProgress: 1,
  success: 2,
  failed: 3,
  cancelled: 4,
} as const;

export const isFinalStatus = (s: number): boolean => s === 2 || s === 3 || s === 4 || s === -1;

export type Network = "airtel" | "mtn" | "zamtel";

export const NETWORKS: { id: Network; label: string }[] = [
  { id: "airtel", label: "Airtel Money" },
  { id: "mtn", label: "MTN MoMo" },
  { id: "zamtel", label: "Zamtel Kwacha" },
];

/**
 * A Zambian mobile number in the gateway's 260XXXXXXXXX form, or null.
 * Accepts 0971234567, 971234567, +260 97 123 4567 and 260971234567.
 */
export function zambianMsisdn(input: string): string | null {
  const d = input.replace(/\D/g, "");
  const local = d.startsWith("260") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
  return /^[79]\d{8}$/.test(local) ? `260${local}` : null;
}

/** The network a Zambian number belongs to, from its prefix (097/077 Airtel, 096/076 MTN, 095/075 Zamtel). */
export function networkOf(msisdn: string): Network | null {
  const op = msisdn.slice(4, 5);
  return op === "7" ? "airtel" : op === "6" ? "mtn" : op === "5" ? "zamtel" : null;
}

type Payload = { [key: string]: string | number | boolean | null | undefined | Payload };

/**
 * The string the gateway signs: every parameter in the order it is sent,
 * as key+value, nested objects prefixed "parent.", `signature` left out.
 * Port of the PHP calculateSignature() in the API docs; the HMAC-SHA512 of
 * this string with the merchant secret, lower-case hex, is the signature.
 */
export function signatureString(data: Payload, prefix = "", depth = 0): string {
  if (depth >= 16) throw new Error("Recursion level exceeded");
  let out = "";
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && typeof value === "object") {
      out += signatureString(value, `${prefix}${key}.`, depth + 1);
    } else if (key !== "signature") {
      out += `${prefix}${key}${value == null ? "" : value === true ? "1" : value === false ? "" : value}`;
    }
  }
  return out;
}

// ---------------------------------------------------------------- server fns

export interface PaymentConfig {
  enabled: boolean;
  /** What the customer is charged, e.g. "130.00" ZMW. */
  amount: string;
  currency: string;
  /** Simulator mode: no real money moves and the prompt never arrives. */
  sandbox: boolean;
}

export interface PaymentState {
  orderId: string;
  status: number;
  message: string;
  /** True once the month has been added to the account. */
  granted: boolean;
}

const configFn = createServerFn({ method: "GET" }).handler(async () => {
  const { paymentConfig } = await import("./payments-server");
  return paymentConfig();
});

const startFn = createServerFn({ method: "POST" })
  .inputValidator((d: { accessToken: string; phone: string; network: Network }) => d)
  .handler(async ({ data }) => {
    const { startPayment } = await import("./payments-server");
    return startPayment(data.accessToken, data.phone, data.network);
  });

const checkFn = createServerFn({ method: "POST" })
  .inputValidator((d: { accessToken: string; orderId: string }) => d)
  .handler(async ({ data }) => {
    const { checkPayment } = await import("./payments-server");
    return checkPayment(data.accessToken, data.orderId);
  });

export const fetchPaymentConfig = (): Promise<PaymentConfig> => configFn();
export const startMobilePayment = (accessToken: string, phone: string, network: Network) =>
  startFn({ data: { accessToken, phone, network } }) as Promise<PaymentState>;
export const checkMobilePayment = (accessToken: string, orderId: string) =>
  checkFn({ data: { accessToken, orderId } }) as Promise<PaymentState>;
