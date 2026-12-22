// Reads a broker's export of positions, and works out what saving it would change. Pure: PORT runs it in the browser,
// so the file itself never leaves the panel. What matching needs goes to portfolioMatch.ts on the server.
import { type Holding, type Portfolio, unitOf } from "./portfolio";

/** One position in the file. The same ISIN on several rows, as from two accounts, is one position. */
export interface ImportRow {
  isin: string;
  name: string;
  /** The broker's short name: the exchange's ticker, except for a fund. */
  ticker: string;
  /** The exchange's MIC, e.g. "XSTO", or "FUND". */
  market: string;
  /** What the share trades in, e.g. "USD". */
  currency: string;
  shares: number;
  /** A share's value in the file's currency when it was exported. */
  price: number;
  /** The average cost of a share in `currency`, and in the file's. Undefined where the file has none, as for a gift. */
  cost?: number;
  paid?: number;
}

export interface ImportFile {
  /** What the file values everything in, e.g. "SEK". */
  currency: string;
  rows: ImportRow[];
}

type Read<T> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const COLUMNS = { name: "Namn", ticker: "Kortnamn", shares: "Volym", value: "Marknadsvärde", cost: "GAV", currency: "Valuta", isin: "ISIN", market: "Marknad" };
/** The average cost in the file's own currency, which its heading names. */
const PAID = /^GAV \(([A-Z]{3})\)$/;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

/** A number with a decimal comma, whatever its decimals: "106,905" shares are 106.905. Undefined for a blank. */
const readNumber = (text: string) => (text.trim() === "" ? undefined : Number(text.replace(/\s/g, "").replace(",", ".")));

/** The file as text: UTF-8, or the older Windows encoding if it isn't that. */
function decode(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The positions in a semicolon-separated export, or what's wrong with it. */
export function readExport(bytes: ArrayBuffer | Uint8Array): Read<ImportFile> {
  const lines = decode(bytes).split(/\r?\n/);
  const cells = (line: string) => line.split(";").map((cell) => cell.trim());
  const headings = cells(lines[0]);
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, heading]) => [key, headings.indexOf(heading)])) as Record<keyof typeof COLUMNS, number>;
  const paidAt = headings.findIndex((heading) => PAID.test(heading));
  const missing = [...Object.entries(COLUMNS).flatMap(([key, heading]) => (at[key as keyof typeof COLUMNS] < 0 ? [heading] : [])), ...(paidAt < 0 ? ["GAV (SEK)"] : [])];
  if (missing.length > 0) return fail(`This file doesn't have the columns PORT reads. Missing from its first line: ${missing.join(", ")}.`);

  const found = new Map<string, ImportRow>();
  for (const [i, line] of lines.entries()) {
    if (i === 0 || line.trim() === "") continue;
    const row = cells(line);
    const where = `Line ${i + 1}`;
    if (row.length !== headings.length) return fail(`${where} has ${row.length} columns, and the first line has ${headings.length}.`);
    const isin = row[at.isin].toUpperCase();
    if (!ISIN.test(isin)) return fail(`${where} (${row[at.name]}) has no ISIN.`);
    const [shares, value] = [readNumber(row[at.shares]), readNumber(row[at.value])];
    if (!shares || !(shares > 0)) return fail(`${where} (${row[at.name]}): Volym should be a number above 0.`);
    if (!value || !(value > 0)) return fail(`${where} (${row[at.name]}): Marknadsvärde should be a number above 0.`);
    const [cost, paid] = [readNumber(row[at.cost]), readNumber(row[paidAt])];
    if (Number.isNaN(cost) || Number.isNaN(paid)) return fail(`${where} (${row[at.name]}): GAV should be a number.`);

    const same = found.get(isin);
    const all = shares + (same?.shares ?? 0);
    /** The average over both rows, where both have one. */
    const average = (mine: number | undefined, other: number | undefined) => (!same ? mine || undefined : mine && other ? (mine * shares + other * same.shares) / all : undefined);
    const [bothCost, bothPaid] = [average(cost, same?.cost), average(paid, same?.paid)];
    found.set(isin, {
      isin,
      name: row[at.name],
      ticker: row[at.ticker],
      market: row[at.market],
      currency: row[at.currency],
      shares: all,
      price: (value + (same ? same.price * same.shares : 0)) / all,
      ...(bothCost !== undefined && { cost: bothCost }),
      ...(bothPaid !== undefined && { paid: bothPaid }),
    });
  }
  if (found.size === 0) return fail("This file has no positions in it.");
  return { ok: true, currency: PAID.exec(headings[paidAt])![1], rows: [...found.values()] };
}

/** A symbol Yahoo has, as a match for a row. */
export interface Listing {
  symbol: string;
  name: string;
  exchange?: string;
  currency: string;
  /** In the file's currency. Undefined with no exchange rate for it. */
  price?: number;
}

/** How far a listing's price may be from the file's and still be the same share: a few days' moves, not another share. */
const NEAR = 0.25;

/** What speaks against `listing` being the row's share, or undefined when its currency and price both fit. */
export function doubt(row: Pick<ImportRow, "currency" | "price">, listing: Listing): string | undefined {
  if (unitOf(listing.currency).currency !== unitOf(row.currency).currency) return `It trades in ${listing.currency}, and the file says ${row.currency}.`;
  if (listing.price === undefined || Math.abs(listing.price / row.price - 1) > NEAR) return "Its price is far from the file's.";
}

/** What a row becomes: the listing it matched, or "own" to keep the file's price for a share Yahoo doesn't have. */
export type Choice = Listing | "own";

function holdingFor({ isin, name, shares, cost, paid, price, currency }: ImportRow, choice: Choice, fileCurrency: string, date: string): Holding {
  const spent = paid !== undefined && { paid: { currency: fileCurrency, cost: paid } };
  if (choice === "own") return { symbol: isin, shares, ...spent, isin, own: { name, price, currency: fileCurrency, date } };
  const [from, to] = [unitOf(currency), unitOf(choice.currency)];
  // The average cost only fits a listing in the same currency. A file in pounds and a listing in pence are.
  const fits = cost !== undefined && from.currency === to.currency;
  return { symbol: choice.symbol, shares, ...(fits && { cost: (cost * from.size) / to.size }), ...spent, isin };
}

export interface ImportChange {
  row: ImportRow;
  holding: Holding;
  /** The holding as it's saved now, for one that is. */
  before?: Holding;
  kind: "new" | "changed" | "same";
}

export interface ImportPlan {
  /** In the file's order. */
  changes: ImportChange[];
  /** Saved holdings that aren't in the file. */
  gone: Holding[];
  /** The portfolio with the file's positions, and `gone` too if they're kept. Cash isn't in the file, so it stays. */
  portfolio: Portfolio;
}

const sameHolding = (a: Holding, b: Holding) =>
  a.symbol === b.symbol && a.shares === b.shares && a.cost === b.cost && a.paid?.cost === b.paid?.cost && a.paid?.currency === b.paid?.currency && a.own?.price === b.own?.price;

/** The holding a row already is: by its ISIN from an earlier import, otherwise by its symbol, as when it was typed. */
const heldAs = (holdings: Holding[], isin: string, symbol?: string) => holdings.find((each) => each.isin === isin) ?? holdings.find((each) => each.isin === undefined && each.symbol === symbol);

/** What saving `file` would change, for the rows with a choice, or why it can't be saved. `date` is the file's day. */
export function planImport(portfolio: Portfolio, file: ImportFile, choices: ReadonlyMap<string, Choice>, keepGone: boolean, date: string): Read<{ plan: ImportPlan }> {
  const changes = file.rows.flatMap((row): ImportChange[] => {
    const choice = choices.get(row.isin);
    if (!choice) return [];
    const read = holdingFor(row, choice, file.currency, date);
    const before = heldAs(portfolio.holdings, row.isin, read.symbol);
    // Your target isn't in the file, so it stays.
    const holding = before?.target === undefined ? read : { ...read, target: before.target };
    return [{ row, holding, ...(before && { before }), kind: !before ? "new" : sameHolding(before, holding) ? "same" : "changed" }];
  });
  const bySymbol = new Map<string, ImportRow>();
  for (const { row, holding } of changes) {
    const other = bySymbol.get(holding.symbol);
    if (other) return fail(`${other.name} and ${row.name} are both ${holding.symbol}. Change one of them.`);
    bySymbol.set(holding.symbol, row);
  }
  const imported = new Set(changes.map(({ before }) => before));
  const inFile = new Set(file.rows.map(({ isin }) => isin));
  const gone = portfolio.holdings.filter((each) => !imported.has(each) && !bySymbol.has(each.symbol) && !(each.isin && inFile.has(each.isin)));
  const kept = portfolio.holdings.flatMap((each) => changes.find(({ before }) => before === each)?.holding ?? (keepGone && gone.includes(each) ? [each] : []));
  const added = changes.flatMap(({ before, holding }) => (before ? [] : [holding]));
  return { ok: true, plan: { changes, gone, portfolio: { ...portfolio, holdings: [...kept, ...added] } } };
}
