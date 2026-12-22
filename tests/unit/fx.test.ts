/** Exchange-rate helpers. Synthetic numbers only; nothing here talks to the real rate service. */
import { describe, expect, it } from "vitest";
import { FOREIGN_CURRENCIES, conversionNote, fetchRates, isConverted, parseRatesResponse, rateStatus, ratesUrl } from "@/lib/fx";

const answer = (over: Record<string, unknown> = {}) => ({
  base: "MYR",
  date: "2026-12-19",
  rates: Object.fromEntries(FOREIGN_CURRENCIES.map((c, i) => [c, 0.25 + i])),
  ...over,
});

describe("ratesUrl", () => {
  it("asks for ringgit as the base and every other supported currency", () => {
    const url = new URL(ratesUrl());
    expect(url.origin + url.pathname).toBe("https://api.frankfurter.dev/v1/latest");
    expect(url.searchParams.get("base")).toBe("MYR");
    expect(url.searchParams.get("symbols")?.split(",")).toEqual([...FOREIGN_CURRENCIES]);
    expect(FOREIGN_CURRENCIES).not.toContain("MYR");
  });
});

describe("parseRatesResponse", () => {
  it("flips 'per RM1' into 'ringgit per unit'", () => {
    const r = parseRatesResponse({ base: "MYR", date: "2026-12-19", rates: { USD: 0.25, SGD: 0.3125, EUR: 0.2 } }, ["USD", "SGD", "EUR"]);
    expect(r).toEqual({ date: "2026-12-19", myrPerUnit: { USD: 4, SGD: 3.2, EUR: 5 } });
  });
  it("rejects anything that is not a complete, sensible answer", () => {
    expect(parseRatesResponse(null)).toBeNull();
    expect(parseRatesResponse("nope")).toBeNull();
    expect(parseRatesResponse(answer({ base: "USD" }))).toBeNull();
    expect(parseRatesResponse(answer({ date: "yesterday" }))).toBeNull();
    expect(parseRatesResponse(answer({ rates: null }))).toBeNull();
    expect(parseRatesResponse(answer({ rates: { USD: 0.25 } }))).toBeNull(); // far too few currencies
  });
  it("skips zero, negative and non-numeric rates instead of storing them", () => {
    const rates = Object.fromEntries(FOREIGN_CURRENCIES.map((c) => [c, 0.5]));
    const r = parseRatesResponse(answer({ rates: { ...rates, USD: 0, SGD: -1, EUR: "x" } }));
    expect(r?.myrPerUnit.USD).toBeUndefined();
    expect(r?.myrPerUnit.SGD).toBeUndefined();
    expect(r?.myrPerUnit.EUR).toBeUndefined();
    expect(r?.myrPerUnit.GBP).toBe(2);
  });
});

describe("fetchRates", () => {
  const ok = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
  it("returns parsed rates", async () => {
    const r = await fetchRates(ok(answer()));
    expect(r.date).toBe("2026-12-19");
    expect(Object.keys(r.myrPerUnit)).toHaveLength(FOREIGN_CURRENCIES.length);
  });
  it("throws a short message when the service is down or answers badly", async () => {
    await expect(fetchRates((async () => new Response("", { status: 503 })) as unknown as typeof fetch)).rejects.toThrow("503");
    await expect(fetchRates(ok({ nonsense: true }))).rejects.toThrow("not usable");
    await expect(fetchRates((async () => { throw new Error("network down"); }) as unknown as typeof fetch)).rejects.toThrow("network down");
  });
});

describe("conversionNote", () => {
  const row = { original_amount: "9.99", original_currency: "USD", fx_rate: "4.4", fx_rate_date: "2026-12-21", fx_source: "frankfurter" };
  it("says what was converted, at what rate, and from which day", () => {
    expect(conversionNote(row)).toBe("USD 9.99 at 4.4000 on 21 Dec");
  });
  it("labels a built-in rate as approximate and shows small rates with useful digits", () => {
    expect(conversionNote({ ...row, original_currency: "IDR", original_amount: "50000", fx_rate: "0.00027", fx_source: "fallback" })).toBe("IDR 50000.00 at 0.000270 on 21 Dec (approximate rate)");
  });
  it("is empty for ordinary ringgit rows", () => {
    expect(conversionNote({})).toBeNull();
    expect(conversionNote({ original_currency: null, original_amount: null, fx_rate: null })).toBeNull();
    expect(isConverted(row)).toBe(true);
    expect(isConverted({ original_currency: "USD" })).toBe(false);
  });
});

describe("rateStatus", () => {
  const at = (iso: string) => Date.parse(iso);
  it("is live when the newest rate is recent, including over a weekend", () => {
    expect(rateStatus({ rate_date: "2026-12-19", source: "frankfurter" }, at("2026-12-21T10:00:00Z"))).toMatchObject({ state: "live" });
  });
  it("warns when the daily update has stopped working", () => {
    const s = rateStatus({ rate_date: "2026-12-10", source: "frankfurter" }, at("2026-12-21T10:00:00Z"));
    expect(s.state).toBe("stale");
    expect(s.text).toContain("10 Dec");
  });
  it("says plainly when only the built-in approximate rates exist", () => {
    expect(rateStatus({ rate_date: "2026-12-22", source: "fallback" }, at("2026-12-22T10:00:00Z")).state).toBe("approximate");
    expect(rateStatus(null, Date.now()).state).toBe("approximate");
  });
});
