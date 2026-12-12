import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./retrieval-questions.mjs";
import { filingText, firstRight, fuse, keywordIndex, passages, rank, score, sections, tokens, words } from "./retrieval-spike.mjs";

describe("filingText", () => {
  it("keeps a line a paragraph, joins a word split across spans, and drops the hidden XBRL header", () => {
    const html = "<ix:header><p>hidden</p></ix:header><p><span>RISK FAC</span><span>TORS</span></p><p>The&#160;Company&#8217;s R&amp;D</p><p>12</p>";
    expect(filingText(html)).toBe("RISK FACTORS\nThe Company's R&D");
  });

  it("keeps a table row's cells apart", () => {
    expect(filingText("<table><tr><td>Net sales</td><td>$</td><td>94,036</td></tr></table>")).toBe("Net sales $ 94,036");
  });
});

describe("sections", () => {
  const text = ["Part I", "Item 1. Financial Statements 3", "Part II", "Item 1. Legal Proceedings 40", "PART I", "Item 1. Financial Statements", "Net sales rose.", "PART II", "Item 1. Legal Proceedings", "The Commission opened a case."].join("\n");

  it("takes the real Items over the table of contents, and tells Part I's Item 1 from Part II's", () => {
    expect(sections(text).map(({ item, title, lines }) => ({ item, title, first: lines[0] }))).toEqual([
      { item: "Part I, Item 1", title: "Financial Statements", first: "Net sales rose." },
      { item: "Part II, Item 1", title: "Legal Proceedings", first: "The Commission opened a case." },
    ]);
  });
});

describe("passages", () => {
  it("fills each passage up to the size, and loses no text", () => {
    const lines = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} says a few words.`);
    const split = passages(lines, 30);
    expect(split.length).toBeGreaterThan(1);
    expect(split.every((passage) => tokens(passage) <= 30)).toBe(true);
    expect(split.join("\n").split("\n")).toEqual(lines);
  });

  it("splits a paragraph longer than the size at its sentences", () => {
    expect(passages(["One two three four five. Six seven eight nine ten."], 8)).toEqual(["One two three four five.", "Six seven eight nine ten."]);
  });
});

describe("keyword search", () => {
  it("matches whatever the case or plural, and leaves out common words", () => {
    expect(words("Why did the Company's sales and inventories fall 3.5%?")).toEqual(["company", "sale", "inventory", "fall", "3.5"]);
  });

  it("puts the passage with the rarer word first, and scores none without a match", () => {
    const search = keywordIndex(["Net sales rose in Europe.", "Net sales fell on tariffs.", "Our offices are leased."]);
    const scores = search("net sales tariffs");
    expect(rank(scores)).toEqual([1, 0, 2]);
    expect(scores[2]).toBe(0);
    expect(rank(scores, (i) => i !== 1)).toEqual([0, 2]);
  });
});

describe("merging and scoring", () => {
  it("puts what both rankings like over what one puts first", () => {
    expect(fuse([[0, 1, 2], [3, 1, 4]])[0]).toBe(1);
  });

  it("scores recall@5 and MRR from each first right passage's place", () => {
    expect(firstRight([7, 3, 9], new Set([9, 3]))).toBe(2);
    expect(firstRight([7], new Set([1]))).toBe(Infinity);
    expect(score([1, 2, 10, Infinity])).toEqual({ found: 0.5, mrr: 0.4 });
  });

  it("asks twenty questions, half in the filing's words and half in others, each with Claude's query", () => {
    expect(new Set(QUESTIONS.map(({ id }) => id)).size).toBe(20);
    expect(QUESTIONS.filter(({ wording }) => wording === "own")).toHaveLength(10);
    expect(QUESTIONS.every(({ query }) => query)).toBe(true);
  });
});
