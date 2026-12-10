// The watchlist as the server keeps it, in watchlist.json in the data folder, so the W panel, every browser and Claude
// (through MCP) read the same list. Server code only.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError, respond } from "./api";
import { isSymbol } from "./commands";
import { dataDir } from "./dataDir";
import { isLocalOrigin } from "./mcp";
import { MAX_QUOTE_SYMBOLS } from "./types";
import { DEFAULT_WATCHLIST, parseWatchlist } from "./watchlist";

export interface SavedWatchlist {
  symbols: string[];
  /** False until the list is first saved here: the panel then moves over the list its browser kept. */
  saved: boolean;
}

const fileOf = () => join(dataDir(), "watchlist.json");

/** The saved list, or the default if none is saved yet. */
export async function readWatchlist(): Promise<SavedWatchlist> {
  let raw: string;
  try {
    raw = await readFile(fileOf(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { symbols: DEFAULT_WATCHLIST, saved: false };
    throw error;
  }
  return { symbols: parseWatchlist(raw), saved: true };
}

/** A list to save, upper-cased and without repeats, or a 400 saying what's wrong with it. */
export function checkSymbols(value: unknown): string[] {
  if (!Array.isArray(value)) throw new ApiError(400, 'Send the list as { "symbols": ["AAPL", "MSFT"] }.');
  const symbols = value.map((each) => (typeof each === "string" ? each.trim().toUpperCase() : ""));
  const bad = symbols.findIndex((symbol) => !isSymbol(symbol));
  if (bad >= 0) throw new ApiError(400, `Invalid symbol: ${String(value[bad])}`);
  const unique = [...new Set(symbols)];
  if (unique.length > MAX_QUOTE_SYMBOLS) throw new ApiError(400, `A watchlist holds at most ${MAX_QUOTE_SYMBOLS} symbols.`);
  return unique;
}

/** Saves the list whole: written beside the old one, then swapped in, so a failed write never leaves half a list. */
export async function writeWatchlist(symbols: string[]): Promise<SavedWatchlist> {
  const file = fileOf();
  try {
    await mkdir(dataDir(), { recursive: true });
    await writeFile(`${file}.tmp`, `${JSON.stringify(symbols)}\n`);
    await rename(`${file}.tmp`, file);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new ApiError(500, `Can't write to ${dataDir()}${code ? ` (${code})` : ""}.`);
  }
  return { symbols, saved: true };
}

/** Answers GET and PUT /api/watchlist, from this PC only: other sites, and pages on another port, get 403. */
export async function serveWatchlist(request: Request): Promise<Response> {
  if (!isLocalOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "Only FinTerminal on this PC may use the watchlist." }, { status: 403 });
  }
  if (request.method === "GET") return respond(readWatchlist);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: 'Send JSON: { "symbols": ["AAPL"] }' }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => undefined);
  return respond(async () => writeWatchlist(checkSymbols(typeof body === "object" && body !== null && "symbols" in body ? body.symbols : undefined)));
}
