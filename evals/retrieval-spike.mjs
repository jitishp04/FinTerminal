// A spike for the brief's filing search (#137): does searching SEC filings find the right passage? It splits six filings
// into passages within each Item, asks the questions in retrieval-questions.mjs, whose right passages are known, and
// scores each way of searching: keywords (BM25), meaning (embeddings), and both merged (reciprocal rank fusion).
// Nothing in the app uses it: it decides what Task 8 (#138) builds.
//   node evals/retrieval-spike.mjs --sections          what each filing split into
//   node evals/retrieval-spike.mjs                     keyword search's scores, for each passage size
//   node evals/retrieval-spike.mjs --questions         and each question's rank
// Filings download once into .cache/filings (gitignored), with SEC_USER_AGENT from .env.local, as the SEC asks.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { setting } from "../scripts/brief.mjs";
import { FILINGS, QUESTIONS } from "./retrieval-questions.mjs";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** A filing's HTML as text, a line a paragraph or table row, with plain quotes and spaces so phrases can be matched. */
export function filingText(html) {
  return html
    .replace(/<(ix:header|head|style|script)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(td|th)>/gi, " ")
    .replace(/<br\b[^>]*>|<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    // Inline tags go without a space: filings often split one word across two spans.
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/g, (entity, name) => ENTITIES[name.toLowerCase()] ?? entity)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split("\n")
    .map((line) => line.replace(/[\s ​]+/g, " ").trim())
    .filter((line) => line && !/^\d+$/.test(line) && !/^table of contents$/i.test(line))
    .join("\n");
}

const PART = /^part\s+(i{1,3}|iv)\b/i;
const ITEM = /^item\s*(\d{1,2}[a-c]?)\b[.:\s]*(.*)$/i;
/** Longer than this, a line starting "Item 7" is a sentence, not a heading. */
const HEADING_MAX = 200;

/**
 * A filing's Items: { item, title, lines }, in order. An Item's number comes first in the table of contents too, so of
 * the sections with the same part and number the longest is the real one. A 10-Q numbers its Items again in Part II.
 */
export function sections(text) {
  const found = new Map();
  let part = "";
  let current;
  for (const line of text.split("\n")) {
    const heading = line.length <= HEADING_MAX;
    if (heading && PART.test(line)) part = line.match(PART)[1].toUpperCase();
    const match = heading && line.match(ITEM);
    if (match) {
      current = { item: `${part ? `Part ${part}, ` : ""}Item ${match[1].toUpperCase()}`, title: match[2].replace(/\s*\d+$/, ""), lines: [], size: 0 };
      const all = found.get(current.item) ?? [];
      found.set(current.item, [...all, current]);
    } else if (current) {
      current.lines.push(line);
      current.size += line.length;
    }
  }
  return [...found.values()].map((same) => same.reduce((longest, each) => (each.size > longest.size ? each : longest))).filter(({ size }) => size > 0);
}

/** About how many tokens an embedding model makes of `text`: four for every three words of English. */
export const tokens = (text) => Math.ceil((text.split(/\s+/).length * 4) / 3);

/** `lines` joined into passages of up to `size` tokens, never across an Item. A longer line is split at sentences. */
export function passages(lines, size) {
  const pieces = lines.flatMap((line) => (tokens(line) <= size ? [line] : line.split(/(?<=[.;:])\s+(?=[A-Z("])/)));
  const out = [];
  let passage = [];
  let length = 0;
  for (const piece of pieces) {
    const more = tokens(piece);
    if (length > 0 && length + more > size) {
      out.push(passage.join("\n"));
      passage = [];
      length = 0;
    }
    passage.push(piece);
    length += more;
  }
  if (length > 0) out.push(passage.join("\n"));
  return out;
}

const STOP = new Set("a an and are as at be been but by can could did do does for from had has have how if in into is it its may might much no not of on or our over so such than that the their them these they this those to was we were what when which who why will with would you your".split(" "));

/** The words keyword search matches on: lower case, with plurals folded ("sales" as "sale") and the commonest words out. */
export const words = (text) =>
  (text.toLowerCase().replace(/'s\b/g, "").match(/[a-z][a-z\d]*|\d+(?:[.,]\d+)*/g) ?? [])
    .filter((word) => !STOP.has(word))
    .map((word) => (word.length < 4 || /(ss|us|is)$/.test(word) ? word : word.replace(/ies$/, "y").replace(/s$/, "")));

/** Keyword search over `texts` (BM25 with its usual settings). Resolves a query to a score for each text. */
export function keywordIndex(texts, { k1 = 1.2, b = 0.75 } = {}) {
  const docs = texts.map((text) => {
    const counts = new Map();
    const all = words(text);
    for (const word of all) counts.set(word, (counts.get(word) ?? 0) + 1);
    return { counts, length: all.length };
  });
  const average = docs.reduce((sum, { length }) => sum + length, 0) / docs.length;
  const having = new Map();
  for (const { counts } of docs) for (const word of counts.keys()) having.set(word, (having.get(word) ?? 0) + 1);
  return (query) => {
    const terms = [...new Set(words(query))].filter((word) => having.has(word));
    return docs.map(({ counts, length }) =>
      terms.reduce((sum, word) => {
        const count = counts.get(word) ?? 0;
        const rarity = Math.log(1 + (docs.length - having.get(word) + 0.5) / (having.get(word) + 0.5));
        return sum + (rarity * count * (k1 + 1)) / (count + k1 * (1 - b + (b * length) / average));
      }, 0),
    );
  };
}

/** Indices by score, best first, keeping only those `allowed`. Ties keep their order, so a run always ranks the same. */
export const rank = (scores, allowed = () => true) =>
  scores
    .map((score, i) => ({ score, i }))
    .filter(({ i }) => allowed(i))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ i }) => i);

/** Rankings merged by reciprocal rank fusion: each gives its top `depth` 1 / (60 + place). */
export function fuse(rankings, depth = 50) {
  const scores = new Map();
  for (const ranking of rankings) ranking.slice(0, depth).forEach((i, place) => scores.set(i, (scores.get(i) ?? 0) + 1 / (61 + place)));
  return [...scores].sort(([i, a], [j, b]) => b - a || i - j).map(([i]) => i);
}

/** The place of the first right passage in a ranking, from 1, or Infinity. */
export const firstRight = (ranking, right) => ranking.findIndex((i) => right.has(i)) + 1 || Infinity;

/** How many questions had a right passage in the top 5, as a share (recall@5), and the mean of 1 / its place (MRR). */
export const score = (places) => ({
  found: places.filter((place) => place <= 5).length / places.length,
  mrr: places.reduce((sum, place) => sum + 1 / place, 0) / places.length,
});

const REPO = fileURLToPath(new URL("..", import.meta.url));

/** A filing's HTML, from .cache/filings or EDGAR: one at a time, so well within its ten requests a second. */
async function download(url) {
  const file = join(REPO, ".cache", "filings", basename(url));
  try {
    return await readFile(file, "utf8");
  } catch {
    // Not fetched yet.
  }
  const agent = setting("SEC_USER_AGENT", await readFile(join(REPO, ".env.local"), "utf8").catch(() => ""));
  if (!agent) throw new Error("SEC_USER_AGENT isn't set. Add your name and email to .env.local: see .env.example.");
  const response = await fetch(url, { headers: { "User-Agent": agent } });
  if (!response.ok) throw new Error(`The SEC answered ${response.status} for ${url}`);
  const html = await response.text();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  return html;
}

async function main() {
  const { values } = parseArgs({ options: { sections: { type: "boolean" }, questions: { type: "boolean" } } });
  const filings = [];
  for (const filing of FILINGS) filings.push({ ...filing, sections: sections(filingText(await download(filing.url))) });
  if (values.sections) {
    for (const { symbol, form, filed, sections } of filings) {
      console.log(`\n${symbol} ${form}, filed ${filed}`);
      for (const { item, title, lines } of sections) console.log(`  ${item.padEnd(18)} ${String(tokens(lines.join(" "))).padStart(6)} tokens  ${title.slice(0, 70)}`);
    }
    return;
  }
  const rows = [];
  const places = [];
  for (const size of SIZES) {
    const index = filings.flatMap(({ symbol, company, form, filed, sections }) =>
      sections.flatMap(({ item, title, lines }) =>
        passages(lines, size).map((text) => ({ symbol, form, filed, item, text, indexed: `${company} (${symbol}) ${form}, ${item}: ${title}\n${text}` })),
      ),
    );
    const started = performance.now();
    const keywords = keywordIndex(index.map(({ indexed }) => indexed));
    const built = performance.now() - started;
    for (const within of ["its company", "all three"]) {
      const found = [];
      const searching = performance.now();
      for (const { id, symbol, wording, question, answer } of QUESTIONS) {
        const right = new Set(index.flatMap((each, i) => (each.symbol === symbol && answer.test(each.text) ? [i] : [])));
        if (right.size === 0) throw new Error(`No passage answers ${id}: its answer isn't in ${symbol}'s filings.`);
        const allowed = within === "its company" ? (i) => index[i].symbol === symbol : undefined;
        found.push({ id, wording, right: right.size, keywords: firstRight(rank(keywords(question), allowed), right) });
      }
      const each = (performance.now() - searching) / QUESTIONS.length;
      const of = (wording) => score(found.filter((one) => !wording || one.wording === wording).map((one) => one.keywords));
      rows.push({
        method: "keywords",
        "passage size": size,
        passages: index.length,
        searching: within,
        "recall@5": percent(of().found),
        MRR: of().mrr.toFixed(3),
        "filing's words": percent(of("filing").found),
        "own words": percent(of("own").found),
        "index built": `${Math.round(built)} ms`,
        "a search": `${each.toFixed(1)} ms`,
      });
      if (within === "its company") places.push(...found.map((one) => ({ size, ...one })));
    }
  }
  console.table(rows);
  if (values.questions) console.table(QUESTIONS.map(({ id, wording }) => ({ question: id, wording, ...Object.fromEntries(places.filter((one) => one.id === id).map(({ size, right, keywords }) => [`${size}: place (right ones)`, `${keywords} (${right})`])) })));
}

/** Passage sizes to compare, in tokens: the small embedding models read at most 512. */
const SIZES = [250, 500, 800];
const percent = (share) => `${Math.round(100 * share)}%`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
