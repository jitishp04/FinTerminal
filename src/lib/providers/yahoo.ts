import YahooFinance from "yahoo-finance2";
import type { ChartEventDividend, ChartEventSplit, ChartMeta, ChartResultArrayQuote } from "yahoo-finance2/modules/chart";
import type { CallOrPut, OptionsResult } from "yahoo-finance2/modules/options";
import type { Quote as YahooQuote } from "yahoo-finance2/modules/quote";
import type { QuoteSummaryResult } from "yahoo-finance2/modules/quoteSummary-iface";
import { ApiError } from "../api";
import { cached } from "../cache";
import { wallClock } from "../chartData";
import { isSymbol } from "../commands";
import { parseRss } from "../news";
import type { ScreenId } from "../screens";
import { toWeeks } from "../thesis";
import type {
  Bar,
  Chart,
  ChartRange,
  Company,
  History,
  Makeup,
  MoverType,
  NewsItem,
  NextReport,
  OptionChain,
  OptionContract,
  Profile,
  Quote,
  Screen,
  MemberEarnings,
  MemberQuote,
  MemberTrend,
  ScreenRow,
  Weekly,
} from "../types";
import { tracked } from "./health";

// Unofficial, keyless and for personal use: the library keeps Yahoo's cookie and crumb.
const yahoo = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

// Under the watchlist's 10 s poll: the TTL starts when Yahoo answers, so at 10 s every other poll would be a cache hit.
const QUOTE_TTL = 8 * SECOND;
// Under the 60 s poll, for the same reason.
const MOVERS_TTL = 50 * SECOND;
const PROFILE_TTL = 60 * MINUTE;
// Under the news panel's 5-minute refresh, so each refresh gets a fresh feed.
const NEWS_TTL = 4 * MINUTE;
const NEWS_FEED = "https://feeds.finance.yahoo.com/rss/2.0/headline";
// Daily closes change once a day, and a full history is a big download.
const HISTORY_TTL = 4 * 60 * MINUTE;
// Under the THS panel's 10-minute refresh, for the same reason as quotes.
const WEEKLY_TTL = 9 * MINUTE;
// Under the VAL panel's 10-minute refresh, for the same reason.
const MEMBERS_TTL = 9 * MINUTE;
const EARNINGS_FIELDS = ["regularMarketPrice", "sharesOutstanding", "epsTrailingTwelveMonths", "epsCurrentYear", "epsForward"];
const TREND_FIELDS = ["longName", "shortName", "regularMarketPrice", "fiftyTwoWeekChangePercent", "twoHundredDayAverage", "epsTrailingTwelveMonths", "epsForward", "averageDailyVolume3Month"];
// Under the heatmap's 60 s poll, for the same reason.
const MAP_TTL = 50 * SECOND;
const MAP_FIELDS = ["longName", "shortName", "regularMarketPrice", "regularMarketChangePercent", "regularMarketTime", "sharesOutstanding"];
// Yahoo answers this many symbols in one quote request.
const MEMBER_BATCH = 250;
// Under the options panel's 60 s poll, for the same reason as quotes.
const OPTIONS_TTL = 50 * SECOND;
// Under the screener's 5-minute refresh.
const SCREEN_TTL = 4 * MINUTE;
// The most rows Yahoo answers a screen with.
const SCREEN_COUNT = 250;

const MOVERS_COUNT = 25;

/** Listings Yahoo has no report dates for, and the one it keeps the same company's under. */
const EARNINGS_LISTINGS: Record<string, string> = { "NOKIA-SEK.ST": "NOK" };

const daysAgo = (days: number) => (now: Date) => new Date(now.getTime() - days * DAY);
const startOfYear = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

// Calendar days holding 200 trading days, or 200 weeks: history fetched before a range so SMA 200 covers it.
const DAILY_HISTORY = 300;
const WEEKLY_HISTORY = 1410;

/**
 * How each range is fetched: `days` of bars back from today, history included.
 * Intraday ranges start at the last N trading sessions in the data, the others at `start`.
 */
const RANGES: Record<
  ChartRange,
  { interval: "5m" | "15m" | "1d" | "1wk"; days: number; ttl: number } & (
    | { sessions: number }
    | { start: (now: Date) => Date }
  )
> = {
  "1D": { interval: "5m", days: 7, sessions: 1, ttl: MINUTE },
  "5D": { interval: "15m", days: 30, sessions: 5, ttl: MINUTE },
  "1M": { interval: "1d", days: 31 + DAILY_HISTORY, start: daysAgo(31), ttl: 10 * MINUTE },
  "6M": { interval: "1d", days: 183 + DAILY_HISTORY, start: daysAgo(183), ttl: 10 * MINUTE },
  YTD: { interval: "1d", days: 366 + DAILY_HISTORY, start: startOfYear, ttl: 10 * MINUTE },
  "1Y": { interval: "1d", days: 366 + DAILY_HISTORY, start: daysAgo(366), ttl: 10 * MINUTE },
  "5Y": { interval: "1wk", days: 1827 + WEEKLY_HISTORY, start: daysAgo(1827), ttl: 10 * MINUTE },
};

/** Yahoo's list for each mover type, and how to rank it: Yahoo's own order isn't strict. */
const MOVER_LISTS = {
  gainers: { scrIds: "day_gainers", rank: (q: Quote) => -(q.changePercent ?? 0) },
  losers: { scrIds: "day_losers", rank: (q: Quote) => q.changePercent ?? 0 },
  actives: { scrIds: "most_actives", rank: (q: Quote) => -(q.volume ?? 0) },
} as const;

/** Yahoo's `JPY=X` means USD/JPY, so `USDJPY=X` is the same pair, and it may answer with either name. */
const samePair = (symbol: string) => symbol.replace(/^USD([A-Z]{3}=X)$/, "$1");

/** Latest quotes in one Yahoo request, under the symbols asked for. Unknown symbols are left out. */
export function quote(symbols: string[]): Promise<Quote[]> {
  const unique = [...new Set(symbols)];
  return cached(`quote:${unique.join(",")}`, QUOTE_TTL, () =>
    tracked("yahoo", async () => {
      // Yahoo answers some symbols with a stub (BRK.B). Validating would throw away the whole batch for it.
      const rows = (await yahoo.quote(unique, {}, { validateResult: false })) as YahooQuote[];
      const asked = new Map(unique.map((symbol) => [samePair(symbol), symbol]));
      return rows.flatMap((row) => {
        const quote = toQuote(row);
        return quote ? [{ ...quote, symbol: asked.get(samePair(quote.symbol)) ?? quote.symbol }] : [];
      });
    }),
  );
}

/** The symbols Yahoo has for an ISIN, its best guess first. They can be on another exchange than the one you mean. */
export function isinSymbols(isin: string): Promise<string[]> {
  return cached(`isin:${isin}`, PROFILE_TTL, () =>
    tracked("yahoo", async () => {
      // Not validated, for the same reason as quote().
      const { quotes } = (await yahoo.search(isin, { quotesCount: 8, newsCount: 0 }, { validateResult: false })) as { quotes: { symbol?: string }[] };
      return quotes.flatMap(({ symbol }) => (symbol && isSymbol(symbol) ? [symbol] : []));
    }),
  );
}

/** What people look up by name. Yahoo's search has every listing of a company, its best guess first. */
export function companies(name: string): Promise<Company[]> {
  return cached(`companies:${name}`, PROFILE_TTL, () =>
    tracked("yahoo", async () => {
      // Not validated, for the same reason as quote().
      const { quotes } = (await yahoo.search(name, { quotesCount: 10, newsCount: 0 }, { validateResult: false })) as {
        quotes: { symbol?: string; shortname?: string; longname?: string; exchDisp?: string; quoteType?: string }[];
      };
      return quotes.flatMap(({ symbol, shortname, longname, exchDisp, quoteType }) => {
        if (!symbol || !isSymbol(symbol)) return [];
        const title = longname ?? shortname;
        // A future on one stock comes before the stock's other listings: "McDonald's Corp Stock Futures,M", cut off there or sooner.
        if (quoteType === "FUTURE" && /\bStoc/.test(title ?? "")) return [];
        return [{ symbol, ...(title && { name: title.trim() }), ...(exchDisp && { exchange: exchDisp }) }];
      });
    }),
  );
}

/** One list of the day's top US stocks, best ranked first. */
export function movers(type: MoverType): Promise<Quote[]> {
  const { scrIds, rank } = MOVER_LISTS[type];
  return cached(`movers:${type}`, MOVERS_TTL, () =>
    tracked("yahoo", async () => {
      // Not validated, for the same reason as quote().
      const options = { scrIds, count: MOVERS_COUNT };
      const { quotes } = (await yahoo.screener(options, undefined, { validateResult: false })) as {
        quotes: { regularMarketTime?: number }[];
      };
      return quotes.flatMap((row) => screenerQuote(row) ?? []).sort((a, b) => rank(a) - rank(b));
    }),
  );
}

/** A screener row as a quote: the same fields as quote()'s, except that the time comes in epoch seconds. */
function screenerQuote(row: { regularMarketTime?: number }): Quote | undefined {
  const time = row.regularMarketTime;
  return toQuote({ ...row, regularMarketTime: time && new Date(time * 1000) } as unknown as YahooQuote);
}

/** A number Yahoo sent, or undefined for one it left out. */
const known = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** Some fields of a whole index's quotes. */
async function memberRows(symbols: string[], fields: string[]): Promise<YahooQuote[]> {
  const rows: YahooQuote[] = [];
  for (let i = 0; i < symbols.length; i += MEMBER_BATCH) {
    // Not validated, for the same reason as quote().
    rows.push(...((await yahoo.quote(symbols.slice(i, i + MEMBER_BATCH), { fields }, { validateResult: false })) as YahooQuote[]));
  }
  return rows;
}

/** Each index member's price, the day's move, and what its own share class is worth. One without a price or share count can't be sized, so it's left out. */
export function memberQuotes(symbols: string[]): Promise<MemberQuote[]> {
  return cached(`member-quotes:${symbols.join(",")}`, MAP_TTL, () =>
    tracked("yahoo", async () =>
      (await memberRows(symbols, MAP_FIELDS)).flatMap((row) => {
        const quote = toQuote(row);
        const shares = known(row.sharesOutstanding);
        if (!quote?.price || !shares) return [];
        const { symbol, name, price, changePercent, time } = quote;
        return [{ symbol, name, price, value: price * shares, ...(changePercent !== undefined && { changePercent }), ...(time !== undefined && { time }) }];
      }),
    ),
  );
}

/**
 * Each index member's price, its own share class's count, trailing EPS and this and next fiscal year's
 * consensus estimates. A member without a price or share count can't be weighed, so it's left out.
 */
export function memberEarnings(symbols: string[]): Promise<MemberEarnings[]> {
  return cached(`member-earnings:${symbols.join(",")}`, MEMBERS_TTL, () =>
    tracked("yahoo", async () => {
      const rows = await memberRows(symbols, EARNINGS_FIELDS);
      return rows.flatMap((row) => {
        const [price, shares] = [known(row.regularMarketPrice), known(row.sharesOutstanding)];
        if (!price || !shares) return [];
        const [trailingEps, thisYearEps, nextYearEps] = [row.epsTrailingTwelveMonths, row.epsCurrentYear, row.epsForward].map(known);
        return [
          {
            symbol: row.symbol,
            price,
            shares,
            ...(trailingEps !== undefined && { trailingEps }),
            ...(thisYearEps !== undefined && { thisYearEps }),
            ...(nextYearEps !== undefined && { nextYearEps }),
          },
        ];
      });
    }),
  );
}

/** Each stock's year, its 200-day average, its trailing EPS and next fiscal year's estimate, and how much it trades. One without a price is left out. */
export function memberTrends(symbols: string[]): Promise<MemberTrend[]> {
  return cached(`member-trends:${symbols.join(",")}`, MEMBERS_TTL, () =>
    tracked("yahoo", async () =>
      (await memberRows(symbols, TREND_FIELDS)).flatMap((row) => {
        const price = known(row.regularMarketPrice);
        if (!price) return [];
        const [yearPercent, longAverage, trailingEps, nextYearEps, volume] = [row.fiftyTwoWeekChangePercent, row.twoHundredDayAverage, row.epsTrailingTwelveMonths, row.epsForward, row.averageDailyVolume3Month].map(known);
        return [
          {
            symbol: row.symbol,
            name: row.longName ?? row.shortName ?? row.symbol,
            price,
            ...(yearPercent !== undefined && { yearPercent }),
            ...(longAverage !== undefined && { longAverage }),
            ...(trailingEps !== undefined && { trailingEps }),
            ...(nextYearEps !== undefined && { nextYearEps }),
            ...(volume !== undefined && { traded: volume * price }),
          },
        ];
      }),
    ),
  );
}

/** The first 250 stocks one of Yahoo's predefined screens finds, in its order. */
export function screen(id: ScreenId): Promise<Screen> {
  return cached(`screen:${id}`, SCREEN_TTL, () =>
    tracked("yahoo", async () => {
      // Not validated, for the same reason as quote().
      const answer = (await yahoo.screener({ scrIds: id, count: SCREEN_COUNT }, undefined, { validateResult: false })) as {
        description?: string;
        total?: number;
        quotes: ScreenerRow[];
      };
      const rows = answer.quotes.flatMap((row): ScreenRow[] => {
        const quote = screenerQuote(row);
        if (!quote) return [];
        return [{ ...quote, marketCap: row.marketCap, peRatio: row.trailingPE, week52Low: row.fiftyTwoWeekLow, week52High: row.fiftyTwoWeekHigh }];
      });
      return { id, description: answer.description ?? "", total: answer.total ?? rows.length, rows };
    }),
  );
}

/** The fields of a screener row the screen table needs besides a quote's. */
interface ScreenerRow {
  regularMarketTime?: number;
  marketCap?: number;
  trailingPE?: number;
  fiftyTwoWeekLow?: number;
  fiftyTwoWeekHigh?: number;
}

/** Price bars for `range`, with the bar size the range calls for, plus history before it. */
export function chart(symbol: string, range: ChartRange): Promise<Chart> {
  const spec = RANGES[range];
  const { interval } = spec;
  return cached(`chart:${symbol}:${range}`, spec.ttl, () =>
    orNotFound(symbol, async () => {
      const now = new Date();
      // The library defaults to adding pre- and post-market bars; charts show the regular session.
      const { meta, quotes } = await yahoo.chart(symbol, { period1: daysAgo(spec.days)(now), interval, includePrePost: false });
      const timeZone = meta.exchangeTimezoneName;
      const bars = toBars(interval === "1d" ? fillLastDay(meta, quotes, now) : quotes);
      const from = "sessions" in spec ? sessionStart(bars, timeZone, spec.sessions) : seconds(spec.start(now));
      return { symbol: meta.symbol, range, interval, currency: meta.currency, timeZone, from: from ?? seconds(now), bars };
    }),
  );
}

/** The daily closes from a day to the last full one. */
const closesFrom = (symbol: string, period1: Date) =>
  orNotFound(symbol, async () => {
    const { meta, quotes, events } = await yahoo.chart(symbol, { period1, interval: "1d", includePrePost: false, events: "div|split" });
    return toHistory(meta, quotes, events?.dividends ?? [], new Date(), events?.splits);
  });

/** The last three years of `history`, for looking at many symbols: a whole one is large to keep. */
export const recentHistory = (symbol: string): Promise<History> => cached(`recent:${symbol}`, HISTORY_TTL, () => closesFrom(symbol, daysAgo(3 * 366)(new Date())));

/** Every daily close since the symbol began, to the last full day, or to the last before `before` ("2026-12-11"), with its dividends. */
export async function history(symbol: string, before?: string): Promise<History> {
  const whole = await cached(`history:${symbol}`, HISTORY_TTL, () => closesFrom(symbol, new Date(0)));
  if (before === undefined) return whole;
  const earlier = ({ date }: { date: string }) => date < before;
  return { ...whole, days: whole.days.filter(earlier), dividends: whole.dividends.filter(earlier) };
}

/**
 * A symbol's whole history in weeks, this week so far included, or as it stood before the day `before` ("2026-12-11").
 * They're built from daily bars: Yahoo's own weekly data ends with a stray bar of the latest day alone.
 */
export function weekly(symbol: string, before?: string): Promise<Weekly> {
  return cached(`weekly:${symbol}${before ? `:${before}` : ""}`, WEEKLY_TTL, () =>
    orNotFound(symbol, async () => {
      const { meta, quotes } = await yahoo.chart(symbol, { period1: new Date(0), interval: "1d", includePrePost: false });
      const timeZone = meta.exchangeTimezoneName;
      const days = toBars(fillLastDay(meta, quotes, new Date())).filter(({ time }) => before === undefined || dateOn(time, timeZone) < before);
      return { symbol: meta.symbol, currency: meta.currency, timeZone, weeks: toWeeks(days, timeZone) };
    }),
  );
}

/**
 * When a company last reported, oldest first, in epoch seconds: Yahoo keeps four.
 * Empty for funds, FX and the like, and for the few companies Yahoo has no dates for.
 */
export function earningsDates(symbol: string): Promise<number[]> {
  const listing = EARNINGS_LISTINGS[symbol] ?? symbol;
  return cached(`earnings:${listing}`, PROFILE_TTL, () =>
    orNotFound(listing, async () => {
      // With `price` alongside, Yahoo answers for a symbol that has no earnings, as in profile().
      const { earnings } = await yahoo.quoteSummary(listing, { modules: ["price", "earnings"] });
      return (earnings?.earningsChart.quarterly ?? []).map(({ reportedDate }) => seconds(reportedDate)).sort((a, b) => a - b);
    }),
  );
}

/**
 * Each symbol's next earnings date where Yahoo has one, in epoch seconds, and whether it's Yahoo's estimate rather than
 * the company's. Funds, indices and currencies have none. One request for the whole list.
 */
export function upcomingEarnings(symbols: string[]): Promise<NextReport[]> {
  return cached(`upcoming-earnings:${symbols.join(",")}`, PROFILE_TTL, () =>
    tracked("yahoo", async () => {
      // Not validated, for the same reason as quote().
      const rows = (await yahoo.quote(symbols, { fields: ["earningsTimestampStart", "isEarningsDateEstimate"] }, { validateResult: false })) as YahooQuote[];
      return rows.flatMap(({ symbol, earningsTimestampStart: start, isEarningsDateEstimate }) =>
        start instanceof Date ? [{ symbol, time: seconds(start), estimate: isEarningsDateEstimate === true }] : [],
      );
    }),
  );
}

/** The headlines in Yahoo's RSS feed for a symbol, which is empty for one it doesn't know. */
export function news(symbol: string): Promise<NewsItem[]> {
  return cached(`news:${symbol}`, NEWS_TTL, () =>
    tracked("yahoo", async () => {
      const response = await fetch(`${NEWS_FEED}?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`);
      if (!response.ok) throw new Error(`Yahoo's news feed answered ${response.status} for ${symbol}`);
      return parseRss(await response.text());
    }),
  );
}

/** Company or fund description plus key stats. Indices, FX and futures get name and price stats only. */
export function profile(symbol: string): Promise<Profile> {
  return cached(`profile:${symbol}`, PROFILE_TTL, () =>
    orNotFound(symbol, async () =>
      toProfile(
        symbol,
        // Yahoo skips modules a symbol lacks (financialData for funds) as long as one is present.
        // Not validated, for the same reason as quote(): it names a mutual fund's brokers in a way the schema doesn't have.
        (await yahoo.quoteSummary(
          symbol,
          { modules: ["price", "summaryDetail", "assetProfile", "defaultKeyStatistics", "fundProfile", "financialData"] },
          { validateResult: false },
        )) as QuoteSummaryResult,
      ),
    ),
  );
}

/** Yahoo's names for a fund's sectors, as it writes them for a company. */
const FUND_SECTORS: Record<string, string> = {
  basic_materials: "Basic Materials",
  communication_services: "Communication Services",
  consumer_cyclical: "Consumer Cyclical",
  consumer_defensive: "Consumer Defensive",
  energy: "Energy",
  financial_services: "Financial Services",
  healthcare: "Healthcare",
  industrials: "Industrials",
  realestate: "Real Estate",
  technology: "Technology",
  utilities: "Utilities",
};

/** A company's sector and country, or how a fund is spread over sectors, bonds and cash. */
export function makeup(symbol: string): Promise<Makeup> {
  return cached(`makeup:${symbol}`, HISTORY_TTL, () =>
    orNotFound(symbol, async () => {
      // Not validated, for the same reason as quote(): Yahoo answers some funds with fields the schema doesn't have.
      const answer = (await yahoo.quoteSummary(symbol, { modules: ["price", "assetProfile", "topHoldings"] }, { validateResult: false })) as QuoteSummaryResult;
      return toMakeup(symbol, answer);
    }),
  );
}

export function toMakeup(symbol: string, { price, assetProfile: about, topHoldings: fund }: QuoteSummaryResult): Makeup {
  const isFund = price?.quoteType === "ETF" || price?.quoteType === "MUTUALFUND";
  if (!isFund) return { symbol, fund: false, ...(about?.country && { country: about.country }), parts: about?.sector ? { [about.sector]: 1 } : {} };
  // The sectors are of the fund's shares, which can be only part of it.
  const stocks = known(fund?.stockPosition) ?? 1;
  const sectors = (fund?.sectorWeightings ?? []).flatMap((each) => Object.entries(each as Record<string, number>)).map(([name, weight]) => [FUND_SECTORS[name] ?? name, weight * stocks] as const);
  const others = [["Bonds", known(fund?.bondPosition) ?? 0], ["Cash", known(fund?.cashPosition) ?? 0]] as const;
  // Yahoo gives a fund that borrows a negative cash position.
  return { symbol, fund: true, parts: Object.fromEntries([...sectors, ...others].filter(([, weight]) => weight > 0)) };
}

/**
 * One expiration's option chain: the nearest, or `expiry` ("2026-11-20"), which has to be one Yahoo lists.
 * Yahoo answers an expiry it doesn't list with an empty chain, so this checks it first.
 */
export async function options(symbol: string, expiry?: string): Promise<OptionChain> {
  const nearest = await optionChain(symbol);
  if (!expiry || expiry === nearest.expiration) return nearest;
  if (!nearest.expirations.includes(expiry)) throw new ApiError(400, `No ${symbol} options expire on ${expiry}`);
  return optionChain(symbol, expiry);
}

function optionChain(symbol: string, expiry?: string): Promise<OptionChain> {
  return cached(`options:${symbol}:${expiry ?? "nearest"}`, OPTIONS_TTL, () =>
    tracked("yahoo", async () => {
      // Not validated: Yahoo answers an unknown symbol with nothing, which the schema can only reject.
      const raw = (await yahoo.options(symbol, expiry ? { date: new Date(`${expiry}T00:00:00Z`) } : {}, { validateResult: false })) as
        | OptionsResult
        | undefined;
      return toOptionChain(symbol, raw);
    }),
  );
}

// Yahoo dates an expiration at midnight UTC on its day.
const day = (date: Date) => date.toISOString().slice(0, 10);

export function toOptionChain(symbol: string, raw: OptionsResult | undefined): OptionChain {
  const price = raw?.quote?.regularMarketPrice;
  if (!raw || typeof price !== "number") throw new ApiError(404, `No data for ${symbol}`);
  const chain = raw.options[0];
  // A symbol with no options comes with no expirations and no chain.
  if (!chain) throw new ApiError(404, `${symbol} has no listed options`);
  const byStrike = (a: OptionContract, b: OptionContract) => a.strike - b.strike;
  return {
    symbol,
    currency: raw.quote.currency,
    price,
    expirations: raw.expirationDates.map(day),
    expiration: day(chain.expirationDate),
    calls: chain.calls.map(toContract).sort(byStrike),
    puts: chain.puts.map(toContract).sort(byStrike),
  };
}

function toContract(c: CallOrPut): OptionContract {
  return {
    contract: c.contractSymbol,
    strike: c.strike,
    bid: c.bid,
    ask: c.ask,
    last: c.lastPrice,
    change: c.change,
    volume: c.volume,
    openInterest: c.openInterest,
    impliedVolatility: c.impliedVolatility,
    lastTrade: c.lastTradeDate ? seconds(c.lastTradeDate) : undefined,
  };
}

/** Yahoo reports an unknown symbol as a plain Error; answer it with a 404. */
function orNotFound<T>(symbol: string, load: () => Promise<T>): Promise<T> {
  return tracked("yahoo", async () => {
    try {
      return await load();
    } catch (error) {
      if (error instanceof Error && (/quote not found|no data found/i.test(error.message) || isDelisted(error))) {
        throw new ApiError(404, `No data for ${symbol}`);
      }
      throw error;
    }
  });
}

/** Yahoo still answers for a share that no longer trades, with a chart that has no last price, which the library rejects. */
const isDelisted = (error: Error & { result?: { meta?: { regularMarketTime?: unknown } } }) => error.name === "FailedYahooValidationError" && error.result?.meta?.regularMarketTime === null;

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

export function toQuote(q: YahooQuote): Quote | undefined {
  if (typeof q.regularMarketPrice !== "number") return undefined;
  return {
    symbol: q.symbol,
    name: q.longName ?? q.shortName ?? q.symbol,
    type: q.quoteType,
    currency: q.currency,
    exchange: q.fullExchangeName ?? q.exchange,
    price: q.regularMarketPrice,
    change: q.regularMarketChange,
    changePercent: q.regularMarketChangePercent,
    previousClose: q.regularMarketPreviousClose,
    open: q.regularMarketOpen,
    dayHigh: q.regularMarketDayHigh,
    dayLow: q.regularMarketDayLow,
    volume: q.regularMarketVolume,
    marketState: q.marketState,
    time: q.regularMarketTime ? seconds(q.regularMarketTime) : undefined,
  };
}

/**
 * Drops Yahoo's empty bars (FX and futures have gaps; see fillLastDay for stocks) and fills a missing open/high/low with the close.
 * Keeps the dividend-adjusted close where Yahoo has one.
 */
export function toBars(rows: ChartResultArrayQuote[]): Bar[] {
  return rows.flatMap((r) => {
    if (r.close == null) return [];
    return [
      {
        time: seconds(r.date),
        open: r.open ?? r.close,
        high: r.high ?? r.close,
        low: r.low ?? r.close,
        close: r.close,
        ...(r.adjclose != null && { adjClose: r.adjclose }),
        volume: r.volume ?? 0,
      },
    ];
  });
}

/** When the last `sessions` trading days begin, by date in the exchange's time zone. */
export function sessionStart(bars: Bar[], timeZone: string, sessions: number): number | undefined {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const dates = bars.map((b) => day.format(b.time * 1000));
  const unique = [...new Set(dates)];
  const first = dates.indexOf(unique[Math.max(0, unique.length - sessions)]);
  return first === -1 ? undefined : bars[first].time;
}

export function toProfile(symbol: string, r: QuoteSummaryResult): Profile {
  const { price, summaryDetail: detail, assetProfile: about, defaultKeyStatistics: stats, fundProfile: fund } = r;
  const financials = r.financialData;
  return {
    symbol: price?.symbol ?? symbol,
    name: price?.longName ?? price?.shortName ?? symbol,
    type: price?.quoteType ?? "UNKNOWN",
    currency: price?.currency ?? detail?.currency,
    exchange: price?.exchangeName,
    description: about?.longBusinessSummary,
    sector: about?.sector,
    industry: about?.industry,
    country: about?.country,
    website: about?.website,
    employees: about?.fullTimeEmployees,
    category: fund?.categoryName ?? undefined,
    marketCap: detail?.marketCap,
    totalAssets: detail?.totalAssets,
    expenseRatio: fund?.feesExpensesInvestment?.annualReportExpenseRatio ?? stats?.annualReportExpenseRatio,
    // Yahoo writes "Infinity" for a company with no profit.
    peRatio: known(detail?.trailingPE),
    forwardPE: known(detail?.forwardPE ?? stats?.forwardPE),
    eps: stats?.trailingEps,
    dividendYield: detail?.dividendYield ?? detail?.yield,
    beta: detail?.beta ?? stats?.beta,
    week52High: detail?.fiftyTwoWeekHigh,
    week52Low: detail?.fiftyTwoWeekLow,
    averageVolume: detail?.averageVolume,
    sharesOutstanding: stats?.sharesOutstanding,
    grossMargin: financials?.grossMargins,
    operatingMargin: financials?.operatingMargins,
    profitMargin: financials?.profitMargins ?? stats?.profitMargins,
  };
}

/** The date of `time` on an exchange, e.g. "2026-12-11". */
const dateOn = (time: number, timeZone: string) => new Date(wallClock(time, timeZone) * 1000).toISOString().slice(0, 10);

/** What has a bar for every trading day. A currency's or future's empty day is real, and Yahoo dates a mutual fund's price a day late. */
const TRADED_DAILY = ["EQUITY", "ETF", "INDEX"];

/**
 * Yahoo can leave the last full trading day's row empty for hours, though the same answer still has its close: it's the
 * latest price until the next day trades, and from then on that price less the day's change (within 0.003).
 * Fills it only where that close has to be that day's. Older gaps stay empty.
 */
function fillLastDay(meta: ChartMeta, rows: ChartResultArrayQuote[], now: Date): ChartResultArrayQuote[] {
  if (!TRADED_DAILY.includes(meta.instrumentType)) return rows;
  const day = (date: Date) => dateOn(seconds(date), meta.exchangeTimezoneName);
  const [latest, today] = [day(meta.regularMarketTime), day(now)];
  const last = rows.findLastIndex(({ date }) => (latest === today ? day(date) < today : day(date) === latest));
  if (last === -1 || rows[last].close != null) return rows;
  const close = latest === today ? closeBefore(meta, rows[last - 1]?.close) : meta.regularMarketPrice;
  return close === undefined ? rows : rows.with(last, { ...rows[last], close });
}

/** The close before today's trading, for an empty row after a day that closed at `earlier`. */
function closeBefore({ regularMarketPrice, regularMarketChangePercent, fulldayChange, fulldayChangePercent }: ChartMeta, earlier: number | null | undefined) {
  // The two percentages differ if the change counts trading outside the regular session.
  if (earlier == null || fulldayChange === undefined || fulldayChangePercent !== regularMarketChangePercent) return undefined;
  const close = regularMarketPrice - fulldayChange;
  // The same close as the day before's: the empty row can be a holiday, which Yahoo has for some indices (^VIX).
  return Math.abs(close - earlier) < 0.005 ? undefined : close;
}

/** Daily bars as dated closes, in the exchange's time zone. Today's is left out: it may still be trading. */
export function toHistory(meta: ChartMeta, rows: ChartResultArrayQuote[], dividends: ChartEventDividend[], now: Date, splits: ChartEventSplit[] = []): History {
  const day = (time: number) => dateOn(time, meta.exchangeTimezoneName);
  const today = day(seconds(now));
  return {
    symbol: meta.symbol,
    type: meta.instrumentType,
    currency: meta.currency,
    days: toBars(fillLastDay(meta, rows, now)).flatMap(({ time, close, adjClose }) => {
      const date = day(time);
      return date < today ? [{ date, close, adjClose: adjClose ?? close }] : [];
    }),
    dividends: dividends.flatMap(({ date, amount }) => {
      const exDate = day(seconds(date));
      return exDate < today ? [{ date: exDate, amount }] : [];
    }),
    ...(splits.length > 0 && { splits: splits.map(({ date, numerator, denominator }) => ({ date: day(seconds(date)), ratio: numerator / denominator })) }),
  };
}
