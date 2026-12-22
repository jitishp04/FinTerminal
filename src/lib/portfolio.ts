// The portfolio's maths and edits: what each holding is worth in the base currency, its share of the whole, and
// what it moved today. Pure, so PORT runs it in the browser on live prices and tests need no network.
import { localDate } from "./changes";
import { isSymbol } from "./commands";
import { MAX_QUOTE_SYMBOLS, type Quote } from "./types";

export interface Holding {
  symbol: string;
  shares: number;
  /** The average price paid for a share, in the currency the share is quoted in: pence, for London. */
  cost?: number;
  /** The same in the base currency it was typed under. With `cost`, it gives the exchange rate you bought at. */
  paid?: { currency: string; cost: number };
  /** From an imported file: how the next import knows this holding again, whatever symbol was chosen for it. */
  isin?: string;
  /** The price you gave for one Yahoo has none for, and the day you gave it. A price from Yahoo comes before it. */
  own?: { name?: string; price: number; currency: string; date: string };
  /** The share of the portfolio you want it to be: 0.1 is 10%. */
  target?: number;
}

/** What you'll allow, as shares of the portfolio: 0.35 is 35%. */
export interface Rules {
  /** How far from its target a holding may be before it's marked. */
  margin: number;
  /** The most a sector may be, by Yahoo's name for it. */
  sectors: Record<string, number>;
  /** The most may trade in a currency. */
  currencies: Record<string, number>;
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
  rules?: Rules;
}

export const EMPTY_PORTFOLIO: Portfolio = { base: "SEK", holdings: [], cash: [] };

/** The base currencies PORT offers. */
export const BASES = ["SEK", "USD", "EUR", "GBP", "NOK", "DKK", "CHF", "CAD"];

export const isCurrency = (code: string) => /^[A-Z]{3}$/.test(code);

/** Quoted in hundredths of the currency: London in pence (GBX to some brokers), Johannesburg in cents and Tel Aviv in agorot. */
const HUNDREDTHS: Record<string, string> = { GBp: "GBP", GBX: "GBP", ZAc: "ZAR", ILA: "ILS" };

export const unitOf = (currency: string) => (currency in HUNDREDTHS ? { currency: HUNDREDTHS[currency], size: 0.01 } : { currency, size: 1 });

/** Yahoo's symbol for a currency's rate: "USDSEK=X" is what a dollar is in kronor. */
export const rateSymbol = (currency: string, base: string) => `${currency}${base}=X`;

/** The currency a rate's symbol is for, as "USD" for "USDSEK=X", or undefined for any other symbol. */
export const currencyOfRate = (symbol: string, base: string) => (symbol.length === 8 && symbol.endsWith(`${base}=X`) ? symbol.slice(0, 3) : undefined);

/** What one of `currency` is worth in `base`, or undefined without a rate for it. Pence count as hundredths of a pound. */
export function rateFor(quoted: string, base: string, rates: ReadonlyMap<string, Quote>): number | undefined {
  const { currency, size } = unitOf(quoted);
  const rate = currency === base ? 1 : rates.get(rateSymbol(currency, base))?.price;
  return rate === undefined ? undefined : rate * size;
}

/** The exchange rates needed to value the portfolio, as Yahoo's symbols, e.g. "USDSEK=X". */
export function rateSymbols({ base, holdings, cash }: Portfolio, quotes: ReadonlyMap<string, Quote>): string[] {
  const held = holdings.flatMap(({ symbol, own }) => (quotes.has(symbol) ? quotes.get(symbol)?.currency : own?.currency) ?? []).map((currency) => unitOf(currency).currency);
  const currencies = new Set([...held, ...cash.map(({ currency }) => currency)]);
  currencies.delete(base);
  return [...currencies].sort().map((currency) => rateSymbol(currency, base));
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

/** What a holding has gained since it was bought, in the base currency. Dividends aren't in it. */
export interface Gain {
  /** What the shares held cost. */
  spent: number;
  total: number;
  /** `total` in percent of `spent`. */
  percent: number;
  /** What the share did: the gain, had the exchange rate stood still. Undefined when the costs known can't tell. */
  price?: number;
  /** What the exchange rate did: the rest. */
  rate?: number;
}

export interface Gained {
  gain?: Gain;
  /** The currencies its average cost is missing in, e.g. "USD and SEK": for the gain, or with one, for its split. */
  needs?: string;
  /** The rate the two costs give, when it's so far from today's that one of them is probably mistyped. */
  oddRate?: { pair: string; bought: number; now: number };
}

export interface ValuedPortfolio {
  /** In the portfolio's order. */
  holdings: (Holding & Worth & Gained & { quote?: Quote })[];
  cash: (Cash & Worth)[];
  /** What has a value, added up. */
  total: number;
  today: number;
  /** `today` in percent of yesterday's total; undefined when that was nothing. */
  todayPercent?: number;
  /** The holdings' gains added up, and what's in neither `price` nor `rate` as `unsplit`. Undefined when none has one. */
  gain?: { total: number; percent: number; price: number; rate: number; unsplit: number };
}

/** A price as it stands, and before today: the same, when it last moved on an earlier day, as New York's does until it opens. */
function prices({ price, previousClose, time }: Quote, now: Date) {
  const movedToday = time !== undefined && localDate(new Date(time * 1000)) === localDate(now);
  return { price, before: movedToday ? (previousClose ?? price) : price };
}

/** Bought at under half or over twice today's rate: likelier a cost in the wrong currency, or for all the shares, than a real rate. */
const ODD = 2;

/** The gain on a holding worth `value` in `base`, from whichever average costs are known. */
function gainOf({ shares, cost, paid }: Holding, quote: Quote, value: number, base: string): Gained {
  const quoted = quote.currency!;
  const { currency, size } = unitOf(quoted);
  const inBase = currency === base;
  const each = inBase && cost !== undefined ? cost * size : paid?.currency === base ? paid.cost : undefined;
  const costNeeded = cost === undefined ? quoted : undefined;
  if (each === undefined) return { needs: inBase ? quoted : [costNeeded, base].filter(Boolean).join(" and ") };

  const spent = shares * each;
  const total = value - spent;
  const gain: Gain = { spent, total, percent: (100 * total) / spent };
  if (inBase) return { gain: { ...gain, price: total, rate: 0 } };
  if (cost === undefined) return { gain, needs: quoted };
  const price = spent * (quote.price / cost - 1);
  const bought = each / (cost * size);
  const now = value / (shares * quote.price * size);
  const odd = bought > ODD * now || bought < now / ODD;
  return { gain: { ...gain, price, rate: total - price }, ...(odd && { oddRate: { pair: `${currency}/${base}`, bought, now } }) };
}

/** Values everything in the base currency. `now` tells today's moves from the last session's. */
export function valuePortfolio(portfolio: Portfolio, quotes: ReadonlyMap<string, Quote>, rates: ReadonlyMap<string, Quote>, now: Date): ValuedPortfolio {
  const { base } = portfolio;

  /** `amount` of `currency` now, and `before` of it before today, in the base currency. */
  function worth(currency: string, amount: number, before: number): Worth {
    if (currency === base) return { value: amount, today: amount - before };
    const quote = rates.get(rateSymbol(currency, base));
    if (!quote) return { missing: `no ${currency}/${base} rate` };
    const rate = prices(quote, now);
    const value = amount * rate.price;
    return { value, today: value - before * rate.before };
  }

  const holdings = portfolio.holdings.map((holding): ValuedPortfolio["holdings"][number] => {
    const quote = quotes.get(holding.symbol);
    const { own, paid } = holding;
    if (!quote && own) {
      const amount = holding.shares * own.price;
      const valued = worth(own.currency, amount, amount);
      if (valued.value === undefined) return { ...holding, ...valued };
      // What it's quoted in isn't known, so neither is what the exchange rate did.
      if (paid?.currency !== base) return { ...holding, ...valued, needs: base };
      const spent = holding.shares * paid.cost;
      return { ...holding, ...valued, gain: { spent, total: valued.value - spent, percent: 100 * (valued.value / spent - 1) } };
    }
    if (!quote) return { ...holding, missing: "no price" };
    if (!quote.currency) return { ...holding, quote, missing: "no currency for its price" };
    const { currency, size } = unitOf(quote.currency);
    const { price, before } = prices(quote, now);
    const valued = worth(currency, holding.shares * price * size, holding.shares * before * size);
    return { ...holding, quote, ...valued, ...(valued.value !== undefined && gainOf(holding, quote, valued.value, base)) };
  });
  const cash = portfolio.cash.map((each) => ({ ...each, ...worth(each.currency, each.amount, each.amount) }));

  const all: Worth[] = [...holdings, ...cash];
  const total = all.reduce((sum, { value = 0 }) => sum + value, 0);
  const today = all.reduce((sum, { today: moved = 0 }) => sum + moved, 0);
  const gains = holdings.flatMap(({ gain }) => gain ?? []);
  const add = (of: (gain: Gain) => number) => gains.reduce((sum, gain) => sum + of(gain), 0);
  const gained = add((gain) => gain.total);
  const [price, rate] = [add((gain) => gain.price ?? 0), add((gain) => gain.rate ?? 0)];
  const weigh = <T extends Worth>(each: T): T => (each.value === undefined || total === 0 ? each : { ...each, weight: each.value / total });
  return {
    holdings: holdings.map(weigh),
    cash: cash.map(weigh),
    total,
    today,
    ...(total - today > 0 && { todayPercent: (100 * today) / (total - today) }),
    ...(gains.length > 0 && {
      gain: { total: gained, percent: (100 * gained) / add((gain) => gain.spent), price, rate, unsplit: add((gain) => (gain.price === undefined ? gain.total : 0)) },
    }),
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

/**
 * Adds a holding from what was typed, or with `editing`, changes that symbol's. `paid` is typed in the base currency, and
 * `price`, for a holding Yahoo has no price for, in the one it was given in before. `today` dates a new price.
 */
export function putHolding(portfolio: Portfolio, typed: { symbol: string; shares: string; cost: string; paid: string; price: string }, today: string, editing?: string): Edited {
  const symbol = typed.symbol.trim().toUpperCase();
  if (!isSymbol(symbol)) return fail(symbol ? `Invalid symbol: ${symbol}` : "Type a symbol, e.g. TSLA.");
  const { holdings } = portfolio;
  if (symbol !== editing && holdings.some((each) => each.symbol === symbol)) return fail(`${symbol} is already here. Use its Edit button to change it.`);
  if (editing === undefined && holdings.length >= MAX_QUOTE_SYMBOLS) return fail(`A portfolio holds at most ${MAX_QUOTE_SYMBOLS} symbols.`);
  const shares = readAmount(typed.shares, "the number of shares");
  if (!shares.ok) return shares;
  const cost = typed.cost.trim() ? readAmount(typed.cost, "the average cost") : undefined;
  if (cost && !cost.ok) return cost;
  const typedPaid = typed.paid.trim() ? readAmount(typed.paid, `the average cost in ${portfolio.base}`) : undefined;
  if (typedPaid && !typedPaid.ok) return typedPaid;
  // One saved under another base currency isn't in the form. It still holds while the average cost beside it does.
  const old = holdings.find((each) => each.symbol === editing);
  const kept = old?.paid && old.paid.currency !== portfolio.base && old.symbol === symbol && old.cost === cost?.value ? old.paid : undefined;
  const paid = typedPaid ? { currency: portfolio.base, cost: typedPaid.value } : kept;
  const price = typed.price.trim() ? readAmount(typed.price, "the price") : undefined;
  if (price && !price.ok) return price;
  const own = price && (old?.own?.price === price.value ? old.own : { ...old?.own, price: price.value, currency: old?.own?.currency ?? portfolio.base, date: today });
  const holding: Holding = { symbol, shares: shares.value, ...(cost && { cost: cost.value }), ...(paid && { paid }), ...(old?.isin && { isin: old.isin }), ...(own && { own }), ...(old?.target !== undefined && { target: old.target }) };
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
