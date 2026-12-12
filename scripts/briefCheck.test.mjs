import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBrief, passagesOf } from "./briefCheck.mjs";

/** watchlist_report's rows for seven public symbols, recorded for the brief evals. */
const { rows } = JSON.parse(readFileSync(new URL("../evals/brief-report.json", import.meta.url), "utf8"));
const report = (changes = []) => ({ date: "2026-12-11", comparedWith: "2026-12-10", changes, rows });
const row = (symbol) => rows.find((each) => each.symbol === symbol);

/** The brief's table as the prompt asks for it, copied right from the report. */
function table() {
  const lines = ["| Symbol | Close | Trend | vs 40w line | 12m return | From 52w high | DCA zone |", "|---|---|---|---|---|---|---|"];
  for (const { symbol, thesis, dca } of rows) {
    const close = `${thesis.close.toFixed(symbol.endsWith("=X") ? 4 : 2)} ${thesis.currency}`;
    const { Trend, "vs 40w line": line, "12m return": year, "From 52w high": high } = thesis.summary;
    lines.push(`| ${symbol} | ${close} | ${Trend} | ${line} | ${year} | ${high} | ${dca.error ? "n/a (DCA doesn't cover currencies)" : dca.zone} |`);
  }
  return lines.join("\n");
}
const brief = (...more) => ["# Brief for 2026-12-11", "", table(), "", "## Changes since 2026-12-10", "", ...more].join("\n");
/** The brief with `symbol`'s table row changed by `edit`. */
const withRow = (symbol, edit) => brief().replace(new RegExp(`^\\| ${symbol.replace(/[.=]/g, "\\$&")} \\|.*$`, "m"), (line) => edit(line));

describe("checkBrief", () => {
  it("passes a brief that copies the report, rounded as the prompt asks", () => {
    expect(checkBrief(brief("There were no changes."), report())).toEqual([]);
    expect(row("KO").thesis.close).toBe(94.8351);
    expect(brief()).toContain("| KO | 94.84 USD |");
  });

  it("catches a wrong zone, or another symbol's zone on a row", () => {
    expect(checkBrief(withRow("KO", (line) => line.replace("1X Add", "2X Buy")), report())).toEqual(["KO: the zone 2X isn't KO's (the report has 1X Add)."]);
    // ORCL's 4X on NVDA's row: in the report, but not NVDA's.
    expect(checkBrief(withRow("NVDA", (line) => line.replace("3X Strong buy", "4X Extreme buy")), report())).toEqual([
      "NVDA: the zone 4X isn't NVDA's (the report has 3X Strong buy).",
    ]);
    expect(checkBrief(brief("**EURUSD=X:** a 2X month."), report())).toEqual(["EURUSD=X: the zone 2X isn't EURUSD=X's (the report has no zone)."]);
  });

  it("allows the zones a symbol's changes name, and only that symbol's", () => {
    const moved = report([{ symbol: "KO", kind: "zone", from: "2X Buy", to: "1X Add" }]);
    expect(checkBrief(brief("- **KO:** DCA zone moved from 2X Buy to 1X Add."), moved)).toEqual([]);
    expect(checkBrief(brief("- **KO:** DCA zone moved from 2X Buy to 1X Add."), report())).toEqual(["KO: the zone 2X isn't KO's (the report has 1X Add)."]);
    expect(checkBrief(brief("- **AAPL:** DCA zone moved from 2X Buy to 1X Add."), moved)).toEqual(["AAPL: the zone 2X isn't AAPL's (the report has 1X Add)."]);
  });

  it("catches a percentage that isn't in the symbol's row, or has the wrong sign", () => {
    expect(checkBrief(withRow("KO", (line) => line.replace("+34%", "+43%")), report())).toEqual(["KO: +43% isn't in KO's row."]);
    expect(checkBrief(withRow("NVDA", (line) => line.replace("-37%", "+37%")), report())).toEqual(["NVDA: +37% isn't in NVDA's row."]);
    // KO's +11% is in the report, but on AAPL's row it's made up.
    expect(checkBrief(withRow("AAPL", (line) => line.replace("+9%", "+11%")), report())).toEqual(["AAPL: +11% isn't in AAPL's row."]);
  });

  it("reads a percentage written without its sign as either, and allows DCA's own figures and earnings weeks", () => {
    const prose = [
      "- **NVDA:** the close is 37% below its 40-week line.",
      "- **KO:** 4.3% below its 52-week high, and +10.3% against its 10-month average. Earnings weeks: +1%, +2%, +5% and +2%.",
    ];
    expect(checkBrief(brief(...prose), report())).toEqual([]);
  });

  it("checks a line that names no symbol against every row", () => {
    expect(checkBrief(brief("The S&P 500 is up 4% over the year."), report())).toEqual([]);
    expect(checkBrief(brief("Markets fell 13% this week."), report())).toEqual(["A line that names no symbol: 13% isn't in the report."]);
  });

  it("catches a close that isn't the report's, within rounding", () => {
    expect(checkBrief(withRow("KO", (line) => line.replace("94.84 USD", "94.48 USD")), report())).toEqual(["KO: the close 94.48 USD isn't the report's (94.8351 USD)."]);
    for (const close of ["94.8 USD", "95 USD", "94.835 USD"]) expect(checkBrief(withRow("KO", (line) => line.replace("94.84 USD", close)), report())).toEqual([]);
    expect(checkBrief(withRow("VOLV-B.ST", (line) => line.replace("340.00 SEK", "345.00 SEK")), report())).toEqual(["VOLV-B.ST: the close 345.00 SEK isn't the report's (340 SEK)."]);
  });

  it("names symbols whole, and doesn't read links, dates or counts as figures", () => {
    const lines = [
      "- **NVDA:** 2 SEC filings, on 2026-12-09:",
      "  - 10-Q: https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025%2Bx.htm",
      "- KOF is up 99%.",
    ];
    // KOF isn't KO, so its line names no symbol, and 99% is in no row.
    expect(checkBrief(brief(...lines), report())).toEqual(["A line that names no symbol: 99% isn't in the report."]);
  });
});

describe("checkBrief's quotes", () => {
  const SEC = "https://www.sec.gov/Archives/edgar/data";
  const [FILING, RELEASE, NVDA_10Q] = [`${SEC}/21344/1/ko-8k.htm`, `${SEC}/21344/1/ex99-1.htm`, `${SEC}/1045810/2/nvda-10q.htm`];
  const passages = [
    { symbol: "KO", text: 'The Coca-Cola Company (the "Company") announced that David Elkins\nwill become Chief Financial Officer.', url: FILING },
    { symbol: "KO", text: "Global Unit Case Volume Grew 5%\nNet revenues grew 7% to $13.4 billion, and the company's margin was 33.4%.", url: RELEASE },
    { symbol: "NVDA", text: "Revenue was $115.8 billion, up 103% from a year ago.", url: NVDA_10Q },
  ];
  const check = (...lines) => checkBrief(brief(...lines), report(), passages);
  const REVENUES = "Net revenues grew 7% to $13.4 billion, and the company's margin was 33.4%.";

  it("passes a quote that's word for word in a passage its line links, whose figures aren't the report's", () => {
    const line = `- Latest results, 2026-10-27 ([link](${FILING})): "${REVENUES}" ([press release](${RELEASE})).`;
    expect(check("**KO**", line)).toEqual([]);
    expect(check(`- **KO:** 8-K ([link](${RELEASE})): “${REVENUES.replace("'", "’")}”`)).toEqual([]);
    expect(check("**NVDA**", `- 10-Q ([link](${NVDA_10Q})): "Revenue was \\$115.8 billion, up 103% from a year ago."`)).toEqual([]);
  });

  it("reads a quote with quotes in it as one, and two on a line as two", () => {
    expect(check("**KO**", `- 8-K ([link](${FILING})): "The Coca-Cola Company (the "Company") announced that David Elkins will become Chief Financial Officer."`)).toEqual([]);
    expect(check("**KO**", `- 8-K ([link](${RELEASE})): "${REVENUES}" and "Global Unit Case Volume Grew 5%"`)).toEqual([]);
  });

  it("catches a quote that's changed by a word or a figure, or made up", () => {
    for (const wrong of [REVENUES.replace("7%", "9%"), REVENUES.replace("grew", "fell"), "Sales were strong in every region."]) {
      expect(check("**KO**", `- 8-K ([link](${RELEASE})): "${wrong}"`)).toEqual([`KO: the quote "${wrong}" isn't word for word in a passage search_filings gave.`]);
    }
  });

  it("catches a quote put under another company, or without its passage's link on the line", () => {
    const line = `- 10-Q ([link](${NVDA_10Q})): "Revenue was $115.8 billion, up 103% from a year ago."`;
    expect(check("**NVDA**", line)).toEqual([]);
    expect(check("**KO**", line)).toEqual(['KO: the quote "Revenue was $115.8 billion, up 103% from a year ago." is from NVDA\'s filing.']);
    expect(check("**KO**", `- 8-K ([link](${FILING})): "Global Unit Case Volume Grew 5%"`)).toEqual([`KO: the quote "Global Unit Case Volume Grew 5%" needs its passage's link on its line: ${RELEASE}`]);
  });

  it("catches a filing's figures outside a quote, and knows a close in dollars", () => {
    expect(check("- **KO:** revenue rose 7% to $13.4 billion.")).toEqual(["KO: 7% isn't in KO's row.", "KO: $13.4 isn't in KO's row. A filing's figures belong inside a quote from it."]);
    expect(check("- **KO:** closed at $94.84.")).toEqual([]);
  });

  it("lets a brief quote the report's own words", () => {
    expect(check('- **NVDA:** the trend is "Downtrend: re-check".')).toEqual([]);
  });

  it("takes the passages from a run's searches that answered", () => {
    const search = (output, isError = false) => ({ name: "search_filings", input: {}, output, isError });
    expect(passagesOf({ calls: [{ name: "watchlist_report", input: {}, output: {}, isError: false }, search({ passages: passages.slice(0, 2) }), search("No filings indexed for SPY.", true), search({ passages: passages.slice(2) })] })).toEqual(passages);
  });
});
