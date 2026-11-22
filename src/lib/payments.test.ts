import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isFinalStatus, networkOf, signatureString, zambianMsisdn } from "./payments";

describe("Zambian mobile numbers", () => {
  it("normalises the usual ways people type them", () => {
    for (const n of ["0971234567", "971234567", "+260 97 123 4567", "260971234567"])
      expect(zambianMsisdn(n)).toBe("260971234567");
  });

  it("rejects numbers that aren't Zambian mobiles", () => {
    expect(zambianMsisdn("12345")).toBeNull();
    expect(zambianMsisdn("0211234567")).toBeNull();
    expect(zambianMsisdn("09712345678")).toBeNull();
  });

  it("detects the network from the prefix", () => {
    expect(networkOf("260971234567")).toBe("airtel");
    expect(networkOf("260771234567")).toBe("airtel");
    expect(networkOf("260961234567")).toBe("mtn");
    expect(networkOf("260951234567")).toBe("zamtel");
  });
});

describe("gateway signature", () => {
  it("joins key+value in send order, prefixes nested keys and skips signature", () => {
    const payload = {
      merchant_id: "m1",
      provider_id: 14,
      amount: "10.00",
      extra: { customer_name: "Ann" },
      signature: "ignored",
    };
    expect(signatureString(payload)).toBe(
      "merchant_idm1provider_id14amount10.00extra.customer_nameAnn",
    );
  });

  it("matches the documented HMAC-SHA512 recipe", () => {
    const data = {
      merchant_id: "fffed61be9780b97c5e4c65e4e07bb6b",
      provider_id: 14,
      client_id: "080000000",
      country: "ZM",
      order_id: "order_3444298767545",
      amount: 1000,
      currency: "ZMW",
      callback_url: "https://my.callback.url",
    };
    const sig = createHmac("sha512", "secret").update(signatureString(data)).digest("hex");
    expect(sig).toMatch(/^[0-9a-f]{128}$/);
    expect(signatureString(data)).toBe(
      "merchant_idfffed61be9780b97c5e4c65e4e07bb6bprovider_id14client_id080000000countryZMorder_idorder_3444298767545amount1000currencyZMWcallback_urlhttps://my.callback.url",
    );
  });

  it("knows which statuses are final", () => {
    expect(isFinalStatus(1)).toBe(false);
    expect([2, 3, 4].every(isFinalStatus)).toBe(true);
  });
});
