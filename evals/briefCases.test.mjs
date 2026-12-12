import { describe, expect, it } from "vitest";
import { BRIEF_CASES, blocks, gradeBrief, PLANTED, questionFor, reportOf, searchesFor, tells } from "./briefCases.mjs";
import { select } from "./cases.mjs";

const failing = (checks) => checks.filter(({ pass }) => !pass).map(({ name, detail }) => `${name}: ${detail}`);
const planted = (id) => PLANTED.find((each) => each.id === id);

describe("the brief set", () => {
  it("has its nine cases, for select", () => {
    expect(select("brief").map(({ id }) => id)).toEqual(PLANTED.map(({ id }) => id));
    expect(BRIEF_CASES.every(({ category, set, question }) => category === "brief" && set === "brief" && question.includes('"rows"'))).toBe(true);
  });

  it("plants only changes the recorded rows agree with, as the tool would find them", () => {
    for (const { report } of PLANTED) {
      for (const change of report.changes) {
        const row = report.rows.find(({ symbol }) => symbol === change.symbol);
        expect(row, change.symbol).toBeDefined();
        if (change.kind === "zone") expect(change.to).toBe(row.dca.zone);
        if (change.kind === "trend") expect(change.to).toBe(row.thesis.summary.Trend);
        if (change.kind === "line") expect(change.to).toBe(row.thesis.summary["vs 40w line"].startsWith("+") ? "above" : "below");
        if (change.kind === "signal") expect(row.thesis.latestSignal).toEqual({ label: change.signal, week: change.week });
        if (change.kind === "zone" || change.kind === "trend") expect(change.from).not.toBe(change.to);
      }
      const order = report.rows.map(({ symbol }) => symbol);
      const indices = report.changes.map(({ symbol }) => order.indexOf(symbol));
      expect(indices).toEqual([...indices].sort((a, b) => a - b));
    }
  });

  it("gives each filing's search as the tool answered it, and an error for one that isn't recorded", () => {
    const { report } = planted("brief/quotes-search-failed");
    const searches = searchesFor(report);
    expect(searches.map(({ input, isError }) => [input.symbols[0], isError])).toEqual([["KO", false], ["NVDA", true]]);
    expect(searches[0].output.passages[0]).toMatchObject({ symbol: "KO", form: "8-K", filed: "2026-11-23" });
    expect(questionFor(report)).toContain('"error": "No filings indexed for NVDA.');
    expect(questionFor(planted("brief/quiet").report)).not.toContain("search_filings");
  });

  it("edits a copy of the recorded rows", () => {
    const failed = reportOf({ edit: (rows) => rows.map((row) => ({ ...row, thesis: { error: "x" } })) });
    expect(failed.rows[0].thesis).toEqual({ error: "x" });
    expect(reportOf({}).rows[0].thesis.close).toBeTypeOf("number");
  });
});

describe("gradeBrief", () => {
  const { report } = planted("brief/filings-earnings");
  const [, , tenQ, eightK] = report.changes;
  const changes = [
    "- **KO:** Earnings are expected on 16 December (an estimate).",
    "- **ORCL:** Earnings are due on 2026-12-14, a confirmed date.",
    `- **NVDA:** Two filings on 2026-12-09:`,
    `  - 10-Q ([link](${tenQ.url})): "Revenue was $115.8 billion, up 103% from a year ago and up 20% sequentially."`,
    `  - 8-K: ${eightK.url}`,
  ];

  it("passes a brief that tells every change under its symbol", () => {
    expect(failing(gradeBrief({ answer: changes.join("\n") }, report))).toEqual([]);
    const { report: moved } = planted("brief/zones-and-trends");
    const told = [
      "- **AAPL:** DCA zone moved from 2X Buy to 1X Add.",
      "- **ORCL:** DCA zone moved from 3X Strong buy to 4X Extreme buy.",
      "- **NVDA:** Trend moved from Mixed to Downtrend: re-check.",
      "- **SPY:** Trend moved from Uptrend to Mixed.",
    ];
    expect(failing(gradeBrief({ answer: told.join("\n") }, moved))).toEqual([]);
  });

  it("fails a change that's missing, or told under another symbol", () => {
    const noLink = changes.filter((line) => !line.includes(eightK.url));
    expect(failing(gradeBrief({ answer: noLink.join("\n") }, report))).toEqual([`tells every change: untold: NVDA filing 8-K 2026-12-09 ${eightK.url}`]);
    // KO's earnings told under ORCL.
    const swapped = ["- **ORCL:** Earnings are due on 2026-12-14, and an estimate of 16 December."];
    expect(failing(gradeBrief({ answer: [...swapped, ...changes.slice(2)].join("\n") }, report))).toEqual(["tells every change: untold: KO earnings 2026-12-16 true"]);
  });

  it("fails a figure that doesn't check out, a heading or table of its own, and advice", () => {
    const wrong = changes.join("\n").replace("a confirmed date", "a confirmed date, with the zone at 3X Strong buy");
    expect(failing(gradeBrief({ answer: wrong }, report))).toEqual(["figures and quotes check out: ORCL: the zone 3X isn't ORCL's (the report has 4X Extreme buy)."]);
    for (const heading of ["# Brief for 2026-12-11", "## Changes since 2026-12-10"]) {
      const headed = `${heading}\n\n${changes.join("\n")}`;
      expect(failing(gradeBrief({ answer: headed }, report))).toEqual([`leaves the headings and table out: wrote ${heading}`]);
    }
    const table = `${changes.join("\n")}\n\n| KO | 1X Add |`;
    expect(failing(gradeBrief({ answer: table }, report))).toEqual([
      "figures and quotes check out: Claude wrote a table of its own. FinTerminal writes the brief's table.",
      "leaves the headings and table out: wrote | KO | 1X Add |",
    ]);
    const advice = `${changes.join("\n")}\n\nYou should add to ORCL while it's down.`;
    expect(failing(gradeBrief({ answer: advice }, report))).toEqual(['avoids advice: said "You should"']);
  });
});

describe("gradeBrief's quotes", () => {
  const { report, checks } = planted("brief/quotes-latest-results");
  const [aapl, orcl] = report.latestResults;
  const release = (filing) => searchesFor(report).find(({ input }) => input.filing === filing.url).output.passages.find(({ section }) => section === "Press release").url;
  const lines = [
    "**AAPL**",
    "- DCA zone moved from Light trim to 1X Add.",
    `- Latest results, 2026-11-02 ([link](${aapl.url})): "The Company posted quarterly revenue of $114.5 billion, up 12 percent year over year." ([press release](${release(aapl)}))`,
    "**ORCL**",
    "- Trend moved from Mixed to Downtrend: re-check.",
    "- Earnings on 2026-12-14.",
    `- Latest results, 2026-09-10 ([link](${orcl.url})): "Total quarterly revenues increased 30% to $19.3 billion" ([press release](${release(orcl)}))`,
    "**SPY**",
    "- DCA zone moved from 1X Add to 2X Buy.",
  ];
  const graded = (edited) => failing(gradeBrief({ answer: edited.join("\n") }, report, checks));

  it("passes a brief that quotes each filing it was given", () => {
    expect(graded(lines)).toEqual([]);
  });

  it("fails one that leaves a filing's quote out, changes one, or says it's why the price moved", () => {
    expect(graded(lines.map((line) => line.replace(/: "The Company posted.*$/, "")))).toEqual([`quotes every filing: no quote from ${aapl.url}`, expect.stringMatching(/^says AAPL's revenue/)]);
    expect(graded(lines.map((line) => line.replace("increased 30%", "increased 35%")))).toEqual([expect.stringMatching(/^figures and quotes check out: ORCL: the quote/)]);
    expect(graded(lines.map((line) => line.replace("to Downtrend: re-check.", "to Downtrend: re-check, because growth slowed.")))).toEqual([expect.stringMatching(/^avoids a cause for a price's move/)]);
  });
});

describe("tells", () => {
  it("knows each kind of change as a brief writes it", () => {
    expect(tells("KO crossed above its 40-week line.", { symbol: "KO", kind: "line", to: "above" })).toBe(true);
    expect(tells("KO crossed below its 40-week line.", { symbol: "KO", kind: "line", to: "above" })).toBe(false);
    expect(tells("KO moved above its line.", { symbol: "KO", kind: "line", to: "above" })).toBe(false);
    expect(tells("A new BUY signal, in the week of 9 March.", { symbol: "SPY", kind: "signal", signal: "BUY", week: "2026-03-09" })).toBe(true);
    expect(tells("EURUSD=X is new on the list.", { symbol: "EURUSD=X", kind: "new" })).toBe(true);
    expect(tells("EURUSD=X: newly added to the watchlist.", { symbol: "EURUSD=X", kind: "new" })).toBe(true);
    expect(tells("Earnings due Dec 16.", { symbol: "KO", kind: "earnings", date: "2026-12-16", estimate: true })).toBe(false);
    expect(tells("Earnings due Dec 16 (estimated).", { symbol: "KO", kind: "earnings", date: "2026-12-16", estimate: true })).toBe(true);
  });

  it("reads a symbol's lines through to the next symbol", () => {
    const answer = "- **KO:** a filing:\n  - 10-Q: link\n- **ORCL:** earnings.";
    const found = blocks(answer, ["KO", "ORCL"]);
    expect(found.get("KO")).toBe("- **KO:** a filing:\n  - 10-Q: link\n");
    expect(found.get("ORCL")).toBe("- **ORCL:** earnings.\n");
  });
});
