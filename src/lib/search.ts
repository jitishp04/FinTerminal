// Keyword search (BM25) over passages. Task 7 (#137) measured it against search by meaning and both merged: Claude
// writes the query, in the filings' own words, and then meaning adds too little to carry a model for.
// No imports, so `npm run eval:retrieval` can load it straight into Node.

const STOP = new Set(
  "a an and are as at be been but by can could did do does for from had has have how if in into is it its may might much no not of on or our over so such than that the their them these they this those to was we were what when which who why will with would you your".split(" "),
);

/** The words a search matches on: lower case, with plurals folded ("sales" as "sale") and the commonest words out. */
export const words = (text: string): string[] =>
  (text.toLowerCase().replace(/'s\b/g, "").match(/[a-z][a-z\d]*|\d+(?:[.,]\d+)*/g) ?? [])
    .filter((word) => !STOP.has(word))
    .map((word) => (word.length < 4 || /(ss|us|is)$/.test(word) ? word : word.replace(/ies$/, "y").replace(/s$/, "")));

/** A text ready to search: how often each word comes up in it. */
export interface Doc {
  counts: Map<string, number>;
  length: number;
}

export function toDoc(text: string): Doc {
  const counts = new Map<string, number>();
  const all = words(text);
  for (const word of all) counts.set(word, (counts.get(word) ?? 0) + 1);
  return { counts, length: all.length };
}

// BM25's usual settings: how soon repeating a word stops counting, and how much a long text is marked down.
const K1 = 1.2;
const B = 0.75;

/** The docs that share a word with `query`, as indices, best first. Ties keep the docs' order. */
export function search(docs: Doc[], query: string): number[] {
  const average = docs.reduce((sum, { length }) => sum + length, 0) / docs.length;
  const scores = docs.map(() => 0);
  for (const word of new Set(words(query))) {
    const having = docs.filter(({ counts }) => counts.has(word)).length;
    const rarity = Math.log(1 + (docs.length - having + 0.5) / (having + 0.5));
    docs.forEach(({ counts, length }, i) => {
      const count = counts.get(word) ?? 0;
      scores[i] += (rarity * count * (K1 + 1)) / (count + K1 * (1 - B + (B * length) / average));
    });
  }
  return scores
    .map((score, i) => ({ score, i }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ i }) => i);
}

/** How much of the shorter doc's words the other has too, from 0 to 1. */
export function overlap(a: Doc, b: Doc): number {
  const [short, long] = a.counts.size <= b.counts.size ? [a, b] : [b, a];
  if (short.counts.size === 0) return 0;
  let shared = 0;
  for (const word of short.counts.keys()) if (long.counts.has(word)) shared += 1;
  return shared / short.counts.size;
}

export interface Entry {
  symbol: string;
  /** The company's name, e.g. "Apple Inc." */
  name: string;
  form: string;
  /** YYYY-MM-DD. */
  filed: string;
  section: string | null;
  text: string;
  url: string;
}

/** An entry ready to search, with its company, form and section among its words. */
export const entryDoc = ({ symbol, name, form, section, text }: Entry): Doc => toDoc(`${name} (${symbol}) ${form}, ${section ?? ""}\n${text}`);

/** How far down a ranking to look: past this, matches share a common word or two. */
const DEPTH = 100;
/** Two passages of a company that share this much are one paragraph, repeated: a 10-Q repeats much of the last one. */
const SAME = 0.8;

/**
 * The best `count` entries for `query`, given each one's doc. A paragraph repeated from filing to filing takes one
 * place, its best, and shows as the latest filing has it.
 */
export function best<T extends Entry>(entries: T[], docs: Doc[], query: string, count: number): T[] {
  const picked: { entry: T; own: Doc }[] = [];
  for (const i of search(docs, query).slice(0, DEPTH)) {
    const entry = entries[i];
    // Compared on their text alone: short ones would look the same for sharing a company and section.
    const own = toDoc(entry.text);
    const twin = picked.findIndex((each) => each.entry.symbol === entry.symbol && overlap(each.own, own) >= SAME);
    if (twin < 0) picked.push({ entry, own });
    else if (entry.filed > picked[twin].entry.filed) picked[twin] = { entry, own };
  }
  return picked.slice(0, count).map(({ entry }) => entry);
}
