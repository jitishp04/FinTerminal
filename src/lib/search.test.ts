import { describe, expect, it } from "vitest";
import { best, type Entry, entryDoc, overlap, search, toDoc, words } from "./search";

const entry = (over: Partial<Entry>): Entry => ({ symbol: "KO", name: "Coca-Cola Co", form: "10-Q", filed: "2026-10-28", section: null, text: "", url: "https://www.sec.gov/ko.htm", ...over });
const find = (entries: Entry[], query: string, count = 5) => best(entries, entries.map(entryDoc), query, count);

describe("words", () => {
  it("matches whatever the case or plural, and leaves out common words", () => {
    expect(words("Why did the Company's sales and inventories fall 3.5%?")).toEqual(["company", "sale", "inventory", "fall", "3.5"]);
  });
});

describe("search", () => {
  const docs = ["Net sales rose in Europe.", "Net sales fell on tariffs.", "Our offices are leased."].map(toDoc);

  it("puts the text with the rarer word first, and leaves out texts that share none", () => {
    expect(search(docs, "net sales tariffs")).toEqual([1, 0]);
    expect(search(docs, "dividend")).toEqual([]);
    expect(search([], "dividend")).toEqual([]);
  });
});

describe("overlap", () => {
  it("is the share of the shorter text's words that the longer has", () => {
    expect(overlap(toDoc("water scarcity risk"), toDoc("water scarcity could limit production"))).toBeCloseTo(2 / 3);
    expect(overlap(toDoc(""), toDoc("water"))).toBe(0);
  });
});

describe("best", () => {
  it("finds a passage by its company, form or section too", () => {
    const risk = entry({ section: "Part I, Item 1A: Risk Factors", text: "Water may run short." });
    expect(find([entry({ text: "Water is sold in bottles." }), risk], "water risk factors")[0]).toBe(risk);
  });

  it("shows a paragraph repeated from filing to filing once, as the latest has it, and keeps another company's", () => {
    const text = (period: string) => `Unit case volume in Europe declined on the sale of our finished product operations in Nigeria in the ${period} quarter.`;
    const older = entry({ filed: "2026-07-29", text: text("second") });
    const latest = entry({ filed: "2026-10-28", text: text("third") });
    const other = entry({ symbol: "PEP", name: "PepsiCo", filed: "2026-07-01", text: text("second") });
    const found = find([older, latest, other], "unit case volume Nigeria second quarter");
    expect(found).toHaveLength(2);
    expect(found).toContain(latest);
    expect(found).toContain(other);
  });

  it("keeps a table whose figures changed, though its labels are the same", () => {
    const table = (filed: string, figures: string) => entry({ filed, text: `Net revenues ${figures}` });
    expect(find([table("2026-07-29", "12,535 12,363 11,854 11,300 10,987"), table("2026-10-28", "13,400 12,455 12,021 11,953 11,729")], "net revenues")).toHaveLength(2);
  });

  it("gives at most the number asked for", () => {
    const many = ["alpha", "bravo", "charlie"].map((word) => entry({ text: `${word} ${word} tariffs ${word} refund ${word}s` }));
    expect(find(many, "tariffs", 2)).toHaveLength(2);
  });
});
