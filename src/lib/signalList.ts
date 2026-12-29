// The Signals tab's list and rule, and the trades you've logged there, as the server keeps them: signals.json and
// signal-trades.json in the data folder, so Home and every browser use the same ones. Server code only.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError } from "./api";
import { isSymbol } from "./commands";
import { dataDir, writeData } from "./dataDir";
import { readSettings } from "./playground";
import { readCost } from "./playgroundSetup";
import { EMPTY_LIST, RULE, RULE_START, type SignalList } from "./ruleSignals";
import { MARKETS } from "./signalFinder";
import { isOpen, type LoggedTrade, MOST_COST } from "./signalTrades";
import { MAX_QUOTE_SYMBOLS } from "./types";
import { checkSymbols } from "./watchlistFile";

const FILE = "signals.json";
const TRADES = "signal-trades.json";

/** A list and a rule to save or check, or a 400 saying what's wrong with them. A setting it can't have goes back to its start. */
export function checkSignalList(value: unknown): SignalList {
  if (typeof value !== "object" || value === null) throw new ApiError(400, 'Send the list as { "symbols": ["KO", "PEP"], "rule": { "days": 50 }, "cost": 0.001 }.');
  const { symbols, markets, rule, cost, swedishCost, places } = value as Record<string, unknown>;
  const fits = Number.isInteger(places) && (places as number) >= 1 && (places as number) <= MAX_QUOTE_SYMBOLS;
  return {
    symbols: checkSymbols(symbols),
    markets: Array.isArray(markets) ? MARKETS.flatMap(({ id }) => (markets.includes(id) ? [id] : [])) : EMPTY_LIST.markets,
    rule: readSettings(RULE, rule, RULE_START),
    cost: readCost(cost),
    // A list saved before Stockholm had its own.
    swedishCost: readCost(swedishCost ?? cost),
    places: fits ? (places as number) : EMPTY_LIST.places,
  };
}

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isPrice = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

function checkTrade(value: unknown): LoggedTrade {
  const { symbol, name, bought, price, cost, sold, soldFor } = (value ?? {}) as Record<string, unknown>;
  if (typeof symbol !== "string" || !isSymbol(symbol) || !isDay(bought) || !isPrice(price)) throw new ApiError(400, 'Send each trade as { "symbol": "KO", "bought": "2026-12-28", "price": 90.5, "cost": 0.001 }.');
  if (sold === undefined ? soldFor !== undefined : !isDay(sold) || sold < bought || !isPrice(soldFor)) throw new ApiError(400, `${symbol}'s sale needs a day, from the one you bought on, and a price.`);
  if (typeof cost !== "number" || !(cost >= 0 && cost <= MOST_COST)) throw new ApiError(400, `${symbol}'s cost has to be a fraction from 0 to ${MOST_COST}.`);
  return { symbol, ...(typeof name === "string" && { name }), bought, price, cost, ...(sold !== undefined && { sold: sold as string, soldFor: soldFor as number }) };
}

/** The trades to save or check, oldest logged first, or a 400 saying what's wrong with them. */
export function checkTrades(value: unknown): LoggedTrade[] {
  if (!Array.isArray(value)) throw new ApiError(400, "Send the trades as a list.");
  const trades = value.map(checkTrade);
  const open = trades.filter(isOpen).map(({ symbol }) => symbol);
  if (new Set(open).size < open.length) throw new ApiError(400, "A stock can be bought once until it's sold.");
  if (open.length > MAX_QUOTE_SYMBOLS) throw new ApiError(400, `You can own at most ${MAX_QUOTE_SYMBOLS} stocks here at once.`);
  return trades;
}

/** What a file holds, or `empty` before there is one. One that can't be read is left as it is. */
async function readKept<T>(file: string, check: (value: unknown) => T, empty: T): Promise<T> {
  let raw: string;
  try {
    raw = await readFile(join(dataDir(), file), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty;
    throw error;
  }
  try {
    return check(JSON.parse(raw));
  } catch {
    throw new ApiError(500, `${file} in ${dataDir()} can't be read. Mend it, or delete it to start again.`);
  }
}

/** What's saved, or an empty list with the rule at its start. */
export const readSignalList = () => readKept(FILE, checkSignalList, EMPTY_LIST);

export const readTrades = () => readKept<LoggedTrade[]>(TRADES, checkTrades, []);

export async function writeTrades(trades: LoggedTrade[]): Promise<LoggedTrade[]> {
  await writeData(TRADES, `${JSON.stringify(trades, null, 2)}\n`);
  return trades;
}

export async function writeSignalList(list: SignalList): Promise<SignalList> {
  await writeData(FILE, `${JSON.stringify(list, null, 2)}\n`);
  return list;
}
