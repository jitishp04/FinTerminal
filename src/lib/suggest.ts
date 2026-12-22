import { formatCommand, isSymbol, parseCommand, takesArg, type Command } from "./commands";
import { FUNCTION_BY_CODE, FUNCTIONS, type FunctionDef } from "./functions";
import { PAGES, placeOf } from "./pages";
import type { Company } from "./types";

/** The companies search can name so far. */
export interface Known {
  /** Your holdings and your watchlist. */
  mine?: Company[];
  /** What Yahoo found for `query`, one of `companyQuery`'s. */
  found?: { query: string; companies: Company[] };
}

export interface Suggestion {
  command: Command;
  /** Whose page it is, where that's known. */
  company?: Company;
  /** What was typed could be a ticker, and that's all there is to go on. */
  guess?: true;
}

/** Something to open by its name: a function, or a tab that is one of its arguments (PORT RISK). */
interface Entry {
  fn: FunctionDef;
  arg?: string;
  phrases: string[];
}

const ENTRIES: Entry[] = [
  ...FUNCTIONS.map((fn): Entry => {
    const { page, tab } = placeOf(openFunction(fn));
    const titles = fn.symbol === "required" ? [tab.title] : [tab.title, `${page.title} ${tab.title}`, ...(tab.slug ? [] : [page.title])];
    return { fn, phrases: upper([fn.title, ...titles, ...fn.keywords]) };
  }),
  ...PAGES.flatMap((page) =>
    page.tabs.flatMap(({ title, fn, arg }) => (arg ? [{ fn: FUNCTION_BY_CODE.get(fn)!, arg, phrases: upper([title, `${page.title} ${title}`]) }] : [])),
  ),
];

// Every function that can take a symbol: AAPL GP, and AAPL N too.
const SYMBOL_FUNCTIONS = FUNCTIONS.filter((f) => f.symbol !== "none");

/** What a stock opens at when no page of it is named. */
const OVERVIEW = "GP";

/**
 * What to offer for the search's text, best first. `current` is what's on screen: a bare page reuses its symbol
 * ("trend" → KO's), and a bare stock keeps its page ("NKE" on KO's trend → NKE's trend).
 */
export function suggest(input: string, current?: Command, known: Known = {}, limit = 10): Suggestion[] {
  const text = tidy(input);
  if (!text) return [];

  const found: Suggestion[] = [];
  const guesses: Suggestion[] = [];
  const add = (command: Command, company = command.symbol === undefined ? undefined : named(command.symbol, known)) => {
    const key = formatCommand(command);
    if (!found.some((each) => formatCommand(each.command) === key)) found.push({ command, ...(company && { company }) });
  };
  /** A symbol nobody has confirmed: "MCD" while Yahoo is still being asked. It goes once Yahoo has others for it: "VOLVO" is a name. */
  const guess = (command: Command) => {
    if (command.symbol && named(command.symbol, known)) add(command);
    else if (known.found?.query !== command.symbol || !known.found?.companies.length) guesses.push({ command, guess: true });
  };

  // Exactly what was typed: "AAPL GP", "W GP", "ECO UNRATE".
  const exact = parseCommand(text);
  if (exact.ok) (exact.command.symbol === undefined ? add : guess)(exact.command);

  const tokens = text.split(" ");
  const opened = current?.symbol ? current.fn : OVERVIEW;
  const own = known.mine?.find(({ symbol }) => symbol === text);
  if (own && !exact.ok) add({ fn: opened, symbol: text, args: [] }, own);

  // The whole text names a page: "yield curve", "movers", "risk".
  const pages = pagesFor(text, current?.symbol);
  for (const { fn, arg } of pages) {
    if (arg) add({ fn: fn.code, args: [arg] });
    else {
      add(openFunction(fn, current?.symbol));
      // N for the symbol on screen, and N on its own.
      if (fn.symbol === "optional") add(openFunction(fn));
    }
  }

  // The whole text names a company: "coca-cola", "KO".
  for (const company of companiesFor(text, known)) add({ fn: opened, symbol: company.symbol, args: [] }, company);

  // A company and a page, either way round: "coca-cola buy zone", "chart KO", "economy UNRATE".
  for (const { name, page, first } of pages.length > 0 ? [] : splits(tokens)) {
    // Behind a company, the first letter of a page is enough: "KO b".
    const entries = matches(page, first ? 1 : 2);
    const stock = entries.filter(({ fn, arg }) => fn.symbol !== "none" && !arg);
    for (const company of stock.length > 0 ? companiesFor(name, known) : []) {
      for (const { fn } of stock) add({ fn: fn.code, symbol: company.symbol, args: [] }, company);
    }
    if (isSymbol(name)) for (const { fn } of stock) guess({ fn: fn.code, symbol: name, args: [] });
    for (const { fn, arg } of entries) if (!first && !arg && takesArg(fn, name)) guesses.push({ command: { fn: fn.code, args: [name] }, guess: true });
  }

  if (tokens.length === 1 && isSymbol(text) && !FUNCTION_BY_CODE.has(text)) {
    guess({ fn: opened, symbol: text, args: [] });
    // A ticker there is: the rest of its pages.
    if (named(text, known)) for (const fn of SYMBOL_FUNCTIONS) add({ fn: fn.code, symbol: text, args: [] });
  }

  for (const each of guesses) if (!found.some(({ command }) => formatCommand(command) === formatCommand(each.command))) found.push(each);
  return found.slice(0, limit);
}

/** What to ask Yahoo for: the text without the page at its end, so "coca-cola buy zone" asks for "COCA-COLA". Empty when no company can be meant. */
export function companyQuery(input: string): string {
  const text = tidy(input);
  const exact = parseCommand(text);
  // "W" is the watchlist first, but a ticker too. "PORT RISK" can only be a page.
  if (exact.ok && exact.command.symbol === undefined && text.includes(" ")) return "";
  if (matches(text, 2).length > 0) return text;
  const split = splits(text.split(" ")).find(({ page, first }) => first && matches(page, 2).some(({ fn, arg }) => fn.symbol !== "none" && !arg));
  return split?.name ?? text;
}

/** A function with nothing else typed. Symbol functions use `symbol`, or their example's; N goes without. */
export function openFunction(fn: FunctionDef, symbol?: string): Command {
  if (fn.symbol === "none" || (fn.symbol === "optional" && !symbol)) return { fn: fn.code, args: [] };
  return { fn: fn.code, symbol: symbol ?? fn.example.split(" ")[0], args: [] };
}

function upper(phrases: string[]) {
  return phrases.map((phrase) => phrase.toUpperCase());
}

const tidy = (input: string) => input.trim().toUpperCase().replace(/\s+/g, " ");

const everyone = ({ mine = [], found }: Known) => [...mine, ...(found?.companies ?? [])];

const named = (symbol: string, known: Known) => everyone(known).find((company) => company.symbol === symbol);

/** The companies `query` can mean, best first: the one with that symbol, yours, then Yahoo's. */
function companiesFor(query: string, known: Known): Company[] {
  const { mine = [], found } = known;
  const exact = named(query, known);
  const letters = words(query);
  // One letter starts half the names there are.
  const byName = ({ symbol, name = "" }: Company) =>
    query.length > 1 && letters.length > 0 && (symbol.startsWith(query) || letters.every((word) => words(name).some((each) => each.startsWith(word))));
  const theirs = found?.companies.filter((company) => found.query === query || byName(company)) ?? [];
  const all = [...(exact ? [exact] : []), ...mine.filter(byName), ...theirs];
  return all.filter(({ symbol }, i) => all.findIndex((each) => each.symbol === symbol) === i);
}

/** A name's words, however they're written: "McDonald's" → MCDONALDS, "Coca-Cola" → COCA, COLA, "Skånska" → SKANSKA. */
const words = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

/** Each way to cut the text into a company and a page, those with the longest page first. `first`: the company comes first. */
function splits(tokens: string[]): { name: string; page: string; first: boolean }[] {
  const cuts = tokens.slice(1).map((_, i) => i + 1);
  const join = (from: number, to?: number) => tokens.slice(from, to).join(" ");
  return [
    ...cuts.map((cut) => ({ name: join(0, cut), page: join(cut), first: true })),
    ...cuts.toReversed().map((cut) => ({ name: join(cut), page: join(0, cut), first: false })),
  ];
}

/** What the whole text can name. With no symbol on screen, a stock's page has only an example to show, so it goes behind its equals. */
function pagesFor(query: string, symbol: string | undefined): Entry[] {
  const example = ({ fn }: Entry) => fn.symbol === "required" && symbol === undefined;
  return [...scored(query, 2)].sort((a, b) => b.score - a.score || Number(example(a.entry)) - Number(example(b.entry))).map(({ entry }) => entry);
}

/** Entries whose code or phrases start with `query`, best match first. Words need `letters` to match, unless all of them does ("?"). */
const matches = (query: string, letters: number) => scored(query, letters).map(({ entry }) => entry);

function scored(query: string, letters: number) {
  return ENTRIES.map((entry) => ({ entry, score: score(entry, query, letters) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score);
}

function score({ fn, arg, phrases }: Entry, query: string, letters: number): number {
  if (!arg && fn.code === query) return 4;
  if (phrases.includes(query)) return 3;
  if (!arg && fn.code.startsWith(query)) return 2;
  return query.length >= letters && phrases.some((phrase) => phrase.startsWith(query) || phrase.split(" ").some((word) => word.startsWith(query))) ? 1 : 0;
}
