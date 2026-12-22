// Splits new money over the holdings by your own rules: how far each is below its target, times what DCA would buy
// this month, never past a target or a limit. Pure, so PORT runs it on live prices as you type.
import { ZONES, type ZoneId } from "./dca";
import { exposure, sectorsOf } from "./exposure";
import { type Rules, unitOf, type ValuedPortfolio } from "./portfolio";
import { NO_RULES } from "./targets";
import type { Makeup } from "./types";

/** This month's DCA zone. Without enough history to grade, DCA buys the usual amount: 1X. */
export interface Grade {
  zone: ZoneId;
  graded: boolean;
}

export interface Line extends Grade {
  symbol: string;
  target: number;
  /** What it's short of its target, with the new money counted in the total. 0 at or over it. */
  short: number;
  /** What it gets, in whole units of the base currency. */
  amount: number;
  /** That in shares, at the price now. */
  shares: number;
  /** Its share of the portfolio with this in it. */
  after: number;
  /** What kept it from more: its own target, or the sector or currency whose limit it met. Undefined when only the money ran out. */
  stop?: { by: "target" } | { by: "limit"; name: string };
}

export interface Split {
  /** Every holding with a target, the most money first. */
  lines: Line[];
  /** What the rules put nowhere. The amounts and this add up to the money. */
  left: number;
}

const DUST = 1e-9;

/** A limit on a sector or currency, as money: how much more of it there may be, and how much of each holding is in it. */
interface Cap {
  name: string;
  room: number;
  part: (symbol: string) => number;
}

/**
 * Splits `money`, in the base currency. Each holding fills at a rate of its shortfall times its zone's multiple, and stops
 * at its target or when a limit it's part of is met. The rest goes on filling the others.
 */
export function splitMoney(money: number, valued: ValuedPortfolio, makeups: ReadonlyMap<string, Makeup>, rules: Rules = NO_RULES, grades: ReadonlyMap<string, Grade>): Split {
  const total = valued.total + money;
  const currency = new Map(valued.holdings.map(({ symbol, quote, own }) => [symbol, unitOf(quote?.currency ?? own?.currency ?? "").currency]));
  const held = exposure(valued, makeups);

  const filling = valued.holdings.flatMap(({ symbol, target, value, shares }) => {
    if (target === undefined || value === undefined) return [];
    const { zone, graded } = grades.get(symbol) ?? { zone: "1X" as const, graded: false };
    const short = Math.max(0, target * total - value);
    return [{ symbol, target, value, held: shares, zone, graded, short, rate: short * ZONES[zone].multiple, gets: 0, stop: undefined as Line["stop"] }];
  });

  const caps: Cap[] = [];
  const add = (limits: Record<string, number>, slices: { name: string; weight: number }[], part: (symbol: string, name: string) => number) => {
    for (const [name, limit] of Object.entries(limits)) {
      const now = (slices.find((each) => each.name === name)?.weight ?? 0) * valued.total;
      const over = now > limit * total + DUST;
      // Already over: what is less of it than the limit brings its share down, so only the rest is stopped.
      caps.push({ name, room: over ? 0 : limit * total - now, part: (symbol) => (over && part(symbol, name) <= limit ? 0 : part(symbol, name)) });
    }
  };
  add(rules.sectors, held.sectors, (symbol, name) => sectorsOf(makeups.get(symbol))[name] ?? 0);
  add(rules.currencies, held.currencies, (symbol, name) => (currency.get(symbol) === name ? 1 : 0));

  let left = money;
  let open = filling.filter(({ rate }) => rate > 0);
  // Each round fills every open holding until the first thing stops one, so there are at most as many rounds as holdings.
  while (open.length > 0 && left > DUST) {
    const speed = open.reduce((sum, { rate }) => sum + rate, 0);
    const pressure = caps.map(({ part }) => open.reduce((sum, { symbol, rate }) => sum + rate * part(symbol), 0));
    const step = Math.min(left / speed, ...open.map(({ short, gets, rate }) => (short - gets) / rate), ...caps.flatMap(({ room }, i) => (pressure[i] > 0 ? [room / pressure[i]] : [])));
    for (const each of open) each.gets += each.rate * step;
    caps.forEach((cap, i) => (cap.room -= pressure[i] * step));
    left -= speed * step;
    for (const each of open) {
      const full = caps.find(({ room, part }) => room <= DUST * total && part(each.symbol) > 0);
      if (each.short - each.gets <= DUST * total) each.stop = { by: "target" };
      else if (full) each.stop = { by: "limit", name: full.name };
    }
    open = open.filter(({ stop }) => !stop);
  }

  const lines = filling.map(({ symbol, target, value, held: count, zone, graded, short, gets, stop }): Line => {
    // Rounded down, so nothing passes its target. What's rounded off is left as cash.
    const amount = Math.floor(gets + DUST * total);
    return { symbol, target, zone, graded, short, amount, shares: (amount * count) / value, after: (value + amount) / total, ...(stop && { stop }) };
  });
  return { lines: lines.sort((a, b) => b.amount - a.amount || b.short - a.short), left: money - lines.reduce((sum, { amount }) => sum + amount, 0) };
}
