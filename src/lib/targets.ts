// Your targets and limits, and how far the portfolio has drifted from them. Pure, so PORT runs it on live prices.
import { CASH, type Exposure, type Slice, UNKNOWN } from "./exposure";
import type { Edited, Holding, Portfolio, Rules, ValuedPortfolio } from "./portfolio";

/** How far from its target a holding may be when nothing else is chosen: two percentage points. */
export const MARGIN = 0.02;
/** Adding up percentages leaves dust in the last decimals. */
const DUST = 1e-9;

export const NO_RULES: Rules = { margin: MARGIN, sectors: {}, currencies: {} };

/** The holdings' targets added up. */
export const targeted = (holdings: Holding[]) => holdings.reduce((sum, { target = 0 }) => sum + target, 0);

/** Why the targets can't be saved, if they can't: they can't add up to more than there is. */
export function tooMuch(holdings: Holding[]): string | undefined {
  const sum = targeted(holdings);
  return sum > 1 + DUST ? `Your targets add up to ${percentText(sum)}%. They can be at most 100%.` : undefined;
}

export interface TargetRow {
  symbol: string;
  /** Undefined without a price or a rate, and then nothing can be said about it. */
  weight?: number;
  target?: number;
  /** `target` less `weight`: what it's short of, or below zero, what it's over by. */
  gap?: number;
  /** The gap in the base currency, at today's total. */
  amount?: number;
  /** Set when it's off by more than the margin. */
  mark?: "above" | "below";
}

export interface LimitRow {
  name: string;
  weight: number;
  limit?: number;
  /** How far it's over, and that in the base currency. Undefined within the limit, or without one. */
  over?: number;
  amount?: number;
}

export interface Drift {
  /** Heaviest first. */
  holdings: TargetRow[];
  sectors: LimitRow[];
  currencies: LimitRow[];
}

/** How far each holding is from its target, and each sector and currency past its limit. */
export function driftOf(valued: ValuedPortfolio, { sectors, currencies }: Pick<Exposure, "sectors" | "currencies">, rules: Rules = NO_RULES): Drift {
  const { total } = valued;
  /** The slices that can have a limit, and any with one that nothing is held in. */
  const limited = (slices: Slice[], limits: Record<string, number>): LimitRow[] => {
    const held = slices.filter(({ name }) => name !== CASH && name !== UNKNOWN);
    const others = Object.keys(limits).filter((name) => !held.some((each) => each.name === name));
    return [...held.map(({ name, weight }) => ({ name, weight })), ...others.map((name) => ({ name, weight: 0 }))].map(({ name, weight }) => {
      const limit = limits[name];
      const over = limit !== undefined && weight > limit + DUST ? weight - limit : undefined;
      return { name, weight, ...(limit !== undefined && { limit }), ...(over !== undefined && { over, amount: over * total }) };
    });
  };
  return {
    holdings: valued.holdings
      .map(({ symbol, weight, target }): TargetRow => {
        if (weight === undefined || target === undefined) return { symbol, weight, target };
        const gap = target - weight;
        return { symbol, weight, target, gap, amount: gap * total, ...(Math.abs(gap) > rules.margin + DUST && { mark: gap > 0 ? "below" : "above" }) };
      })
      .sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1)),
    sectors: limited(sectors, rules.sectors),
    currencies: limited(currencies, rules.currencies),
  };
}

/** Targets and limits as typed, in percent, by symbol, sector and currency. An empty one is none. */
export interface TypedRules {
  margin: string;
  holdings: Record<string, string>;
  sectors: Record<string, string>;
  currencies: Record<string, string>;
}

/** 0.125 as "12.5", for a box to type in. */
export const percentText = (fraction: number) => String(Number((100 * fraction).toFixed(4)));

const typedFrom = (limits: Record<string, number>) => Object.fromEntries(Object.entries(limits).map(([name, limit]) => [name, percentText(limit)]));

/** What the boxes hold for the saved targets and limits. */
export function typedRules({ holdings, rules = NO_RULES }: Portfolio): TypedRules {
  return {
    margin: percentText(rules.margin),
    holdings: Object.fromEntries(holdings.flatMap(({ symbol, target }) => (target === undefined ? [] : [[symbol, percentText(target)]]))),
    sectors: typedFrom(rules.sectors),
    currencies: typedFrom(rules.currencies),
  };
}

/** "10", "10%", "12,5" → a fraction. Undefined when it's empty, and NaN when it isn't a percentage. */
export function readPercent(text: string): number | undefined {
  const plain = text.replace(/[\s%]/g, "").replace(",", ".");
  if (!plain) return undefined;
  const percent = /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
  return percent <= 100 ? Number((percent / 100).toFixed(6)) : NaN;
}

/** The portfolio with the targets and limits typed, or what's wrong with them. */
export function putRules(portfolio: Portfolio, typed: TypedRules): Edited {
  const fail = (what: string): Edited => ({ ok: false, error: `Type ${what} as a percentage from 0 to 100, or leave it empty.` });
  const limits: Record<string, number>[] = [];
  for (const [kind, boxes] of [["sector", typed.sectors], ["currency", typed.currencies]] as const) {
    const read = Object.entries(boxes).map(([name, text]) => [name, readPercent(text)] as const);
    const wrong = read.find(([, limit]) => Number.isNaN(limit));
    if (wrong) return fail(`the limit for ${kind === "sector" ? wrong[0] : `the currency ${wrong[0]}`}`);
    limits.push(Object.fromEntries(read.flatMap(([name, limit]) => (limit === undefined ? [] : [[name, limit]]))));
  }
  const margin = readPercent(typed.margin) ?? MARGIN;
  if (Number.isNaN(margin)) return fail("the margin");

  const holdings: Holding[] = [];
  for (const each of portfolio.holdings) {
    const holding = { ...each, target: readPercent(typed.holdings[each.symbol] ?? "") };
    if (Number.isNaN(holding.target)) return fail(`the target for ${each.symbol}`);
    if (holding.target === undefined) delete holding.target;
    holdings.push(holding);
  }
  const error = tooMuch(holdings);
  if (error) return { ok: false, error };
  return { ok: true, portfolio: { ...portfolio, holdings, rules: { margin, sectors: limits[0], currencies: limits[1] } } };
}
