// VAL: the S&P 500's and the Nasdaq-100's P/E and EPS, worked out bottom-up from their members, as index providers do.
import type { IndexValuation, MemberEarnings, Multiple } from "./types";

const SYMBOL_TEMPLATE = /\{\{\s*(?:NyseSymbol|NasdaqSymbol|CboeSymbol)\s*\|\s*([A-Za-z0-9.]+)\s*\}\}/gi;

/** As Yahoo writes a ticker: BRK.B is BRK-B there. */
const yahooTicker = (symbol: string) => symbol.trim().toUpperCase().replace(/[./]/g, "-");

/** The tickers in the wikitext of Wikipedia's "List of S&P 500 companies". */
export function parseSp500(wikitext: string): string[] {
  return [...new Set([...wikitext.matchAll(SYMBOL_TEMPLATE)].map(([, symbol]) => yahooTicker(symbol)))];
}

/** The tickers in Nasdaq's list API answer for the Nasdaq-100. Empty for an answer of another shape. */
export function parseNasdaq100(body: unknown): string[] {
  const rows = (body as { data?: { data?: { rows?: { symbol?: unknown }[] } } } | null)?.data?.data?.rows ?? [];
  return [...new Set(rows.flatMap(({ symbol }) => (typeof symbol === "string" ? [yahooTicker(symbol)] : [])))];
}

/**
 * P/E and EPS on one measure of earnings: the members' total value over their total earnings, for those
 * with that EPS. Losses count, as index providers count them; when they outweigh the profits there's no P/E.
 */
export function multiple(members: MemberEarnings[], eps: (member: MemberEarnings) => number | undefined, level: number | undefined): Multiple {
  let total = 0;
  let covered = 0;
  let earnings = 0;
  for (const member of members) {
    const value = member.price * member.shares;
    total += value;
    const perShare = eps(member);
    if (perShare === undefined) continue;
    covered += value;
    earnings += perShare * member.shares;
  }
  const pe = earnings > 0 ? covered / earnings : undefined;
  return {
    ...(pe !== undefined && { pe }),
    ...(pe !== undefined && level !== undefined && { eps: level / pe }),
    coverage: total > 0 ? covered / total : 0,
  };
}

/** The middle member's P/E on next year's estimates, among members expected to earn something. */
export function medianPe(members: MemberEarnings[]): number | undefined {
  const pes = members
    .flatMap(({ price, nextYearEps }) => (nextYearEps !== undefined && nextYearEps > 0 ? [price / nextYearEps] : []))
    .sort((a, b) => a - b);
  if (pes.length === 0) return undefined;
  const middle = pes.length >> 1;
  return pes.length % 2 === 1 ? pes[middle] : (pes[middle - 1] + pes[middle]) / 2;
}

/** An index's P/E and EPS on trailing earnings and on this and next fiscal year's estimates. */
export function valueIndex(
  index: { name: string; symbol: string },
  members: string[],
  quotes: MemberEarnings[],
  level: number | undefined,
): IndexValuation {
  return {
    ...index,
    ...(level !== undefined && { level }),
    members: members.length,
    priced: quotes.length,
    trailing: multiple(quotes, (member) => member.trailingEps, level),
    thisYear: multiple(quotes, (member) => member.thisYearEps, level),
    nextYear: multiple(quotes, (member) => member.nextYearEps, level),
    ...(medianPe(quotes) !== undefined && { medianNextYearPe: medianPe(quotes) }),
  };
}
