// What the Signals tab's rule made on the past of the stocks on its list, beside holding each for as many days. Pure.
import { type Settings, tradesOf, WARM_UP } from "./playground";
import { RULE } from "./ruleSignals";
import type { DailyClose } from "./types";

/** Before 2001, US prices moved in sixteenths of a dollar and a trade cost far more, which flatters a rule that trades often. */
export const SINCE = "2001-01-01";

export interface PastTrade {
  /** The month it bought in: "2020-03". */
  month: string;
  /** What it made after costs, as a fraction. */
  gain: number;
  /** How much more that is than the stock's average gain over as many days, at the same costs. */
  over: number;
}

/** Some trades together: how many, the share of them that made money, and the averages of the two. */
export interface Tally {
  trades: number;
  won: number;
  gain: number;
  over: number;
}

/** All the trades on the list. `within` is how far from the true figure `over` can be by luck, 19 times in 20. None with too few to say. */
export interface TradeRecord extends Tally {
  within?: number;
}

/** Fewer trades, or trades in fewer months, say nothing. From here on, on made-up stocks with nothing to find, the range was wrong 2% to 9% of the time. */
const ENOUGH = 20;
const MONTHS = 10;

/** Every trade the rule finished on one stock since 2001. `days` holds more than `WARM_UP`. */
export function pastTrades(days: DailyClose[], rule: Settings, cost: number): PastTrade[] {
  const closes = Float64Array.from(days, ({ adjClose }) => adjClose);
  const first = Math.max(WARM_UP, days.findIndex(({ date }) => date >= SINCE));
  const kept = (1 - cost) ** 2;

  /** What owning the stock for so many days made on average, from any day to the last that leaves so many. */
  const usual = new Map<number, number>();
  const usually = (held: number) => {
    let made = usual.get(held);
    if (made === undefined) {
      let sum = 0;
      for (let day = first; day + held < closes.length; day++) sum += closes[day + held] / closes[day];
      made = (sum / (closes.length - held - first)) * kept - 1;
      usual.set(held, made);
    }
    return made;
  };

  return tradesOf(closes, RULE.wants(closes, rule), cost).flatMap(({ bought, sold, gain }) =>
    sold === undefined || bought < first ? [] : [{ month: days[bought].date.slice(0, 7), gain, over: gain - usually(sold - bought) }],
  );
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function tallyOf(trades: PastTrade[]): Tally | undefined {
  if (trades.length === 0) return undefined;
  return { trades: trades.length, won: trades.filter(({ gain }) => gain > 0).length / trades.length, gain: mean(trades.map(({ gain }) => gain)), over: mean(trades.map(({ over }) => over)) };
}

/** The trades of all the stocks as one. Those of a month count as one in `within`, as many stocks fall on the same days. */
export function recordOf(trades: PastTrade[]): TradeRecord | undefined {
  const tally = tallyOf(trades);
  if (!tally) return undefined;
  const months = new Map<string, number>();
  for (const { month, over } of trades) months.set(month, (months.get(month) ?? 0) + over - tally.over);
  if (trades.length < ENOUGH || months.size < MONTHS) return tally;
  const spread = [...months.values()].reduce((sum, each) => sum + each ** 2, 0);
  return { ...tally, within: (2 * Math.sqrt((spread * months.size) / (months.size - 1))) / trades.length };
}

/** A share in percentage points, to one decimal and without its sign: "0.5". */
const points = (share: number) => Math.abs(100 * share).toFixed(1);

/** What the record is worth, in words: `who` made more or less than `what`. */
export function recordSays({ over, within }: TradeRecord, who = "It", what = "holding for as long"): string {
  const than = `${who} made ${points(over)} points ${over < 0 ? "less" : "more"} a trade than ${what}`;
  if (within === undefined) return `${than}. That's too few trades to tell it from luck.`;
  if (over > within) return `${than}, give or take ${points(within)}. That's more than luck usually gives, but the more rules you try, the easier it is to find a lucky one.`;
  if (over < -within) return `${than}, give or take ${points(within)}. That's worse than luck usually gives.`;
  return `${than}, but give or take ${points(within)}. That could be luck.`;
}
