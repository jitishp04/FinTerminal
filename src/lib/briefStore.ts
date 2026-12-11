// Each day's watchlist table, kept as briefs/YYYY-MM-DD.json in the data folder, so the next day's report can say what
// changed. A file holds the day's rows and nothing else. Server code only.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DayRow } from "./changes";
import { dataDir, writeData } from "./dataDir";

const FOLDER = "briefs";
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

/** Saves `date`'s rows, replacing any saved earlier that day. */
export const saveDay = (date: string, rows: unknown[]) => writeData(join(FOLDER, `${date}.json`), `${JSON.stringify({ date, rows }, null, 1)}\n`);

const isRow = (row: unknown): row is DayRow =>
  typeof row === "object" && row !== null && "symbol" in row && typeof row.symbol === "string" && "thesis" in row && "dca" in row;

/** The last day saved before `date`, however many days back, skipping a file that can't be read; undefined if none. */
export async function lastDayBefore(date: string): Promise<{ date: string; rows: DayRow[] } | undefined> {
  let names: string[];
  try {
    names = await readdir(join(dataDir(), FOLDER));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const days = names.flatMap((name) => DAY_FILE.exec(name)?.[1] ?? []).filter((day) => day < date);
  for (const day of days.sort().reverse()) {
    try {
      const data: unknown = JSON.parse(await readFile(join(dataDir(), FOLDER, `${day}.json`), "utf8"));
      if (typeof data === "object" && data !== null && "rows" in data && Array.isArray(data.rows)) return { date: day, rows: data.rows.filter(isRow) };
    } catch {
      // Damaged: the day before it will do.
    }
  }
  return undefined;
}
