import { describe, expect, it, vi } from "vitest";
import { filingPassages, filingText, passages, pressReleases, readFiling, splitItems, tokens } from "./filingText";

const URL_8K = "https://www.sec.gov/Archives/edgar/data/21344/000155278126000001/e1_8k.htm";
const long = (what: string, sentences: number) => Array.from({ length: sentences }, (_, i) => `Sentence ${i} is about ${what}.`).join(" ");
const lines = (...all: string[]) => all.join("\n");

describe("filingText", () => {
  it("keeps a line a paragraph, joins a word split across spans, and drops the hidden XBRL header", () => {
    const html = "<ix:header><p>hidden</p></ix:header><p><span>RISK FAC</span><span>TORS</span></p><p>The&#160;Company&#8217;s R&amp;D</p><p>12</p>";
    expect(filingText(html)).toBe("RISK FACTORS\nThe Company's R&D");
  });

  it("keeps a table row on one line, whatever its cells hold", () => {
    expect(filingText("<table><tr><td><p>Net sales</p></td><td>$</td><td><div>94,036</div></td></tr><tr><td>Costs</td></tr></table>")).toBe("Net sales $ 94,036\nCosts");
  });

  it("reads characters written by name or number, Windows' own among them", () => {
    expect(filingText("<p>&ldquo;Nov. 23, 2026 &ndash; Coke&rsquo;s&rdquo;</p><p>&#149; Net revenues&#8212;up 7%</p>")).toBe('"Nov. 23, 2026 – Coke\'s"\n• Net revenues—up 7%');
  });

  it("leaves out the header EDGAR puts before some exhibits", () => {
    expect(filingText("<DOCUMENT>\n<TYPE>EX-99.1\n<SEQUENCE>4\n<FILENAME>e1_ex99-1.htm\n<TEXT>\n<html><p>News Release</p></html></TEXT>\n</DOCUMENT>")).toBe("News Release");
  });

  it("reads a line break in the HTML as a space", () => {
    expect(filingText("<p>Item\n  5.02. Departure of\n Directors</p>")).toBe("Item 5.02. Departure of Directors");
  });
});

describe("splitItems", () => {
  it("takes the real Items over the table of contents, and tells Part I's Item 1 from Part II's", () => {
    const text = lines("PART I. FINANCIAL INFORMATION Page", "Item 1. Financial Statements 3", "Balance sheets 4", "Part II", "Item 1. Legal Proceedings 40", "Signatures 45", "PART I", "Item 1. Financial Statements", "Net sales rose.", "PART II", "Item 1. Legal Proceedings", "The Commission opened a case.");
    expect(splitItems(text, "10-Q")).toEqual([
      { section: "Part I, Item 1: Financial Statements", lines: ["Net sales rose."] },
      { section: "Part II, Item 1: Legal Proceedings", lines: ["The Commission opened a case."] },
    ]);
  });

  it("puts a report that follows its contents' last entry outside the Items, as JPMorgan's 10-Q has it", () => {
    const report = long("net interest income", 100);
    const text = lines("Part II", "Item 6. Exhibits. 97", report, "Part II", "Item 6. Exhibits.", "31.1 Certification");
    expect(splitItems(text, "10-Q")).toEqual([
      { section: null, lines: [report] },
      { section: "Part II, Item 6: Exhibits", lines: ["31.1 Certification"] },
    ]);
  });

  it("tells a 10-K's Part from its Item's number, whatever its page headers say", () => {
    const text = lines("Part I", "Item 1A. Risk Factors", "Supply may be short.", "Part I", "Item 7. Management's Discussion", "Sales rose.", "Item 15. Exhibits", "List.");
    expect(splitItems(text, "10-K").map(({ section }) => section)).toEqual(["Part I, Item 1A: Risk Factors", "Part II, Item 7: Management's Discussion", "Part IV, Item 15: Exhibits"]);
  });

  it("doesn't cite an annual report that follows the exhibits as exhibits", () => {
    const text = lines("Item 14. Fees", "None.", "Item 15. Exhibits, Financial Statement Schedules", long("net interest income", 6000));
    expect(splitItems(text, "10-K").map(({ section }) => section)).toEqual(["Part III, Item 14: Fees", null]);
  });

  it("reads an 8-K's own numbers, and not an agenda's inside them", () => {
    const text = lines("Item 5.07", "Submission of Matters to a Vote of Security Holders", "Item 2. Advisory Vote. Votes for: 3,155,848,505", "Item 9.01 Financial Statements and Exhibits.", "None.");
    expect(splitItems(text, "8-K")).toEqual([
      { section: "Item 5.07: Submission of Matters to a Vote of Security Holders", lines: ["Submission of Matters to a Vote of Security Holders", "Item 2. Advisory Vote. Votes for: 3,155,848,505"] },
      { section: "Item 9.01: Financial Statements and Exhibits", lines: ["None."] },
    ]);
  });

  it("takes a sentence that starts with an Item for a sentence", () => {
    const sentence = `Item 7 of this report discusses ${"many things, ".repeat(20)}and more.`;
    expect(splitItems(lines("Item 1. Business", sentence), "10-K")).toEqual([{ section: "Part I, Item 1: Business", lines: [sentence] }]);
  });
});

describe("passages", () => {
  it("fills each passage up to the size, and loses no text", () => {
    const all = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} says a few words.`);
    const split = passages(all, 30);
    expect(split.length).toBeGreaterThan(1);
    expect(split.every((passage) => tokens(passage) <= 30)).toBe(true);
    expect(split.join("\n").split("\n")).toEqual(all);
  });

  it("splits a paragraph longer than the size at its sentences", () => {
    expect(passages(["One two three four five. Six seven eight nine ten."], 8)).toEqual(["One two three four five.", "Six seven eight nine ten."]);
  });

  it("keeps a filing with no Items whole, outside any", () => {
    expect(filingPassages("<p>A notice.</p>", "8-K", URL_8K)).toEqual([{ section: null, text: "A notice.", url: URL_8K }]);
    expect(filingPassages("", "8-K", URL_8K)).toEqual([]);
  });
});

describe("press releases", () => {
  const exhibits = `<p>Item 9.01. Exhibits</p><table>
    <tr><td>Exhibit 10.1</td><td><a href="e1_ex10-1.htm">Letter</a></td></tr>
    <tr><td>Exhibit
      99.1</td><td><a href="e1_ex99-1.htm">Press Release</a>, <a href="e1_ex99-1.htm">dated today</a></td></tr>
    <tr><td><a href="e1_ex99-2.htm">99.2</a></td><td>CFO commentary</td></tr>
    <tr><td>99.3</td><td><a href="https://example.com/ex99-3.htm">Elsewhere</a></td></tr>
    <tr><td>99.4</td><td><a href="../../1/2/ex99-4.htm">Another filing's</a></td></tr>
    <tr><td>99.5</td><td><a href="slides.pdf">Slides</a></td></tr></table>`;
  const folder = URL_8K.slice(0, URL_8K.lastIndexOf("/") + 1);

  it("finds the Exhibits 99 in the filing's own folder, once each", () => {
    expect(pressReleases(exhibits, URL_8K)).toEqual([`${folder}e1_ex99-1.htm`, `${folder}e1_ex99-2.htm`]);
  });

  it("reads them with their 8-K, each passage linked to the document it's in, and a 10-Q's not at all", async () => {
    const load = vi.fn(async (url: string) => (url === URL_8K ? exhibits : "<p>Net revenues grew 7%.</p>"));
    const read = await readFiling({ form: "8-K", url: URL_8K }, load);
    expect(read.map(({ section, url }) => [section, url.replace(folder, "")])).toEqual([
      ["Item 9.01: Exhibits", "e1_8k.htm"],
      ["Press release", "e1_ex99-1.htm"],
      ["Press release", "e1_ex99-2.htm"],
    ]);
    expect(read[1].text).toBe("Net revenues grew 7%.");
    load.mockClear();
    await readFiling({ form: "10-Q", url: URL_8K }, load);
    expect(load).toHaveBeenCalledOnce();
  });
});
