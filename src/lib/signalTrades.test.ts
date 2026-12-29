import { describe, expect, it } from "vitest";
import { random } from "./dcf";
import { type Settings, tradesOf } from "./playground";
import { readSignal, RULE } from "./ruleSignals";
import { logBuy, logSale, type LoggedTrade, readMine } from "./signalTrades";
import type { DailyClose } from "./types";

const TODAY = "2026-12-29";
const KO: LoggedTrade = { symbol: "KO", bought: "2026-12-04", price: 80, cost: 0.005 };

describe("the log", () => {
  it("takes a buy, with the price typed either way", () => {
    const stock = { symbol: "VOLV-B.ST", name: "AB Volvo" };
    expect(logBuy([KO], stock, { date: "2026-12-28", price: "299,80" }, 0.005, TODAY)).toEqual({ ok: true, trades: [KO, { ...stock, bought: "2026-12-28", price: 299.8, cost: 0.005 }] });
  });

  it("refuses a second buy of one you own, a day to come, and what isn't a price", () => {
    const buy = (symbol: string, date: string, price: string) => logBuy([KO], { symbol }, { date, price }, 0, TODAY);
    expect(buy("KO", TODAY, "80")).toEqual({ ok: false, error: "You've logged KO already. Log its sale first." });
    expect(buy("PEP", "2026-12-30", "80")).toEqual({ ok: false, error: "That day hasn't come yet." });
    expect(buy("PEP", "", "80")).toEqual({ ok: false, error: "Choose the day." });
    expect(buy("PEP", TODAY, "eighty")).toEqual({ ok: false, error: "Type the price as a number above 0." });
  });

  it("takes the sale of one you own, from the day you bought it, and then it can be bought again", () => {
    const sale = { ...KO, sold: TODAY, soldFor: 88 };
    expect(logSale([KO], "KO", { date: TODAY, price: "88" }, TODAY)).toEqual({ ok: true, trades: [sale] });
    expect(logSale([KO], "KO", { date: "2026-12-03", price: "88" }, TODAY)).toEqual({ ok: false, error: "That's before you bought it." });
    expect(logSale([sale], "KO", { date: TODAY, price: "88" }, TODAY).ok).toBe(false);
    expect(logBuy([sale], { symbol: "KO" }, { date: TODAY, price: "88" }, 0, TODAY).ok).toBe(true);
  });

  it("keeps what you paid as shares are now, after a split", () => {
    expect(logSale([KO], "KO", { date: TODAY, price: "44" }, TODAY, 40)).toMatchObject({ trades: [{ price: 40, soldFor: 44 }] });
  });
});

const DAY = 24 * 60 * 60 * 1000;
const daysOf = (closes: number[]): DailyClose[] => closes.map((close, i) => ({ date: new Date(Date.UTC(2020, 0, 1) + i * DAY).toISOString().slice(0, 10), close, adjClose: close }));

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
