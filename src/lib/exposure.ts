// What a portfolio is exposed to: its weights spread over sectors, currencies and countries, and how concentrated it
// is. Pure, so PORT runs it on live prices.
import { unitOf, type ValuedPortfolio } from "./portfolio";
import type { Makeup } from "./types";

export const UNKNOWN = "Not known";
export const CASH = "Cash";
/** Yahoo gives no countries for a fund. */
export const FUNDS = "Funds, country not known";

export interface Slice {
  name: string;
  /** Its share of the portfolio: 0.25 is a quarter. */
  weight: number;
  /** What it's made of, largest first. */
  from: { symbol: string; weight: number }[];
}

export interface Exposure {
  /** Each adds up to 1, largest first, with what isn't known last. */
  sectors: Slice[];
  currencies: Slice[];
  countries: Slice[];
  concentration?: {
    largest: { symbol: string; weight: number };
    /** The five largest holdings' weight together. */
    five: number;
    /** How many holdings of equal size would be as concentrated, cash left out. */
    equal: number;
  };
}

/** What a holding is, by sector, with what Yahoo doesn't say as "Not known". Adds up to 1. */
export function sectorsOf(makeup: Makeup | undefined): Record<string, number> {
  const known = makeup?.parts ?? {};
  const rest = 1 - Object.values(known).reduce((sum, part) => sum + part, 0);
  // Yahoo rounds the parts, so a sliver left over is rounding.
  return rest > 0.005 ? { ...known, [UNKNOWN]: rest } : known;
}

function slices(parts: { symbol: string; name: string; weight: number }[]): Slice[] {
  const found = new Map<string, Slice>();
  for (const { symbol, name, weight } of parts) {
    if (weight <= 0) continue;
    const slice = found.get(name) ?? { name, weight: 0, from: [] };
    slice.weight += weight;
    slice.from.push({ symbol, weight });
    found.set(name, slice);
  }
  for (const slice of found.values()) slice.from.sort((a, b) => b.weight - a.weight);
  return [...found.values()].sort((a, b) => Number(a.name === UNKNOWN) - Number(b.name === UNKNOWN) || b.weight - a.weight);
}

/** Spreads what has a value over sectors, currencies and countries. A symbol without a `makeup` counts as not known. */
export function exposure(valued: ValuedPortfolio, makeups: ReadonlyMap<string, Makeup>): Exposure {
  const holdings = valued.holdings.flatMap(({ symbol, weight, quote, own }) => (weight === undefined ? [] : [{ symbol, weight, currency: unitOf((quote?.currency ?? own?.currency)!).currency }]));
  const cash = valued.cash.flatMap(({ currency, weight }) => (weight === undefined ? [] : [{ symbol: `${currency} cash`, weight, currency }]));

  const byWeight = holdings.toSorted((a, b) => b.weight - a.weight);
  const invested = holdings.reduce((sum, { weight }) => sum + weight, 0);
  return {
    sectors: slices([
      ...holdings.flatMap(({ symbol, weight }) => {
        const parts = sectorsOf(makeups.get(symbol));
        const whole = Object.values(parts).reduce((sum, part) => sum + part, 0);
        return Object.entries(parts).map(([name, part]) => ({ symbol, name, weight: (weight * part) / whole }));
      }),
      ...cash.map((each) => ({ ...each, name: CASH })),
    ]),
    currencies: slices([...holdings, ...cash].map((each) => ({ ...each, name: each.currency }))),
    countries: slices([
      ...holdings.map((each) => {
        const makeup = makeups.get(each.symbol);
        return { ...each, name: makeup?.fund ? FUNDS : (makeup?.country ?? UNKNOWN) };
      }),
      ...cash.map((each) => ({ ...each, name: CASH })),
    ]),
    ...(byWeight.length > 0 && {
      concentration: {
        largest: { symbol: byWeight[0].symbol, weight: byWeight[0].weight },
        five: byWeight.slice(0, 5).reduce((sum, { weight }) => sum + weight, 0),
        equal: 1 / holdings.reduce((sum, { weight }) => sum + (weight / invested) ** 2, 0),
      },
    }),
  };
}
