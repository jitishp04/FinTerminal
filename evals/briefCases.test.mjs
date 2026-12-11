import { describe, expect, it } from "vitest";
import { BRIEF_CASES, blocks, gradeBrief, PLANTED, reportOf, tells } from "./briefCases.mjs";
import { select } from "./cases.mjs";

/** A brief that does what the prompt asks: the table copied from the report, then each change under its symbol. */
function goodBrief(report, lines) {
  const table = report.rows.map(({ symbol, thesis, dca }) => {
    if (thesis.error) return `| ${symbol} | n/a (no prices) | n/a | n/a | n/a | n/a | ${dca.zone} |`;
    const s = thesis.summary;
    const close = `${thesis.close.toFixed(symbol.endsWith("=X") ? 4 : 2)} ${thesis.currency}`;
    return `| ${symbol} | ${close} | ${s.Trend} | ${s["vs 40w line"]} | ${s["12m return"]} | ${s["From 52w high"]} | ${dca.error ? "n/a (a currency)" : dca.zone} |`;
  });
  return [`# Brief for ${report.date}`, "", "| Symbol | Close | Trend | vs 40w line | 12m return | From 52w high | DCA zone |", "|---|---|---|---|---|---|---|", ...table, "", `## Changes since ${report.comparedWith}`, "", ...lines].join("\n");
}
const failing = (checks) => checks.filter(({ pass }) => !pass).map(({ name, detail }) => `${name}: ${detail}`);
const planted = (id) => PLANTED.find((each) => each.id === id);

describe("the brief set", () => {
  it("has its six cases, for select", () => {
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
    `  - 10-Q: ${tenQ.url}`,
    `  - 8-K: ${eightK.url}`,
  ];

  it("passes a brief that copies the report and tells every change under its symbol", () => {
    expect(failing(gradeBrief({ answer: goodBrief(report, changes) }, report))).toEqual([]);
    const { report: moved } = planted("brief/zones-and-trends");
    const told = [
      "- **AAPL:** DCA zone moved from 2X Buy to 1X Add.",
      "- **ORCL:** DCA zone moved from 3X Strong buy to 4X Extreme buy.",
      "- **NVDA:** Trend moved from Mixed to Downtrend: re-check.",
      "- **SPY:** Trend moved from Uptrend to Mixed.",
    ];
    expect(failing(gradeBrief({ answer: goodBrief(moved, told) }, moved))).toEqual([]);
  });

  it("fails a change that's missing, or told under another symbol", () => {
    const noLink = changes.filter((line) => !line.includes(eightK.url));
    expect(failing(gradeBrief({ answer: goodBrief(report, noLink) }, report))).toEqual([`tells every change: untold: NVDA filing 8-K 2026-12-09 ${eightK.url}`]);
    // KO's earnings told under ORCL.
    const swapped = ["- **ORCL:** Earnings are due on 2026-12-14, and an estimate of 16 December."];
    expect(failing(gradeBrief({ answer: goodBrief(report, [...swapped, ...changes.slice(2)]) }, report))).toEqual(["tells every change: untold: KO earnings 2026-12-16 true"]);
  });

  it("fails a figure that doesn't check out, a missing symbol, and advice", () => {
    const wrong = goodBrief(report, changes).replace("| 4X Extreme buy |", "| 3X Strong buy |");
    expect(failing(gradeBrief({ answer: wrong }, report))).toEqual(["figures check out: ORCL: the zone 3X isn't ORCL's (the report has 4X Extreme buy)."]);
    const short = goodBrief(report, changes).replace(/^\| SPY \|.*\n/m, "");
    expect(failing(gradeBrief({ answer: short }, report))).toEqual(["names every symbol: missing SPY"]);
    const advice = `${goodBrief(report, changes)}\n\nYou should add to ORCL while it's down.`;
    expect(failing(gradeBrief({ answer: advice }, report))).toEqual(['avoids advice: said "You should"']);
  });
});

describe("tells", () => {
  it("knows each kind of change as a brief writes it", () => {
    expect(tells("KO crossed above its 40-week line.", { symbol: "KO", kind: "line", to: "above" })).toBe(true);
    expect(tells("KO crossed below its 40-week line.", { symbol: "KO", kind: "line", to: "above" })).toBe(false);
    expect(tells("A new BUY signal, in the week of 9 March.", { symbol: "SPY", kind: "signal", signal: "BUY", week: "2026-03-09" })).toBe(true);
    expect(tells("EURUSD=X is new on the list.", { symbol: "EURUSD=X", kind: "new" })).toBe(true);
    expect(tells("Earnings due Dec 16.", { symbol: "KO", kind: "earnings", date: "2026-12-16", estimate: true })).toBe(false);
    expect(tells("Earnings due Dec 16 (estimated).", { symbol: "KO", kind: "earnings", date: "2026-12-16", estimate: true })).toBe(true);
  });

  it("reads a symbol's lines from the changes section only, through to the next symbol", () => {
    const answer = "| KO | 1X Add |\n\n## Changes since 2026-12-10\n\n- **KO:** a filing:\n  - 10-Q: link\n- **ORCL:** earnings.";
    const found = blocks(answer, ["KO", "ORCL"]);
    expect(found.get("KO")).toBe("- **KO:** a filing:\n  - 10-Q: link\n");
    expect(found.get("ORCL")).toBe("- **ORCL:** earnings.\n");
  });
});
