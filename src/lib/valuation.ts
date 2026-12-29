// VAL: the S&P 500's and the Nasdaq-100's P/E and EPS, worked out bottom-up from their members, as index providers do.
import { formatPrice } from "./format";
import type { IndexValuation, MemberEarnings, Multiple, SectorMember } from "./types";

const SYMBOL_TEMPLATE = /\{\{\s*(?:NyseSymbol|NasdaqSymbol|CboeSymbol)\s*\|\s*([A-Za-z0-9.]+)\s*\}\}/gi;

/** As Yahoo writes a ticker: BRK.B is BRK-B there. */
export const yahooTicker = (symbol: string) => symbol.trim().toUpperCase().replace(/[./]/g, "-");

/** The companies in the wikitext of Wikipedia's "List of S&P 500 companies": a table whose cells are the ticker, the name, then the sector. */
export function parseSp500(wikitext: string): SectorMember[] {
  const members = new Map<string, SectorMember>();
  const found = [...wikitext.matchAll(SYMBOL_TEMPLATE)];
  found.forEach((match, i) => {
    const symbol = yahooTicker(match[1]);
    const [, , sector] = wikitext.slice(match.index, found[i + 1]?.index).split(/\n\|\|?|\|\|/);
    if (!members.has(symbol)) members.set(symbol, { symbol, ...(sector?.trim() && { sector: sector.trim() }) });
  });
  return [...members.values()];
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

/** 1 / P/E, in percent: what a year's earnings are of the price. */
export const earningsYield = ({ pe }: Multiple) => (pe === undefined ? undefined : 100 / pe);

/** "The S&P 500 costs 16.8 times next year's expected earnings, a yield of 5.95%, and … The 10-year Treasury yields 5.02%." Empty without a P/E. */
export function valuationInShort(indices: IndexValuation[], treasury: number | undefined): string {
  const priced = indices.flatMap(({ name, nextYear }) => (nextYear.pe === undefined ? [] : [{ name, pe: formatPrice(nextYear.pe, 1), yields: formatPrice(earningsYield(nextYear)!, 2) }]));
  if (priced.length === 0) return "";
  const costs = priced.map(({ name, pe, yields }, i) => `${i === 0 ? `The ${name} costs ${pe} times next year's expected earnings` : `the ${name} ${pe} times`}, a yield of ${yields}%`);
  const bonds = treasury === undefined ? "" : ` The 10-year Treasury yields ${formatPrice(treasury, 2)}%.`;
  return `${costs.join(", and ")}.${bonds}`;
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
