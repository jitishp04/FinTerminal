import { describe, expect, it } from "vitest";
import { random } from "./dcf";
import { type Settings, tradesOf } from "./playground";
import { readSignal, RULE } from "./ruleSignals";
import { breakEven, closesOn, finishedOf, logBuy, logSale, type LoggedTrade, myRecord, readMine } from "./signalTrades";
import type { DailyClose } from "./types";

const TODAY = "2026-12-29";
const KO: LoggedTrade = { symbol: "KO", bought: "2026-12-04", price: 80, cost: 0.005 };

describe("the log", () => {
  it("takes a buy, with the price and the cost typed either way", () => {
    const stock = { symbol: "VOLV-B.ST", name: "AB Volvo" };
    expect(logBuy([KO], stock, { date: "2026-12-28", price: "299,80", cost: "0,50" }, TODAY)).toEqual({ ok: true, trades: [KO, { ...stock, bought: "2026-12-28", price: 299.8, cost: 0.005 }] });
  });

  it("refuses a second buy of one you own, a day to come, and what isn't a price", () => {
    const buy = (symbol: string, date: string, price: string, cost = "0") => logBuy([KO], { symbol }, { date, price, cost }, TODAY);
    expect(buy("KO", TODAY, "80")).toEqual({ ok: false, error: "You've logged KO already. Log its sale first." });
    expect(buy("PEP", "2026-12-30", "80")).toEqual({ ok: false, error: "That day hasn't come yet." });
    expect(buy("PEP", "", "80")).toEqual({ ok: false, error: "Choose the day." });
    expect(buy("PEP", TODAY, "eighty")).toEqual({ ok: false, error: "Type the price as a number above 0." });
    for (const cost of ["", "50", "half"]) expect(buy("PEP", TODAY, "80", cost)).toEqual({ ok: false, error: "Type the cost as a percentage from 0 to 10, such as 0.5." });
    expect(buy("PEP", TODAY, "80").ok).toBe(true);
  });

  it("takes the sale of one you own, from the day you bought it, and then it can be bought again", () => {
    const sale = { ...KO, sold: TODAY, soldFor: 88 };
    expect(logSale([KO], "KO", { date: TODAY, price: "88" }, TODAY)).toEqual({ ok: true, trades: [sale] });
    expect(logSale([KO], "KO", { date: "2026-12-03", price: "88" }, TODAY)).toEqual({ ok: false, error: "That's before you bought it." });
    expect(logSale([sale], "KO", { date: TODAY, price: "88" }, TODAY).ok).toBe(false);
    expect(logBuy([sale], { symbol: "KO" }, { date: TODAY, price: "88", cost: "0.5" }, TODAY).ok).toBe(true);
  });

  it("keeps what you paid as shares are now, after a split", () => {
    expect(logSale([KO], "KO", { date: TODAY, price: "44" }, TODAY, 40)).toMatchObject({ trades: [{ price: 40, soldFor: 44 }] });
  });
});

const DAY = 24 * 60 * 60 * 1000;
const daysOf = (closes: number[]): DailyClose[] => closes.map((close, i) => ({ date: new Date(Date.UTC(2020, 0, 1) + i * DAY).toISOString().slice(0, 10), close, adjClose: close }));

it("breakEven is the price at which a finished trade made nothing, costs counted", () => {
  const even = breakEven(80, 0.005);
  expect(even).toBeCloseTo(80.806, 3);
  expect(finishedOf([{ ...KO, sold: TODAY, soldFor: even }])[0].gain).toBeCloseTo(0, 12);
  expect(breakEven(80, 0)).toBe(80);
});

describe("readMine", () => {
  const next = random(11);
  let close = 100;
  const days = daysOf(Array.from({ length: 1500 }, () => (close *= 1.0004 + 0.05 * (next() - 0.5))));
  const closes = Float64Array.from(days, (day) => day.close);

  it.each<Settings>([
    { days: 20, swings: 2, above: 0, year: 0, limit: 0 },
    { days: 50, swings: 1.5, above: 1, year: 0, limit: 0 },
    { days: 20, swings: 2, above: 0, year: 0, limit: 10 },
  ])("holds and sells a trade like the rule's own just as the rule does, on every day: %o", (rule) => {
    const trades = tradesOf(closes, RULE.wants(closes, rule), 0.001).filter(({ sold }) => sold !== undefined);
    expect(trades.length).toBeGreaterThan(5);
    for (const { bought, sold } of trades) {
      const trade = { symbol: "KO", bought: days[bought].date, price: closes[bought], cost: 0.001 };
      for (let last = bought; last <= sold!; last++) {
        const known = days.slice(0, last + 1);
        const mine = readMine({ days: known }, trade, { rule });
        // The rule reads the close of the day before it sells. Its own is over the day after that.
        if (last === sold) expect(mine.sells).toBe(days[sold - 1].date);
        else {
          const own = readSignal("KO", known, { rule, cost: 0.001 }, days[last].date)!;
          expect(mine.sells).toBe(own.stands === "sells" ? days[last].date : undefined);
          expect(mine.gain).toBeCloseTo(own.trade!.gain, 12);
          if (own.stands === "owns") expect([mine.sellsAt, mine.sellsIn]).toEqual([own.sellsAt === undefined ? undefined : expect.closeTo(own.sellsAt, 9), own.sellsIn]);
        }
      }
    }
  });

  const rule: Settings = { days: 5, swings: 1, above: 0, year: 0, limit: 0 };
  const FALL = [100, 100, 100, 100, 100, 90, 89, 88];

  it("stands by a sell until you log it, whatever the price does after", () => {
    const back = daysOf([...FALL, 100, 80, 70]);
    expect(readMine({ days: back }, { ...KO, bought: back[6].date, price: 89 }, { rule }).sells).toBe(back[8].date);
  });

  it("knows a buy from before its close is in, with no gain yet", () => {
    const days = daysOf(FALL);
    const mine = readMine({ days }, { ...KO, bought: "2020-01-09", price: 87 }, { rule });
    expect(mine).toEqual({ bought: "2020-01-09", price: 87, sellsAt: expect.closeTo((100 + 90 + 89 + 88) / 4, 9) });
    expect(readMine({ days }, { ...KO, bought: "2020-01-09", price: 87 }, { rule: { ...rule, limit: 5 } }).sellsIn).toBe(6);
  });

  it("puts what you paid in today's shares, where they've split since", () => {
    const split = { days: daysOf(FALL), splits: [{ date: "2020-01-08", ratio: 2 }, { date: "2020-01-03", ratio: 5 }] };
    expect(readMine(split, { ...KO, bought: "2020-01-07", price: 178, cost: 0 }, { rule })).toMatchObject({ price: 89, gain: expect.closeTo(88 / 89 - 1, 12) });
  });
});

describe("the trades you finished", () => {
  const done = (symbol: string, bought: string, sold: string, soldFor: number): LoggedTrade => ({ symbol, bought, price: 100, cost: 0.005, sold, soldFor });

  it("have their gain after both costs, beside the index over the same days, the latest sale first", () => {
    const index = { "2026-12-01": 6000, "2026-12-08": 6060, "2026-12-10": 5940 };
    const [last, first] = finishedOf([done("KO", "2026-12-01", "2026-12-08", 110), KO, done("PEP", "2026-12-08", "2026-12-10", 100)], index);
    expect(last).toEqual({ trade: expect.objectContaining({ symbol: "PEP" }), gain: expect.closeTo(0.995 ** 2 - 1, 12), index: expect.closeTo(5940 / 6060 - 1, 12) });
    expect(first).toEqual({ trade: expect.objectContaining({ symbol: "KO" }), gain: expect.closeTo(1.1 * 0.995 ** 2 - 1, 12), index: expect.closeTo(0.01, 12) });
    expect(myRecord([last, first])).toEqual({ trades: 2, won: 0.5, gain: expect.closeTo((last.gain + first.gain) / 2, 12), over: expect.closeTo((last.gain + first.gain - last.index! - first.index!) / 2, 12) });
  });

  it("are compared once the index is in for all of them, and not before", () => {
    const trades = [done("KO", "2026-12-01", "2026-12-08", 110)];
    expect(finishedOf(trades)).toEqual([{ trade: trades[0], gain: expect.closeTo(1.1 * 0.995 ** 2 - 1, 12) }]);
    expect(myRecord(finishedOf(trades))).toBeUndefined();
    expect(myRecord([])).toBeUndefined();
  });

  it("take the index's last close where a day has none, as on a weekend or before it's in", () => {
    const days = [{ date: "2026-12-24", close: 7000, adjClose: 7000 }, { date: "2026-12-28", close: 7070, adjClose: 7070 }];
    expect(closesOn(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-01"], days)).toEqual({ "2026-12-27": 7000, "2026-12-28": 7070, "2026-12-29": 7070 });
  });
});
