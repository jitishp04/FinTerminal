// Does search_filings find the right passage? It splits and searches a pinned year of six companies' filings with the
// app's own code (src/lib/filingText.ts, search.ts), asks the questions in retrieval-questions.mjs, whose right passages
// are known, and scores how often one is in the top 5 (recall@5) and how high it comes (MRR: the mean of 1 / its place).
//   npm run eval:retrieval                  the scores, against the saved ones; fails if fewer answers are found
//   npm run eval:retrieval -- --questions   and each question's place
//   npm run eval:retrieval -- --save        saves the scores as the ones to beat
// It needs no model and no server: the filings (about 115 MB) download once from EDGAR into .cache/filings (gitignored),
// with SEC_USER_AGENT from .env.local. The same code always scores the same, so any change comes from the code. After
// changing the splitting or the search, tune on the first three companies and judge on the held-out ones.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { setting } from "../scripts/brief.mjs";
import { readFiling } from "../src/lib/filingText.ts";
import { best, entryDoc } from "../src/lib/search.ts";
import { HELD_OUT, QUESTIONS } from "./retrieval-questions.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url));

/** A document's HTML, from .cache/filings or EDGAR: one at a time, and at most about eight a second. */
async function download(url) {
  const file = join(REPO, ".cache", "filings", url.split("/").slice(-2).join("_"));
  try {
    return await readFile(file, "utf8");
  } catch {
    // Not fetched yet.
  }
  const agent = setting("SEC_USER_AGENT", await readFile(join(REPO, ".env.local"), "utf8").catch(() => ""));
  if (!agent) throw new Error("SEC_USER_AGENT isn't set. Add your name and email to .env.local: see .env.example.");
  await new Promise((resolve) => setTimeout(resolve, 120));
  const response = await fetch(url, { headers: { "User-Agent": agent } });
  if (!response.ok) throw new Error(`The SEC answered ${response.status} for ${url}`);
  const html = await response.text();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  return html;
}

/** Every passage of the pinned filings, read as the app reads them. */
export async function corpus() {
  const filings = JSON.parse(await readFile(new URL("retrieval-filings.json", import.meta.url), "utf8"));
  const entries = [];
  for (const filing of filings) for (const passage of await readFiling(filing, download)) entries.push({ ...filing, ...passage });
  return entries;
}

/** How far down the results to look for a right passage. */
const DEPTH = 100;

/** Where each question's first right passage comes, from 1, or null: asked as Claude would search for it, and as put. */
export function places(entries, questions) {
  const companies = new Map();
  for (const entry of entries) companies.set(entry.symbol, [...(companies.get(entry.symbol) ?? []), entry]);
  const docs = new Map([...companies].map(([symbol, own]) => [symbol, own.map(entryDoc)]));
  return questions.map(({ id, symbol, question, query, answer }) => {
    const own = companies.get(symbol) ?? [];
    if (!own.some(({ text }) => answer.test(text))) throw new Error(`No passage answers ${id}: its answer isn't in ${symbol}'s filings.`);
    const place = (asked) => best(own, docs.get(symbol), asked, DEPTH).findIndex(({ text }) => answer.test(text)) + 1 || null;
    return { id, symbol, query: place(query), question: place(question) };
  });
}

/** recall@5 and MRR of `found`, places' answer, for "query" or "question". */
export function score(found, asked) {
  const hits = found.filter((each) => each[asked] !== null && each[asked] <= 5).length;
  return { hits, n: found.length, mrr: found.reduce((sum, each) => sum + (each[asked] === null ? 0 : 1 / each[asked]), 0) / found.length };
}

/** The questions, asked as Claude would, that `now` finds in the top 5 and `before` didn't, and the other way round. */
export function against(before, now) {
  const top = (found) => new Set(found.filter(({ query }) => query !== null && query <= 5).map(({ id }) => id));
  const [was, is] = [top(before), top(now)];
  const asked = new Set(before.map(({ id }) => id));
  return { gained: [...is].filter((id) => asked.has(id) && !was.has(id)), lost: [...was].filter((id) => !is.has(id)) };
}

const BASELINE = new URL("retrieval-baseline.json", import.meta.url);

async function main() {
  const { values } = parseArgs({ options: { questions: { type: "boolean" }, save: { type: "boolean" } } });
  const entries = await corpus();
  const started = performance.now();
  const found = places(entries, QUESTIONS);
  console.log(`${entries.length} passages, ${QUESTIONS.length} questions, ${((performance.now() - started) / 1000).toFixed(1)} s`);

  const sets = { "tuned on": ({ symbol }) => !HELD_OUT.includes(symbol), "held out": ({ symbol }) => HELD_OUT.includes(symbol), all: () => true };
  const show = ({ hits, n, mrr }) => `${hits}/${n} (${Math.round((100 * hits) / n)}%), MRR ${mrr.toFixed(3)}`;
  console.table(Object.fromEntries(Object.entries(sets).map(([name, of]) => [name, { "Claude's query": show(score(found.filter(of), "query")), "the question as put": show(score(found.filter(of), "question")) }])));
  if (values.questions) console.table(found);

  if (values.save) {
    await writeFile(BASELINE, `[\n${found.map((each) => `  ${JSON.stringify(each)}`).join(",\n")}\n]\n`);
    console.log("Saved as the scores to beat.");
    return;
  }
  const saved = await readFile(BASELINE, "utf8").catch(() => undefined);
  if (!saved) return console.log("No saved scores to compare with: --save keeps these.");
  const { gained, lost } = against(JSON.parse(saved), found);
  console.log(`Against the saved scores: ${gained.length} more found${gained.length ? ` (${gained.join(", ")})` : ""}, ${lost.length} lost${lost.length ? ` (${lost.join(", ")})` : ""}.`);
  if (lost.length > gained.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
