import { describe, expect, it } from "vitest";
import { YEAR } from "./algorithms";
import { random } from "./dcf";
import { COST, type Settings, WARM_UP } from "./playground";
import { canBuy, closesSay, floorSays, headline, inOrder, nextSays, readSignal, RULE, RULE_START, standsSays, type StockSignal } from "./ruleSignals";
import type { DailyClose } from "./types";

const DAY = 24 * 60 * 60 * 1000;
/** The day `n` days from the first. */
const dayOf = (n: number) => new Date(Date.UTC(2020, 0, 1) + n * DAY).toISOString().slice(0, 10);
const daysOf = (closes: number[]): DailyClose[] => closes.map((close, i) => ({ date: dayOf(i), close, adjClose: close }));
const read = (closes: number[], rule: Settings, cost = COST) => readSignal("KO", daysOf(closes), { rule, cost }, dayOf(closes.length))!;

/** A long rise in small steps up and down, to where it's well above its 200-day average, and then these. */
const after = (...closes: number[]) => [...Array.from({ length: 300 }, (_, i) => 70 + i / 10 + (i % 2)), ...closes];
const WITHOUT: Settings = { days: 20, swings: 2, above: 0, year: 0, limit: 0 };
const ABOVE: Settings = { ...RULE_START, year: 0 };

describe("readSignal", () => {
  it("is new on the day a close meets the rule, and then owns the stock until the price is back", () => {
    const rise = after();
    const waits = read(rise, WITHOUT);
    expect(waits.stands).toBe("waits");
    const fall = waits.buysUnder! - 0.5;
    expect(read([...rise, fall], WITHOUT)).toMatchObject({ stands: "buys", close: fall, date: dayOf(300) });

    const owns = read([...rise, fall, 90], WITHOUT);
    expect(owns).toMatchObject({ stands: "owns", trade: { bought: dayOf(301), gain: expect.closeTo(-COST, 12) } });
    const back = owns.sellsAt! + 0.5;
    expect(read([...rise, fall, 90, back], WITHOUT)).toMatchObject({ stands: "sells", trade: { bought: dayOf(301), gain: expect.closeTo((back / 90) * (1 - COST) - 1, 12) } });
    expect(read([...rise, fall, 90, back, 100], WITHOUT).stands).toBe("waits");
  });

  it("counts down to the day it sells whatever the price, and then leaves that fall alone", () => {
    const rule = { ...WITHOUT, limit: 5 };
    const rise = after();
    const falls = [90, 88, 86, 84, 82, 80, 78];
    const at = (days: number) => read([...rise, ...falls.slice(0, days)], rule);
    expect(at(1).stands).toBe("buys");
    expect([2, 3, 4, 5].map((days) => at(days).sellsIn)).toEqual([5, 4, 3, 2]);
    expect(at(6).stands).toBe("sells");
    expect(at(7)).toMatchObject({ stands: "spent" });
    expect(at(7).buysUnder).toBeUndefined();
  });

  it("says when its 200-day average keeps it from buying", () => {
    const flat = Array.from({ length: 300 }, (_, i) => 100 + (i % 2));
    // On its long average, any sharp fall is under it.
    expect(read([...flat, 102], ABOVE).stands).toBe("near");
    expect(read([...flat, 90], ABOVE).stands).toBe("under");
    expect(read([...flat, 90], { ...ABOVE, above: 0 }).stands).toBe("buys");
  });

  it("says when it's up too little in a year to buy, or would be after a fall", () => {
    // Up 31% in a year or so, in steps so small that a sharp fall takes only a few percent off.
    const rise = Array.from({ length: 300 }, (_, i) => 100 * 1.31 ** (i / YEAR) + (i % 2) / 4);
    expect(read(rise, { ...ABOVE, year: 20 }).stands).toBe("waits");
    expect(read(rise, { ...ABOVE, year: 30 })).toMatchObject({ stands: "fades" });
    expect(read(rise, { ...ABOVE, year: 30 }).buysUnder).toBeUndefined();
    expect(read(rise, { ...ABOVE, year: 35 }).stands).toBe("weak");
    // Under its long average comes first, as it takes longer to get back over.
    expect(read([...rise, 90], { ...ABOVE, year: 35 }).stands).toBe("under");
  });

  it("gives its levels as prices, where Yahoo's adjusted closes are something else", () => {
    const closes = after();
    const halved = daysOf(closes).map((day) => ({ ...day, adjClose: day.close / 2 }));
    const { buysUnder, buysOver } = readSignal("KO", halved, { rule: ABOVE, cost: COST }, dayOf(300))!;
    expect(buysUnder).toBeCloseTo(read(closes, ABOVE).buysUnder!, 9);
    expect(buysOver).toBeCloseTo(read(closes, ABOVE).buysOver!, 9);
  });

  it("gives up on a stock with no close for more than ten days, and on one with under a year of them", () => {
    const days = daysOf(after(60));
    const on = (today: number) => readSignal("KO", days, { rule: WITHOUT, cost: COST }, dayOf(today));
    expect(on(310)!.stands).toBe("buys");
    expect(on(311)!.stands).toBe("old");
    expect(readSignal("KO", days.slice(0, WARM_UP + 1), { rule: WITHOUT, cost: COST }, dayOf(253))).toBeUndefined();
    expect(readSignal("KO", days.slice(0, WARM_UP + 2), { rule: WITHOUT, cost: COST }, dayOf(253))).toBeDefined();
  });

  it("has no distance where the price stands still", () => {
    expect(read(Array<number>(300).fill(10), RULE_START)).toEqual({ symbol: "KO", date: dayOf(299), close: 10, stands: "under" });
  });
});

describe("the prices where it next acts", () => {
  const next = random(11);
  const closes = [100];
  for (let i = 1; i < 2400; i++) closes.push(closes[i - 1] * (1.0006 + 0.03 * (next() - 0.5)));
  const days = daysOf(closes);
  const RULES: Settings[] = [
    WITHOUT,
    ABOVE,
    { days: 5, swings: 1.5, above: 1, year: 0, limit: 0 },
    { days: 50, swings: 1, above: 1, year: 0, limit: 5 },
    { days: 100, swings: 1.5, above: 0, year: 0, limit: 10 },
    { days: 20, swings: 1.5, above: 1, year: 10, limit: 0 },
    { days: 20, swings: 1, above: 0, year: 15, limit: 0 },
  ];

  it.each(RULES)("are where the next close turns it, on %j", (rule) => {
    const seen = new Set<string>();
    for (let length = 300; length < closes.length; length += 5) {
      const known = Float64Array.from(closes.slice(0, length + 1));
      const { stands, buysUnder, buysOver = 0, sellsAt, sellsIn } = readSignal("KO", days.slice(0, length), { rule, cost: COST }, days[length].date)!;
      seen.add(stands);
      const wants = (close: number) => {
        known[length] = close;
        return RULE.wants(known, rule)[length] === 1;
      };
      if (stands === "owns") {
        if (sellsAt !== undefined) {
          expect(wants(sellsAt * 1.00001)).toBe(false);
          expect(wants(sellsAt * 0.99999)).toBe(true);
        } else {
          expect(sellsIn).toBe(2);
          expect(wants(1)).toBe(false);
        }
      } else if (buysUnder !== undefined) {
        expect(wants(buysUnder * 1.00001)).toBe(false);
        expect(wants(Math.max(buysUnder * 0.99999, (buysUnder + buysOver) / 2))).toBe(true);
        if (buysOver > 0) expect(wants(buysOver * 0.99999)).toBe(false);
      } else if (stands !== "buys" && stands !== "sells") {
        // No close makes it buy, from nothing up to twice the price.
        expect([0.01, 0.5, 0.7, 0.8, 0.85, 0.9, 0.93, 0.96, 0.98, 1, 1.05, 2].filter((part) => wants(known[length - 1] * part))).toEqual([]);
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(["owns", "waits", ...(rule.above ? ["under"] : []), ...(rule.year ? ["weak", "fades"] : []), ...(rule.limit ? ["spent"] : [])]));
  });

  it("aren't there for a rule that no close can meet", () => {
    const rule = { ...WITHOUT, days: 5 };
    expect(canBuy(rule)).toBe(false);
    expect(canBuy({ ...rule, swings: 1.9 })).toBe(true);
    expect(read(after(), rule)).toMatchObject({ stands: "waits" });
    expect(nextSays(read(after(), rule))).toBeUndefined();
  });
});

describe("in words", () => {
  const stock = (symbol: string, stands: StockSignal["stands"], more: Partial<StockSignal> = {}): StockSignal => ({ symbol, date: "2026-12-24", close: 100, swings: -1, stands, ...more });

  it("heads the page with the new signals by name, or with how many the rule owns", () => {
    expect(headline([stock("PFE", "buys", { name: "Pfizer Inc." }), stock("KO", "waits")])).toBe("1 new signal: the rule buys Pfizer.");
    expect(headline([stock("PFE", "buys"), stock("KO", "sells"), stock("JNJ", "buys")])).toBe("3 new signals: the rule buys PFE and JNJ and sells KO.");
    expect(headline([..."ABCD"].map((symbol, i) => stock(symbol, i ? "buys" : "sells")))).toBe("4 new signals: the rule buys 3 and sells 1.");
    expect(headline([stock("PFE", "owns"), stock("KO", "waits")])).toBe("No new signals. The rule owns 1 of 2.");
    expect(headline([stock("KO", "near")])).toBe("No new signals. The rule owns none of 1.");
  });

  it("says what the rule has done, and the price where it next acts", () => {
    const says = (each: StockSignal) => [standsSays(each), nextSays(each)];
    const trade = { bought: "2026-12-16", gain: 0.046 };
    expect(says(stock("PFE", "owns", { trade, sellsAt: 28.461 }))).toEqual(["Bought 16 Dec 2026", "sells over 28.46"]);
    expect(says(stock("PFE", "owns", { trade, sellsAt: 28.461, sellsIn: 4 }))).toEqual(["Bought 16 Dec 2026", "sells over 28.46, or in 4 days"]);
    expect(says(stock("PFE", "owns", { trade, sellsIn: 2 }))[1]).toBe("sells in 2 days");
    expect(says(stock("KO", "waits", { buysUnder: 90.78, buysOver: 80 }))).toEqual(["Waiting", "buys under 90.78"]);
    expect(says(stock("NKE", "under", { buysUnder: 107, buysOver: 105 }))).toEqual(["Under its 200-day average", "buys from 105.00 to 107.00"]);
    expect(says(stock("NKE", "weak", { buysUnder: 107, buysOver: 105 }))).toEqual(["Up too little in a year", "buys from 105.00 to 107.00"]);
    expect(says(stock("NKE", "fades"))).toEqual(["Would be up too little in a year", undefined]);
    expect(says(stock("NKE", "under"))).toEqual(["Under its 200-day average", undefined]);
    expect(says(stock("NKE", "old", { date: "2026-03-03" }))).toEqual(["No close since 3 Mar 2026", undefined]);
  });

  it("says what the price has to stay over, unless that's said already", () => {
    const waits = stock("KO", "waits", { buysUnder: 90.78, buysOver: 80 });
    expect(floorSays(waits, RULE_START)).toBe("As long as it's over 80.00, which keeps it above its 200-day average and up 30% in a year");
    expect(floorSays(waits, ABOVE)).toBe("As long as it's over 80.00, which keeps it above its 200-day average");
    expect(floorSays({ ...waits, buysOver: 105 }, RULE_START)).toBeUndefined();
    expect(floorSays(stock("KO", "near"), RULE_START)).toBeUndefined();
  });

  it("dates the closes, whose markets have their own holidays", () => {
    expect(closesSay([stock("KO", "waits"), stock("OLD", "old", { date: "2020-01-01" })])).toBe("At the close on 24 Dec 2026");
    expect(closesSay([stock("KO", "waits"), stock("VOLV-B.ST", "waits", { date: "2026-12-23" })])).toBe("At each one's last close, from 23 Dec 2026 to 24 Dec 2026");
    expect(closesSay([])).toBe("");
  });

  it("puts what's new first, then what it owns, then the nearest to a buy", () => {
    const stocks = [stock("A", "under"), stock("B", "waits", { swings: 0.5 }), stock("C", "waits", { swings: -1.5 }), stock("D", "owns"), stock("E", "sells"), stock("F", "buys")];
    expect(inOrder(stocks).map(({ symbol }) => symbol).join("")).toBe("FEDCBA");
  });
});
