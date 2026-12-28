// The Signals tab's list and rule as the server keeps them, in signals.json in the data folder, so Home and every browser
// use the same ones. Server code only.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError } from "./api";
import { dataDir, writeData } from "./dataDir";
import { readSettings } from "./playground";
import { readCost } from "./playgroundSetup";
import { EMPTY_LIST, RULE, RULE_START, type SignalList } from "./ruleSignals";
import { checkSymbols } from "./watchlistFile";

const FILE = "signals.json";

/** A list and a rule to save or check, or a 400 saying what's wrong with them. A setting it can't have goes back to its start. */
export function checkSignalList(value: unknown): SignalList {
  if (typeof value !== "object" || value === null) throw new ApiError(400, 'Send the list as { "symbols": ["KO", "PEP"], "rule": { "days": 50 }, "cost": 0.001 }.');
  const { symbols, rule, cost } = value as Record<string, unknown>;
  return { symbols: checkSymbols(symbols), rule: readSettings(RULE, rule, RULE_START), cost: readCost(cost) };
}

/** What's saved, or an empty list with the rule at its start. */
export async function readSignalList(): Promise<SignalList> {
  let raw: string;
  try {
    raw = await readFile(join(dataDir(), FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return EMPTY_LIST;
    throw error;
  }
  try {
    return checkSignalList(JSON.parse(raw));
  } catch {
    throw new ApiError(500, `${FILE} in ${dataDir()} can't be read. Mend it, or delete it to start again.`);
  }
}

export async function writeSignalList(list: SignalList): Promise<SignalList> {
  await writeData(FILE, `${JSON.stringify(list, null, 2)}\n`);
  return list;
}
