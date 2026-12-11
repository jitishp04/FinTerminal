// Each day's watchlist table, kept as briefs/YYYY-MM-DD.json in the data folder, so the next day's report can say what
// changed, and the brief Claude writes from it, as briefs/YYYY-MM-DD.md. A table's file holds the day's rows and
// nothing else. Server code only.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError, respond } from "./api";
import type { DayRow } from "./changes";
import { dataDir, writeData } from "./dataDir";
import { isLocalOrigin } from "./mcp";

const FOLDER = "briefs";
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;
const BRIEF_FILE = /^(\d{4}-\d{2}-\d{2})\.md$/;

/** Saves `date`'s rows, replacing any saved earlier that day. */
export const saveDay = (date: string, rows: unknown[]) => writeData(join(FOLDER, `${date}.json`), `${JSON.stringify({ date, rows }, null, 1)}\n`);

const isRow = (row: unknown): row is DayRow =>
  typeof row === "object" && row !== null && "symbol" in row && typeof row.symbol === "string" && "thesis" in row && "dca" in row;

/** The days whose file matches `pattern`, newest first; none if the folder isn't there yet. */
async function days(pattern: RegExp): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(join(dataDir(), FOLDER));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names.flatMap((name) => pattern.exec(name)?.[1] ?? []).sort().reverse();
}

/** `date`'s rows, or undefined if its file is missing or damaged. */
async function readDay(date: string): Promise<DayRow[] | undefined> {
  try {
    const data: unknown = JSON.parse(await readFile(join(dataDir(), FOLDER, `${date}.json`), "utf8"));
    if (typeof data === "object" && data !== null && "rows" in data && Array.isArray(data.rows)) return data.rows.filter(isRow);
  } catch {
    // Missing or damaged.
  }
  return undefined;
}

/** The last day saved before `date`, however many days back, skipping a file that can't be read; undefined if none. */
export async function lastDayBefore(date: string): Promise<{ date: string; rows: DayRow[] } | undefined> {
  for (const day of (await days(DAY_FILE)).filter((day) => day < date)) {
    const rows = await readDay(day);
    if (rows) return { date: day, rows };
  }
  return undefined;
}

/** What BRIEF shows: a day's brief, every day with one (newest first), and the symbols in that day's table. */
export interface BriefDay {
  dates: string[];
  /** null when there's no brief yet. */
  date: string | null;
  text: string | null;
  symbols: string[];
}

/** The brief for `date`, or the latest one. */
export async function readBrief(date?: string): Promise<BriefDay> {
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(400, `?date= takes a day as YYYY-MM-DD, not ${date}.`);
  const dates = await days(BRIEF_FILE);
  const day = date ?? dates[0];
  if (day === undefined) return { dates, date: null, text: null, symbols: [] };
  if (!dates.includes(day)) throw new ApiError(404, `There's no brief for ${day}.`);
  const text = await readFile(join(dataDir(), FOLDER, `${day}.md`), "utf8");
  return { dates, date: day, text, symbols: (await readDay(day))?.map((row) => row.symbol) ?? [] };
}

/** Answers GET /api/brief, from this PC only: the briefs hold your positions. */
export async function serveBrief(request: Request): Promise<Response> {
  if (!isLocalOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "Only FinTerminal on this PC may read your briefs." }, { status: 403 });
  }
  return respond(() => readBrief(new URL(request.url).searchParams.get("date") ?? undefined));
}
