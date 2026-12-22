// The portfolio's maths and edits: what each holding is worth in the base currency, its share of the whole, and
// what it moved today. Pure, so PORT runs it in the browser on live prices and tests need no network.
import { localDate } from "./changes";
import { isSymbol } from "./commands";
import { MAX_QUOTE_SYMBOLS, type Quote } from "./types";

export interface Holding {
  symbol: string;
  shares: number;
  /** The average price paid for a share, in the currency the share is quoted in. */
  cost?: number;
}

export interface Cash {
  /** "SEK", "USD", … */
  currency: string;
  amount: number;
}

export interface Portfolio {
  /** The currency everything is added up in. */
  base: string;
  /** Each symbol once. */
  holdings: Holding[];
  /** Each currency once. */
  cash: Cash[];
}

export const EMPTY_PORTFOLIO: Portfolio = { base: "SEK", holdings: [], cash: [] };

/** The base currencies PORT offers. */
export const BASES = ["SEK", "USD", "EUR", "GBP", "NOK", "DKK", "CHF", "CAD"];

export const isCurrency = (code: string) => /^[A-Z]{3}$/.test(code);

/** Quoted in hundredths of the currency: London in pence, Johannesburg in cents and Tel Aviv in agorot. */
const HUNDREDTHS: Record<string, string> = { GBp: "GBP", ZAc: "ZAR", ILA: "ILS" };

const unitOf = (currency: string) => (currency in HUNDREDTHS ? { currency: HUNDREDTHS[currency], size: 0.01 } : { currency, size: 1 });

const pair = (currency: string, base: string) => `${currency}${base}=X`;

/** The exchange rates needed to value the portfolio, as Yahoo's symbols, e.g. "USDSEK=X". */
export function rateSymbols({ base, holdings, cash }: Portfolio, quotes: ReadonlyMap<string, Quote>): string[] {
  const held = holdings.flatMap(({ symbol }) => quotes.get(symbol)?.currency ?? []).map((currency) => unitOf(currency).currency);
  const currencies = new Set([...held, ...cash.map(({ currency }) => currency)]);
  currencies.delete(base);
  return [...currencies].sort().map((currency) => pair(currency, base));
}

/** What a holding or some cash is worth. Without a price or a rate, `missing` says which, and the rest is left out. */
export interface Worth {
  /** In the base currency. */
  value?: number;
  /** What the value moved today, from the price and the exchange rate. */
  today?: number;
  /** Its share of everything that has a value: 0.25 is a quarter. */
  weight?: number;
  missing?: string;
}

export interface ValuedPortfolio {
  /** In the portfolio's order. */
  holdings: (Holding & Worth & { quote?: Quote })[];
  cash: (Cash & Worth)[];
  /** What has a value, added up. */
  total: number;
  today: number;
  /** `today` in percent of yesterday's total; undefined when that was nothing. */
  todayPercent?: number;
}

/** A price as it stands, and before today: the same, when it last moved on an earlier day, as New York's does until it opens. */
function prices({ price, previousClose, time }: Quote, now: Date) {
  const movedToday = time !== undefined && localDate(new Date(time * 1000)) === localDate(now);
  return { price, before: movedToday ? (previousClose ?? price) : price };
}

/** Values everything in the base currency. `now` tells today's moves from the last session's. */
export function valuePortfolio(portfolio: Portfolio, quotes: ReadonlyMap<string, Quote>, rates: ReadonlyMap<string, Quote>, now: Date): ValuedPortfolio {
  const { base } = portfolio;

  /** `amount` of `currency` now, and `before` of it before today, in the base currency. */
  function worth(currency: string, amount: number, before: number): Worth {
    if (currency === base) return { value: amount, today: amount - before };
    const quote = rates.get(pair(currency, base));
    if (!quote) return { missing: `no ${currency}/${base} rate` };
    const rate = prices(quote, now);
    const value = amount * rate.price;
    return { value, today: value - before * rate.before };
  }

  const holdings = portfolio.holdings.map((holding) => {
    const quote = quotes.get(holding.symbol);
    if (!quote) return { ...holding, missing: "no price" };
    if (!quote.currency) return { ...holding, quote, missing: "no currency for its price" };
    const { currency, size } = unitOf(quote.currency);
    const { price, before } = prices(quote, now);
    return { ...holding, quote, ...worth(currency, holding.shares * price * size, holding.shares * before * size) };
  });
  const cash = portfolio.cash.map((each) => ({ ...each, ...worth(each.currency, each.amount, each.amount) }));

  const all: Worth[] = [...holdings, ...cash];
  const total = all.reduce((sum, { value = 0 }) => sum + value, 0);
  const today = all.reduce((sum, { today: moved = 0 }) => sum + moved, 0);
  const weigh = <T extends Worth>(each: T): T => (each.value === undefined || total === 0 ? each : { ...each, weight: each.value / total });
  return {
    holdings: holdings.map(weigh),
    cash: cash.map(weigh),
    total,
    today,
    ...(total - today > 0 && { todayPercent: (100 * today) / (total - today) }),
  };
}

export type Edited = { ok: true; portfolio: Portfolio } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/**
 * A number as typed, with spaces between thousands and a decimal point or comma: "1 250,5", "1,250.5" and "1250.5" are
 * the same. "1,250" alone could be either 1250 or 1.25, so it's refused rather than guessed.
 */
export function readAmount(input: string, name: string): { ok: true; value: number } | { ok: false; error: string } {
  const text = input.replace(/\s/g, "");
  if (/^[1-9]\d{0,2},\d{3}$/.test(text)) return fail(`Is ${name} ${text.replace(",", "")} or ${text.replace(",", ".")}? Type it one of those ways.`);
  const plain = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text) ? text.replaceAll(",", "") : /^[1-9]\d{0,2}(\.\d{3})+,\d+$/.test(text) ? text.replaceAll(".", "").replace(",", ".") : text.replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(plain) || Number(plain) <= 0) return fail(`Type ${name} as a number above 0.`);
  return { ok: true, value: Number(plain) };
}

/** `list` with `item` in place of the one `editing` names, or at the end. */
const put = <T>(list: T[], item: T, at: number) => (at < 0 ? [...list, item] : list.with(at, item));

/** Adds a holding from what was typed, or with `editing`, changes that symbol's. */
export function putHolding(portfolio: Portfolio, typed: { symbol: string; shares: string; cost: string }, editing?: string): Edited {
  const symbol = typed.symbol.trim().toUpperCase();
  if (!isSymbol(symbol)) return fail(symbol ? `Invalid symbol: ${symbol}` : "Type a symbol, e.g. TSLA.");
  const { holdings } = portfolio;
  if (symbol !== editing && holdings.some((each) => each.symbol === symbol)) return fail(`${symbol} is already here. Use its Edit button to change it.`);
  if (editing === undefined && holdings.length >= MAX_QUOTE_SYMBOLS) return fail(`A portfolio holds at most ${MAX_QUOTE_SYMBOLS} symbols.`);
  const shares = readAmount(typed.shares, "the number of shares");
  if (!shares.ok) return shares;
  const cost = typed.cost.trim() ? readAmount(typed.cost, "the average cost") : undefined;
  if (cost && !cost.ok) return cost;
  const holding: Holding = { symbol, shares: shares.value, ...(cost && { cost: cost.value }) };
  return { ok: true, portfolio: { ...portfolio, holdings: put(holdings, holding, holdings.findIndex((each) => each.symbol === editing)) } };
}

/** Adds cash from what was typed, or with `editing`, changes that currency's. */
export function putCash(portfolio: Portfolio, typed: { currency: string; amount: string }, editing?: string): Edited {
  const currency = typed.currency.trim().toUpperCase();
  if (!isCurrency(currency)) return fail("Type a currency's three letters, e.g. SEK.");
  const { cash } = portfolio;
  if (currency !== editing && cash.some((each) => each.currency === currency)) return fail(`${currency} is already here. Use its Edit button to change it.`);
  const amount = readAmount(typed.amount, "the amount");
  if (!amount.ok) return amount;
  return { ok: true, portfolio: { ...portfolio, cash: put(cash, { currency, amount: amount.value }, cash.findIndex((each) => each.currency === editing)) } };
}

export const removeHolding = (portfolio: Portfolio, symbol: string): Portfolio => ({ ...portfolio, holdings: portfolio.holdings.filter((each) => each.symbol !== symbol) });

export const removeCash = (portfolio: Portfolio, currency: string): Portfolio => ({ ...portfolio, cash: portfolio.cash.filter((each) => each.currency !== currency) });
