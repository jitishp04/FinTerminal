// What you try in the Playground, as the browser keeps it. Pure.
import { ALGORITHMS } from "./algorithms";
import { createLocalStore } from "./localStore";
import { type Algorithm, COST, type Settings } from "./playground";
import { type Known, suggest } from "./suggest";
import type { Company } from "./types";

export interface Setup {
  stock: Company;
  /** The algorithm's id. */
  algorithm: string;
  /** What each buy and each sale costs, as a fraction. */
  cost: number;
  /** Each algorithm's own settings, by its id: switching keeps them. */
  settings: Record<string, Settings>;
}

/** The most a trade can be set to cost: past that, no algorithm that trades often has a chance. */
export const MAX_COST = 0.01;

const FIRST_STOCK: Company = { symbol: "SPY", name: "S&P 500 fund" };

export const setupStore = createLocalStore("finterminal.playground.v1");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const within = (value: unknown, min: number, max: number, start: number) => (typeof value === "number" && value >= min && value <= max ? value : start);

/** What was saved, with the start in place of anything missing or no longer possible. */
export function readSetup(raw: string | null): Setup {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    if (isRecord(parsed)) saved = parsed;
  } catch {
    // Not ours: the start.
  }
  const { stock } = saved;
  const known = isRecord(saved.settings) ? saved.settings : {};
  return {
    stock: isRecord(stock) && typeof stock.symbol === "string" ? { symbol: stock.symbol, ...(typeof stock.name === "string" && { name: stock.name }) } : FIRST_STOCK,
    algorithm: algorithmOf(saved.algorithm).id,
    cost: within(saved.cost, 0, MAX_COST, COST),
    settings: Object.fromEntries(
      ALGORITHMS.map(({ id, settings }) => {
        const own = known[id];
        return [id, Object.fromEntries(settings.map(({ id: each, min, max, start }) => [each, within(isRecord(own) ? own[each] : undefined, min, max, start)]))];
      }),
    ),
  };
}

export const algorithmOf = (id: unknown): Algorithm => ALGORITHMS.find((each) => each.id === id) ?? ALGORITHMS[0];

/** The stocks to offer for a text, best first. With nothing typed: yours. */
export function stocksFor(text: string, known: Known): Company[] {
  if (!text.trim()) return known.mine ?? [];
  const found = new Map<string, Company>();
  // The search's own order, in which a stock comes once for each of its pages.
  for (const { command, company } of suggest(text, undefined, known, 100)) {
    if (command.symbol && !found.has(command.symbol)) found.set(command.symbol, company ?? { symbol: command.symbol });
  }
  return [...found.values()].slice(0, 8);
}
