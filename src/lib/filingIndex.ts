// The watched companies' filings, kept ready to search in the data folder: filings/sec-AAPL.json holds a year of Apple's
// 10-Ks, 10-Qs and 8-Ks as passages. The watchlist's report brings them up to date, and search_filings reads them, so a
// search needs no network. Server code only.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError } from "./api";
import { dataDir, writeData } from "./dataDir";
import { baseForm } from "./filings";
import { type Passage, readFiling } from "./filingText";
import * as sec from "./providers/sec";
import { best, entryDoc, type Entry } from "./search";

/** The forms worth reading for what changed: annual and quarterly reports, and current reports of events. */
export const NEWS_FORMS = ["10-K", "10-Q", "8-K"];
/** A year, and a month more so that there's always a 10-K: they're filed up to a few weeks over a year apart. */
const KEEP_DAYS = 396;
/** Raise it when filingText.ts splits filings differently, so that each is read again. */
const VERSION = 2;

interface IndexedFiling {
  form: string;
  filed: string;
  url: string;
  passages: Passage[];
}

interface CompanyFile {
  version: number;
  symbol: string;
  name: string;
  /** Newest first. */
  filings: IndexedFiling[];
}

// The prefix is for Windows, which keeps names like CON.json for itself: CON is a ticker.
const pathOf = (symbol: string) => join("filings", `sec-${symbol}.json`);

/** A company's indexed filings, or undefined if there are none, or they were split by older code. */
async function readCompany(symbol: string): Promise<CompanyFile | undefined> {
  try {
    const file: CompanyFile = JSON.parse(await readFile(join(dataDir(), pathOf(symbol)), "utf8"));
    return file.version === VERSION ? file : undefined;
  } catch {
    // Missing or damaged: the next update writes it again.
    return undefined;
  }
}

/** Fetches the filings since `since` that aren't indexed yet, and drops the older ones. One that fails is left for next time. */
async function updateCompany(symbol: string, since: string): Promise<void> {
  const { name, filings } = await sec.filings(symbol, NEWS_FORMS);
  const before = (await readCompany(symbol))?.filings ?? [];
  const known = new Map(before.map((filing) => [filing.url, filing]));
  const kept: IndexedFiling[] = [];
  for (const { form, filed, url } of filings.filter((filing) => filing.filed >= since)) {
    try {
      kept.push(known.get(url) ?? { form, filed, url, passages: await readFiling({ form, url }, sec.document) });
    } catch (error) {
      console.error(`Couldn't index ${symbol}'s ${form} of ${filed}:`, error);
    }
  }
  if (kept.length === before.length && kept.every(({ url }) => known.has(url))) return;
  await writeData(pathOf(symbol), `${JSON.stringify({ version: VERSION, symbol, name, filings: kept } satisfies CompanyFile)}\n`);
}

let updating: Promise<void> = Promise.resolve();

/**
 * Brings the index up to date for `symbols`, a company at a time, after any update already running. A symbol EDGAR
 * doesn't cover, such as a fund or a Swedish share, is passed over, and one that fails doesn't stop the rest.
 */
export function updateIndex(symbols: string[], now = new Date()): Promise<void> {
  const since = new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  updating = updating.then(async () => {
    for (const symbol of symbols) {
      await updateCompany(symbol, since).catch((error) => {
        if (!(error instanceof ApiError && error.status === 404)) console.error(`Couldn't index ${symbol}'s filings:`, error);
      });
    }
  });
  return updating;
}

/** How many passages a search returns: the top 5 is what `npm run eval:retrieval` scores. */
const RESULTS = 5;

/**
 * The passages of `symbols`' filings that best match `query`, from `forms` alone, or from one `filing`, by its link, if
 * given. With no query, the passages it begins with. Waits for an update that's running.
 */
export async function searchFilings(query: string | undefined, symbols: string[], { forms = NEWS_FORMS, filing }: { forms?: string[]; filing?: string } = {}) {
  await updating;
  const entries: Entry[] = [];
  const docs = [];
  const notIndexed: string[] = [];
  let searched = 0;
  // One at a time, so a long watchlist doesn't hold up the server's other work.
  for (const symbol of symbols) {
    const company = await readCompany(symbol);
    if (!company) {
      notIndexed.push(symbol);
      continue;
    }
    for (const { form, filed, passages } of company.filings.filter((each) => forms.includes(baseForm(each.form)) && (!filing || each.url === filing))) {
      searched += 1;
      for (const passage of passages) {
        const entry = { symbol, name: company.name, form, filed, ...passage };
        entries.push(entry);
        docs.push(entryDoc(entry));
      }
    }
  }
  return { searched, notIndexed, passages: query === undefined ? entries.slice(0, RESULTS) : best(entries, docs, query, RESULTS) };
}
