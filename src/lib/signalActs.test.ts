import { describe, expect, it, vi } from "vitest";
import type { StockSignal } from "./ruleSignals";
import { actOf, byAct, freshSays, headline, isDue, sellPrices, whenSays } from "./signalActs";

vi.hoisted(() => {
  process.env.TZ = "Europe/Stockholm";
});

/** Thursday's close, before Christmas. The one after is Monday's, at 22:00 in Stockholm. */
const stock = (symbol: string, stands: StockSignal["stands"], more: Partial<StockSignal> = {}): StockSignal => ({ symbol, date: "2026-12-24", close: 100, swings: -1, stands, ...more });
const mine = (more: Partial<NonNullable<StockSignal["mine"]>> = {}) => ({ mine: { bought: "2026-12-04", price: 95, gain: 0.05, sellsAt: 104.5, ...more } });
const SOLD = mine({ sells: "2026-12-24", sellsAt: undefined });
const MONDAY = new Date("2026-12-28T10:00:00Z");
const SATURDAY = new Date("2026-12-26T10:00:00Z");
const AFTER = new Date("2026-12-28T21:00:00Z");

describe("actOf", () => {
  it("is Buy where the rule buys, until the close it's for has passed", () => {
    expect([SATURDAY, MONDAY, new Date("2026-12-28T20:59:00Z"), AFTER].map((now) => actOf(stock("KO", "buys"), now))).toEqual(["Buy", "Buy", "Buy", "Wait"]);
    // London's hours aren't known, so there it stays.
    expect(actOf(stock("VOD.L", "buys"), AFTER)).toBe("Buy");
  });

  it("is Sell and Hold for what you've logged only, and stays Sell", () => {
    expect(actOf(stock("KO", "sells", SOLD), MONDAY)).toBe("Sell");
    expect(actOf(stock("KO", "waits", SOLD), AFTER)).toBe("Sell");
    expect(actOf(stock("KO", "buys", mine()), MONDAY)).toBe("Hold");
    expect(actOf(stock("KO", "sells"), MONDAY)).toBe("Wait");
    expect(actOf(stock("KO", "owns"), MONDAY)).toBe("Wait");
  });
});

describe("whenSays", () => {
  const trade = { bought: "2026-12-15", gain: 0.09 };

  it("gives the close to act at, in this PC's time", () => {
    expect(whenSays(stock("KO", "buys"), MONDAY)).toBe("at the close today, 22:00");
    expect(whenSays(stock("KO", "buys"), SATURDAY)).toBe("at the close on Monday, 22:00");
    // The day's own has passed, so a sell is for the next.
    expect(whenSays(stock("KO", "owns", SOLD), AFTER)).toBe("at the close on Tuesday, 22:00");
    expect(whenSays(stock("VOD.L", "buys"), MONDAY)).toBe("at the next close");
    expect(whenSays(stock("KO", "buys"), AFTER)).toBe("the buy was for the close on 28 Dec");
  });

  it("gives the price that ends a hold, or a wait, or why there's none", () => {
    expect(whenSays(stock("KO", "waits", { buysUnder: 90, ...mine() }), MONDAY)).toBe("sells over 104.50");
    expect(whenSays(stock("KO", "waits", mine({ sellsIn: 4 })), MONDAY)).toBe("sells over 104.50, or in 4 days");
    expect(whenSays(stock("KO", "waits", { buysUnder: 90 }), MONDAY)).toBe("buys under 90.00");
    expect(whenSays(stock("KO", "under"), MONDAY)).toBe("under its 200-day average");
    expect(whenSays(stock("KO", "old", { date: "2026-03-03", ...mine() }), MONDAY)).toBe("no close since 3 Mar 2026");
  });

  it("says what the rule has that you don't, with the year where it's another", () => {
    expect(whenSays(stock("KO", "owns", { trade, sellsAt: 104 }), MONDAY)).toBe("the rule bought 15 Dec");
    expect(whenSays(stock("KO", "sells", { trade: { ...trade, bought: "2025-12-15" } }), MONDAY)).toBe("the rule sells what it bought 15 Dec 2025");
  });
});

describe("the page's heading", () => {
  it("names what to buy and sell, or counts them", () => {
    const buy = stock("KO", "buys", { name: "The Coca-Cola Company" });
    expect(headline([buy, stock("MCD", "waits", SOLD), stock("JNJ", "waits")], MONDAY)).toBe("2 signals: buy Coca-Cola, sell MCD.");
    expect(headline([buy, stock("PEP", "buys")], MONDAY)).toBe("2 signals: buy Coca-Cola and PEP.");
    expect(headline([..."ABCD"].map((symbol, i) => stock(symbol, "buys", i ? {} : SOLD)), MONDAY)).toBe("4 signals: buy 3, sell 1.");
    expect(headline([buy], AFTER)).toBe("No signals. No stock is within a 5% fall of a buy.");
  });

  it("without any, counts those near a buy, but not what you own", () => {
    const near = (symbol: string, buysUnder: number, more = {}) => stock(symbol, "waits", { buysUnder, ...more });
    expect(headline([near("A", 98), near("B", 95), near("C", 94), stock("D", "near")], MONDAY)).toBe("No signals. 2 are within a 5% fall of a buy.");
    expect(headline([near("A", 101), near("B", 50)], MONDAY)).toBe("No signals. 1 is within a 5% fall of a buy.");
    expect(headline([near("A", 98, mine()), stock("KO", "owns")], MONDAY)).toBe("No signals. No stock is within a 5% fall of a buy.");
  });

  it("dates the closes, and says when a newer one is still to come in", () => {
    expect(freshSays([stock("KO", "waits")], MONDAY)).toBe("At the close on 24 Dec 2026");
    expect(freshSays([stock("KO", "waits"), stock("OLD", "old", { date: "2020-01-01" })], AFTER)).toBe("At the close on 24 Dec 2026. The one on 28 Dec 2026 comes in overnight");
    expect(freshSays([], MONDAY)).toBe("");
  });

  it("has what to act on first, then what you own, then the nearest to a buy", () => {
    const stocks = [stock("A", "under"), stock("B", "waits", { swings: 0.5 }), stock("C", "waits", { swings: -1.5 }), stock("D", "under", mine()), stock("E", "waits", SOLD), stock("F", "buys")];
    expect(byAct(stocks, MONDAY).map(({ symbol }) => symbol).join("")).toBe("FEDCBA");
    const falls = [stock("A", "fades"), stock("B", "waits", { buysUnder: 80 }), stock("C", "owns"), stock("D", "waits", { buysUnder: 97 }), stock("E", "near"), stock("F", "buys")];
    expect(byAct(falls, MONDAY).map(({ symbol }) => symbol).join("")).toBe("FDBCEA");
    expect(stocks.filter((each) => isDue(each, MONDAY)).map(({ symbol }) => symbol)).toEqual(["E", "F"]);
  });
});

describe("sellPrices", () => {
  const prices = (signal: StockSignal, now = MONDAY, cost = 0.005) => sellPrices(signal, cost, now);
  const even = (paid: number) => expect.closeTo(paid / 0.995 ** 2, 9);

  it("is there before you buy: by the price it's bought under, or the last close for a buy that's due", () => {
    expect(prices(stock("KO", "waits", { average: 108, buysUnder: 95 }))).toEqual({ sells: 108, even: even(95) });
    expect(prices(stock("KO", "buys", { average: 108 }))).toEqual({ sells: 108, even: even(100) });
    expect(prices(stock("KO", "waits", { average: 108, buysUnder: 95 }), MONDAY, 0).even).toBe(95);
  });

  it("goes by what you paid once you own it, and has no price to wait for once it says Sell", () => {
    expect(prices(stock("KO", "owns", { average: 104.5, ...mine() }))).toEqual({ sells: 104.5, even: even(95) });
    expect(prices(stock("KO", "sells", { average: 104.5, ...SOLD }))).toEqual({ sells: undefined, even: even(95) });
  });

  it("is empty where there's nothing to buy: no close can, or its close has passed", () => {
    for (const stands of ["near", "fades", "under", "weak", "owns", "old"] as const) expect(prices(stock("KO", stands, { average: 108 }))).toEqual({});
    expect(prices(stock("KO", "buys", { average: 108 }), AFTER)).toEqual({});
  });
});

describe("in Stockholm", () => {
  // It's closed on the 24th, so the 23rd's signal is for Monday the 28th, at 17:30 there.
  const buys = stock("VOLV-B.ST", "buys", { date: "2026-12-23" });

  it("goes by Stockholm's own close", () => {
    expect(whenSays(buys, MONDAY)).toBe("at the close today, 17:30");
    expect(["2026-12-28T16:29:00Z", "2026-12-28T16:30:00Z"].map((at) => actOf(buys, new Date(at)))).toEqual(["Buy", "Wait"]);
    expect(whenSays(buys, new Date("2026-12-28T17:00:00Z"))).toBe("the buy was for the close on 28 Dec");
    // Before Epiphany it closes early.
    expect(whenSays(stock("VOLV-B.ST", "buys", { date: "2027-01-04" }), new Date("2027-01-05T08:00:00Z"))).toBe("at the close today, 13:00");
  });

  it("says when its close comes in, though New York is still open", () => {
    expect(freshSays([buys, stock("KO", "waits", { date: "2026-12-23" })], new Date("2026-12-28T17:00:00Z"))).toContain("The one on 28 Dec 2026 comes in overnight");
  });
});
