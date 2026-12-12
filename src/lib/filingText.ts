// SEC filings as passages a search can return: the HTML as text, split by Item, then into pieces of about 500 tokens.
// No imports, so `npm run eval:retrieval` can load it straight into Node.

const ENTITIES: Record<string, string> = {
  ...{ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’" },
  ...{ ndash: "–", mdash: "—", hellip: "…", bull: "•", reg: "®", trade: "™", copy: "©", sup1: "¹", sup2: "²", sup3: "³" },
};
/** What the numbers 128 to 159 stand for in HTML: Windows' own characters, so 149 is a bullet. Spaces are unused. */
const WINDOWS = "€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ";
const character = (code: number) => WINDOWS[code - 128] ?? String.fromCodePoint(code);

/** A filing's HTML as text, a line a paragraph or table row, with plain quotes and spaces so words can be matched. */
export function filingText(html: string): string {
  return html
    // EDGAR serves some exhibits with the header of its own file: type, number and name.
    .replace(/^\s*<DOCUMENT>[\s\S]*?<TEXT>/i, "")
    .replace(/<(ix:header|head|style|script)\b[\s\S]*?<\/\1>/gi, "")
    // In HTML a line break is a space: only the tags below end a line.
    .replace(/\s+/g, " ")
    // A table row is one line, whatever blocks its cells hold.
    .replace(/<tr\b[\s\S]*?<\/tr>/gi, (row) => row.replace(/<br\b[^>]*>|<\/(p|div|li|td|th)>/gi, " "))
    .replace(/<br\b[^>]*>|<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    // Inline tags go without a space: filings often split one word across two spans.
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([\da-f]+);/gi, (_, code) => character(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => character(Number(code)))
    .replace(/&(\w+);/g, (entity, name) => ENTITIES[name.toLowerCase()] ?? entity)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .split("\n")
    .map((line) => line.replace(/[\s\u00a0\u200b]+/g, " ").trim())
    .filter((line) => line && !/^\d+$/.test(line) && !/^table of contents$/i.test(line))
    .join("\n");
}

/**
 * The press releases an 8-K comes with: its Exhibits 99, linked from its exhibit list. An 8-K on results says little
 * more than "see the attached press release". Only links to the filing's own folder count.
 */
export function pressReleases(html: string, url: string): string[] {
  const folder = url.slice(0, url.lastIndexOf("/") + 1);
  const marked = html.replace(/<a\b[^>]*\bhref="([^"#]+)"[^>]*>/gi, (_, href) => ` [[${href}]] `);
  const links = filingText(marked)
    .split("\n")
    .filter((line) => /^(?:\[\[\S+\]\] )?(?:exhibit )?99(?:\.\d+)?\b/i.test(line))
    .flatMap((line) => [...line.matchAll(/\[\[(\S+?)\]\]/g)].map(([, href]) => URL.parse(href, url)?.href ?? ""));
  return [...new Set(links)].filter((link) => link.startsWith(folder) && /\.html?$/i.test(link));
}

const PART = /^part\s+(i{1,2})\b[\s.,:\u2013\u2014-]*(?:financial information|other information)?[\s.]*(?:page)?\s*\d*$/i;
const REPORT_ITEM = /^item\s*(\d{1,2}[a-c]?)\b(?!\.\d)[.:\s]*(.*)$/i;
const EVENT_ITEM = /^item\s*(\d\.\d{2})\b[.:\s]*(.*)$/i;
/** A 10-K's Items are numbered once through its four Parts, so a number says its Part. A 10-Q's start again in Part II. */
const annualPart = (item: string) => (parseInt(item) < 5 ? "I" : parseInt(item) < 10 ? "II" : parseInt(item) < 15 ? "III" : "IV");
/** Longer than this, a line starting "Item 7" is a sentence, not a heading. */
const HEADING_MAX = 200;
/** A table of contents' entries have a few words each. Longer text under one is the report itself, after the contents. */
const CONTENTS_MAX = 3000;
/** Longer than this, an Item of exhibits isn't just their list: JPMorgan's 10-K has its annual report after it. */
const EXHIBITS_MAX = 200_000;

interface Section {
  /** e.g. "Part I, Item 1A: Risk Factors", or null for text outside the Items. */
  section: string | null;
  lines: string[];
}

/**
 * A filing's text by Item, in order. 8-Ks number theirs "2.02"; 10-Ks and 10-Qs "1A", and a 10-Q again in Part II.
 * An Item found twice is in the table of contents first, so text under that first one belongs to no Item: JPMorgan's
 * 10-Q runs from its contents' last entry, "Item 6. Exhibits", straight into the report.
 */
export function splitItems(text: string, form: string): Section[] {
  const event = form.startsWith("8-K");
  const annual = form.startsWith("10-K");
  const item = event ? EVENT_ITEM : REPORT_ITEM;
  const lines = text.split("\n");
  const found: { key: string; title: string; lines: string[] }[] = [];
  let part = "";
  lines.forEach((line, i) => {
    const heading = line.length <= HEADING_MAX;
    if (heading && !event && PART.test(line)) {
      part = line.match(PART)![1].toUpperCase();
      return;
    }
    const match = heading ? line.match(item) : null;
    if (!match) {
      found.at(-1)?.lines.push(line);
      return;
    }
    // A title can be in the next block, but a whole paragraph there isn't one.
    const next = lines[i + 1] ?? "";
    const title = match[2] || (next.length <= 100 && !item.test(next) ? next : "");
    const of = annual ? annualPart(match[1]) : part;
    found.push({ key: `${of ? `Part ${of}, ` : ""}Item ${match[1].toUpperCase()}`, title: title.replace(/\s*\d*$/, "").replace(/\.$/, ""), lines: [] });
  });
  return found.flatMap(({ key, title, lines }, i) => {
    const contents = !event && found.some((later, j) => j > i && later.key === key) && found.findIndex((each) => each.key === key) === i;
    const size = lines.join("\n").length;
    if (lines.length === 0 || (contents && size < CONTENTS_MAX)) return [];
    const outside = contents || (/exhibits/i.test(title) && size > EXHIBITS_MAX);
    return [{ section: outside ? null : `${key}${title ? `: ${title}` : ""}`, lines }];
  });
}

/** About how many tokens a model makes of `text`: four for every three words of English. */
export const tokens = (text: string) => Math.ceil((text.split(/\s+/).length * 4) / 3);

/** The size Task 7's spike chose (#137), in tokens. */
export const PASSAGE_SIZE = 500;

/** `lines` joined into passages of up to `size` tokens. A longer line is split at its sentences. */
export function passages(lines: string[], size = PASSAGE_SIZE): string[] {
  const pieces = lines.flatMap((line) => (tokens(line) <= size ? [line] : line.split(/(?<=[.;:])\s+(?=[A-Z("])/)));
  const out: string[] = [];
  let passage: string[] = [];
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

export interface Passage {
  section: string | null;
  text: string;
  /** The document it's in: the filing, or the press release that came with it. */
  url: string;
}

/** A filing's passages. One with no Items found is kept whole, outside any Item. */
export function filingPassages(html: string, form: string, url: string): Passage[] {
  const text = filingText(html);
  const items = splitItems(text, form);
  const sections = items.length > 0 ? items : [{ section: null, lines: text.split("\n").filter(Boolean) }];
  return sections.flatMap(({ section, lines }) => passages(lines).map((each) => ({ section, text: each, url })));
}

/** A press release's passages. It has no Items. */
export const releasePassages = (html: string, url: string): Passage[] =>
  passages(filingText(html).split("\n").filter(Boolean)).map((text) => ({ section: "Press release", text, url }));

/** A filing's passages, with those of an 8-K's press releases. `load` fetches a document's HTML. */
export async function readFiling({ form, url }: { form: string; url: string }, load: (url: string) => Promise<string>): Promise<Passage[]> {
  const html = await load(url);
  const found = filingPassages(html, form, url);
  for (const release of form.startsWith("8-K") ? pressReleases(html, url) : []) found.push(...releasePassages(await load(release), release));
  return found;
}
