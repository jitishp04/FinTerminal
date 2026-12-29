import { describe, expect, it, vi } from "vitest";
import { nextUsMarketChange, usCloseAfter } from "./market";
import type { StockSignal } from "./ruleSignals";
import { actOf, byAct, freshSays, headline, isDue, whenSays } from "./signalActs";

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
    // Only New York's hours are known.
    expect(actOf(stock("VOLV-B.ST", "buys"), AFTER)).toBe("Buy");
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
    expect(whenSays(stock("VOLV-B.ST", "buys"), MONDAY)).toBe("at the next close");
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

describe("usCloseAfter", () => {
  it("is the next trading day's close, over a weekend, a holiday and an early one", () => {
    const at = (day: string) => usCloseAfter(day).toISOString().slice(0, 16);
    expect([at("2026-12-22"), at("2026-12-23"), at("2026-12-24"), at("2026-12-28")]).toEqual(["2026-12-23T21:00", "2026-12-24T18:00", "2026-12-28T21:00", "2026-12-29T21:00"]);
    expect(at("2026-07-16")).toBe("2026-07-17T20:00");
    expect(nextUsMarketChange(new Date("2026-12-28T15:00:00Z"))).toEqual(usCloseAfter("2026-12-24"));
  });
});
