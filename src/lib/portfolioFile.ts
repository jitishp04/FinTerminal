// The portfolio as the server keeps it: portfolio/YYYY-MM-DD.json in the data folder, one file for each day it
// changed, the newest being the portfolio as it stands. Never in the repo. Server code only.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError, respond } from "./api";
import { localDate } from "./changes";
import { isSymbol } from "./commands";
import { dataDir, writeData } from "./dataDir";
import { isLocalOrigin } from "./mcp";
import { type Cash, EMPTY_PORTFOLIO, type Holding, isCurrency, type Portfolio } from "./portfolio";
import { MAX_QUOTE_SYMBOLS } from "./types";

const FOLDER = "portfolio";
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const bad = (message: string) => new ApiError(400, message);

function checkHolding(value: unknown): Holding {
  if (!isObject(value) || typeof value.symbol !== "string") throw bad('Each holding needs a symbol, e.g. { "symbol": "AAPL", "shares": 10 }.');
  const symbol = value.symbol.trim().toUpperCase();
  if (!isSymbol(symbol)) throw bad(`Invalid symbol: ${value.symbol}`);
  if (!isAmount(value.shares)) throw bad(`${symbol}'s shares must be a number above 0.`);
  if (value.cost !== undefined && !isAmount(value.cost)) throw bad(`${symbol}'s cost must be a number above 0, or left out.`);
  const { paid } = value;
  if (paid !== undefined && !(isObject(paid) && typeof paid.currency === "string" && isCurrency(paid.currency) && isAmount(paid.cost))) {
    throw bad(`${symbol}'s paid must be a currency and a cost above 0, e.g. { "currency": "SEK", "cost": 100 }, or left out.`);
  }
  return { symbol, shares: value.shares, ...(value.cost !== undefined && { cost: value.cost }), ...(paid !== undefined && { paid: { currency: paid.currency as string, cost: paid.cost as number } }) };
}

function checkCash(value: unknown): Cash {
  if (!isObject(value) || typeof value.currency !== "string" || !isCurrency(value.currency)) throw bad('Cash needs a currency\'s three letters, e.g. { "currency": "SEK", "amount": 100 }.');
  if (!isAmount(value.amount)) throw bad(`The amount of ${value.currency} must be a number above 0.`);
  return { currency: value.currency, amount: value.amount };
}

function repeated(names: string[]): string | undefined {
  return names.find((name, i) => names.indexOf(name) !== i);
}

/** A portfolio to save, with nothing in it but what a portfolio has, or a 400 saying what's wrong. */
export function checkPortfolio(value: unknown): Portfolio {
  if (!isObject(value) || !Array.isArray(value.holdings) || !Array.isArray(value.cash)) throw bad('Send the portfolio as { "base": "SEK", "holdings": [], "cash": [] }.');
  if (typeof value.base !== "string" || !isCurrency(value.base)) throw bad("The base currency must be three letters, e.g. SEK.");
  const holdings = value.holdings.map(checkHolding);
  const cash = value.cash.map(checkCash);
  const twice = repeated(holdings.map(({ symbol }) => symbol)) ?? repeated(cash.map(({ currency }) => currency));
  if (twice) throw bad(`${twice} is in the portfolio twice.`);
  if (holdings.length > MAX_QUOTE_SYMBOLS) throw bad(`A portfolio holds at most ${MAX_QUOTE_SYMBOLS} symbols.`);
  return { base: value.base, holdings, cash };
}

/** The portfolio as last saved, or an empty one. A file that can't be read is an error: an older one would pass for today's. */
export async function readPortfolio(): Promise<Portfolio> {
  let names: string[];
  try {
    names = await readdir(join(dataDir(), FOLDER));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return EMPTY_PORTFOLIO;
    throw error;
  }
  const newest = names.filter((name) => DAY_FILE.test(name)).sort().at(-1);
  if (!newest) return EMPTY_PORTFOLIO;
  const file = join(dataDir(), FOLDER, newest);
  try {
    return checkPortfolio(JSON.parse(await readFile(file, "utf8")));
  } catch (error) {
    throw new ApiError(500, `Can't read ${file}${error instanceof ApiError ? `: ${error.message}` : "."}`);
  }
}

/** Saves the portfolio whole, over any saved earlier the same day. */
export async function writePortfolio(portfolio: Portfolio, now = new Date()): Promise<Portfolio> {
  await writeData(join(FOLDER, `${localDate(now)}.json`), `${JSON.stringify(portfolio, null, 1)}\n`);
  return portfolio;
}

/** Answers GET and PUT /api/portfolio, from this PC only: other sites, and pages on another port, get 403. */
export async function servePortfolio(request: Request): Promise<Response> {
  if (!isLocalOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "Only FinTerminal on this PC may use your portfolio." }, { status: 403 });
  }
  if (request.method === "GET") return respond(readPortfolio);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: 'Send JSON: { "base": "SEK", "holdings": [], "cash": [] }' }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => undefined);
  return respond(async () => writePortfolio(checkPortfolio(body)));
}
