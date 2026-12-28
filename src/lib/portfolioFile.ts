// The portfolio as the server keeps it: portfolio/YYYY-MM-DD.json in the data folder, one file for each day it
// changed, the newest being the portfolio as it stands. Never in the repo. Server code only.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError, respond } from "./api";
import { localDate } from "./changes";
import { isSymbol } from "./commands";
import { dataDir, writeData } from "./dataDir";
import { isLocalOrigin } from "./mcp";
import { type Cash, EMPTY_PORTFOLIO, type Holding, isCurrency, type Portfolio, type Rules } from "./portfolio";
import type { SavedDay } from "./performance";
import { tooMuch } from "./targets";
import { MAX_QUOTE_SYMBOLS } from "./types";

const FOLDER = "portfolio";
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const isShare = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;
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
  const { isin, own } = value;
  if (isin !== undefined && !(typeof isin === "string" && /^[A-Z0-9]{12}$/.test(isin))) throw bad(`${symbol}'s isin must be 12 letters and digits, or left out.`);
  if (own !== undefined && !(isObject(own) && isAmount(own.price) && typeof own.currency === "string" && isCurrency(own.currency) && typeof own.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(own.date))) {
    throw bad(`${symbol}'s own price must be a price above 0, a currency and a date, or left out.`);
  }
  if (value.target !== undefined && !isShare(value.target)) throw bad(`${symbol}'s target must be from 0 to 1, or left out: 0.1 is 10%.`);
  return {
    symbol,
    shares: value.shares,
    ...(value.cost !== undefined && { cost: value.cost }),
    ...(paid !== undefined && { paid: { currency: paid.currency as string, cost: paid.cost as number } }),
    ...(isin !== undefined && { isin }),
    ...(own !== undefined && { own: { ...(typeof own.name === "string" && { name: own.name }), price: own.price as number, currency: own.currency as string, date: own.date as string } }),
    ...(value.target !== undefined && { target: value.target }),
  };
}

function checkRules(value: unknown): Rules {
  const limits = (given: unknown, isName: (name: string) => boolean) => {
    if (!isObject(given) || !Object.entries(given).every(([name, limit]) => isName(name) && isShare(limit))) throw bad('Limits must be from 0 to 1 by name, e.g. { "Technology": 0.35 }.');
    return given as Record<string, number>;
  };
  if (!isObject(value) || !isShare(value.margin)) throw bad('The rules must be { "margin": 0.02, "sectors": {}, "currencies": {} }.');
  return { margin: value.margin, sectors: limits(value.sectors, (name) => /^[A-Za-z ]{1,40}$/.test(name)), currencies: limits(value.currencies, isCurrency) };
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
  const over = tooMuch(holdings);
  if (over) throw bad(over);
  return { base: value.base, holdings, cash, ...(value.rules !== undefined && { rules: checkRules(value.rules) }) };
}

/** The files of the days it changed, oldest first. */
async function dayFiles(): Promise<string[]> {
  try {
    return (await readdir(join(dataDir(), FOLDER))).filter((name) => DAY_FILE.test(name)).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/** The portfolio as last saved, or an empty one. A file that can't be read is an error: an older one would pass for today's. */
export async function readPortfolio(): Promise<Portfolio> {
  const newest = (await dayFiles()).at(-1);
  return newest ? readDay(newest) : EMPTY_PORTFOLIO;
}

/** The portfolio as it stood after each day it changed, oldest first. */
export async function readSavedDays(): Promise<SavedDay[]> {
  return Promise.all((await dayFiles()).map(async (name) => ({ date: name.slice(0, 10), portfolio: await readDay(name) })));
}

async function readDay(name: string): Promise<Portfolio> {
  const file = join(dataDir(), FOLDER, name);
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

/**
 * Answers a request about the portfolio with `work`, from this PC only: other sites, and pages on another port, get 403.
 * `work` gets the body of a PUT or POST, which has to be JSON.
 */
export async function serveLocal(request: Request, work: (body: unknown) => Promise<unknown>, what = "your portfolio"): Promise<Response> {
  if (!isLocalOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: `Only FinTerminal on this PC may use ${what}.` }, { status: 403 });
  }
  if (request.method === "GET") return respond(() => work(undefined));
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send JSON." }, { status: 415 });
  const body: unknown = await request.json().catch(() => undefined);
  return respond(() => work(body));
}

/** Answers GET and PUT /api/portfolio. */
export const servePortfolio = (request: Request) => serveLocal(request, async (body) => (request.method === "GET" ? readPortfolio() : writePortfolio(checkPortfolio(body))));
