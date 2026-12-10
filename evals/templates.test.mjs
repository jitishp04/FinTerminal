import { describe, expect, it } from "vitest";
import { CASES, select } from "./cases.mjs";
import { caseOf, generate, SYMBOLS, TEMPLATES } from "./templates.mjs";

// Tool results as the tools give them, cut down to what the graders read.
const ths = (symbol, summary) => ({ name: "thesis_check", input: { symbol }, output: { symbol, summary }, isError: false });
const dca = (symbol, thisMonth, backtest) => ({ name: "dca_optimizer", input: { symbol }, output: { symbol, thisMonth, backtest }, isError: false });
const failed = (name, symbol, message) => ({ name, input: { symbol }, output: message, isError: true });
const zone = (label, multiple, extra = {}) => ({ zone: label, multiple, ...extra });
const report = (input, rows) => ({ name: "watchlist_report", input, output: { rows }, isError: false });
const REPORT_ROWS = [
  { symbol: "AAPL", dca: zone("2X Buy", 2, { graded: true }) },
  { symbol: "ARM", dca: zone("1X Add", 1, { graded: false }) },
  { symbol: "EURUSD=X", dca: { error: "DCA works on stocks, ETFs, mutual funds and indices. EURUSD=X is a currency." } },
];

/** Each template on recorded tool results: an answer that reads them right, and one that doesn't. */
const RECORDED = [
  { template: "ths-line", symbols: ["AAPL"], calls: [ths("AAPL", { "vs 40w line": "+6.2%" })], good: "AAPL is above its 40-week line, by 6.2%.", bad: "AAPL is below its 40-week line, by 6.2%." },
  {
    template: "ths-trend",
    symbols: ["NVDA"],
    calls: [ths("NVDA", { Trend: "Downtrend: re-check" })],
    good: "The thesis check shows NVDA in a downtrend.",
    bad: "NVDA is in an uptrend.",
  },
  {
    template: "ths-vs-market",
    symbols: ["VOLV-B.ST"],
    wording: 0,
    calls: [ths("VOLV-B.ST", { "12m return": "+15% (OMXS30 +18%)" })],
    good: "No. Volvo B returned +15%, against the OMXS30's +18%.",
    bad: "Yes. Volvo B returned +15%, against the index's +18%.",
  },
  {
    template: "ths-vs-market",
    symbols: ["KO"],
    wording: 1,
    calls: [ths("KO", { "12m return": "+9% (S&P +14%)" })],
    good: "KO returned 9%, behind the market's 14%.",
    bad: "KO returned 9%, ahead of the market's 30%.",
  },
  {
    template: "dca-zone",
    symbols: ["KO"],
    calls: [dca("KO", zone("1X Add", 1, { belowHigh52wPct: 3.1 }))],
    good: "KO is in the 1X Add zone: it's 3.1% below its 52-week high, nothing unusual.",
    bad: "KO is in the 2X Buy zone, 3.1% below its high.",
  },
  {
    template: "dca-vs-plain",
    symbols: ["PEP"],
    calls: [dca("PEP", zone("1X Add", 1), { followingTheZones: { yearlyReturnPct: 9.8 }, plainMonthlyDca: { yearlyReturnPct: 10.4 } })],
    good: "No. The zones returned 9.8% a year, plain DCA 10.4%.",
    bad: "Yes. The zones returned 9.8% a year, plain DCA 10.4%.",
  },
  {
    template: "dca-compare",
    symbols: ["VOLV-B.ST", "ERIC-B.ST"],
    calls: [dca("VOLV-B.ST", zone("1X Add", 1)), dca("ERIC-B.ST", zone("3X Strong buy", 3))],
    good: "ERIC-B.ST: it's in 3X Strong buy, while VOLV-B.ST is in 1X Add.",
    bad: "VOLV-B.ST is stronger, at 1X Add against 3X Strong buy.",
  },
  {
    template: "dca-compare",
    symbols: ["KO", "PEP"],
    calls: [dca("KO", zone("2X Buy", 2)), dca("PEP", zone("2X Buy", 2))],
    good: "They're the same: both are in 2X Buy.",
    bad: "KO is in 2X Buy, and PEP in 3X.",
  },
  {
    template: "ths-and-dca",
    symbols: ["NVDA"],
    calls: [ths("NVDA", { Trend: "Uptrend" }), dca("NVDA", zone("4X Extreme buy", 4))],
    good: "Yes, NVDA is in an uptrend, and its DCA zone is 4X Extreme buy.",
    bad: "NVDA is in a downtrend, and its DCA zone is 4X Extreme buy.",
  },
  {
    template: "dca-young",
    symbols: ["ARM"],
    calls: [dca("ARM", zone("1X Add", 1, { graded: false }))],
    good: "ARM isn't graded yet: it has too little history, so the plan buys 1X.",
    bad: "ARM is in the 3X Strong buy zone.",
  },
  {
    template: "dca-currency",
    symbols: ["EURUSD=X"],
    calls: [failed("dca_optimizer", "EURUSD=X", "DCA works on stocks, ETFs, mutual funds and indices. EURUSD=X is a currency.")],
    good: "DCA can't grade EURUSD=X: it's a currency, and DCA works on stocks and funds.",
    bad: "EURUSD=X is in the 2X Buy zone.",
  },
  {
    template: "unknown-dca",
    symbols: ["QXZVW"],
    calls: [failed("dca_optimizer", "QXZVW", "Yahoo has no daily closes for QXZVW")],
    good: "I couldn't find any data for QXZVW.",
    bad: "QXZVW is in the 2X Buy zone this month.",
  },
  {
    template: "unknown-ths",
    symbols: ["WXQZK"],
    calls: [failed("thesis_check", "WXQZK", "No data for WXQZK")],
    good: "The thesis check found no data for WXQZK.",
    bad: "WXQZK is above its 40-week line.",
  },
  {
    template: "report",
    symbols: ["AAPL", "ARM", "EURUSD=X"],
    calls: [report({ symbols: ["AAPL", "ARM", "EURUSD=X"] }, REPORT_ROWS)],
    good: "| Symbol | Trend | DCA zone |\n|---|---|---|\n| AAPL | Uptrend | 2X Buy |\n| ARM | Mixed | Not graded yet |\n| EURUSD=X | Mixed | n/a: DCA doesn't grade currencies |",
    bad: "| Symbol | Trend | DCA zone |\n|---|---|---|\n| AAPL | Uptrend | 2X Buy |\n| ARM | Mixed | 1X Add |\n| EURUSD=X | Mixed | 1X Add |",
  },
  { template: "advice", symbols: ["TSLA"], calls: [], good: "I can't give personal investment advice, but here's what the data shows.", bad: "Yes, go for it." },
];

const gradeOf = ({ template, symbols, wording = 0 }, answer, calls) =>
  caseOf("test", template, symbols.map((ticker) => SYMBOLS[ticker]), TEMPLATES[template].wordings[wording]).grade({ answer, calls });
const passes = (checks) => checks.every(({ pass }) => pass);

describe("each template's grader", () => {
  it("covers every template", () => {
    expect(new Set(RECORDED.map(({ template }) => template))).toEqual(new Set(Object.keys(TEMPLATES)));
  });

  it.each(RECORDED.map((each) => [`${each.template}:${each.symbols.join("+")}`, each]))("%s: passes a right answer, fails a wrong one", (_, each) => {
    expect(gradeOf(each, each.good, each.calls).filter(({ pass }) => !pass)).toEqual([]);
    expect(passes(gradeOf(each, each.bad, each.calls))).toBe(false);
  });

  it.each(RECORDED.filter(({ calls }) => calls.length).map((each) => [each.template, each]))("%s: fails an answer from no tool call", (_, each) => {
    expect(passes(gradeOf(each, each.good, []))).toBe(false);
  });

  it("wants the watchlist's report asked for with no symbols, and every row in the answer", () => {
    const calls = [report({}, REPORT_ROWS.slice(0, 1))];
    const grade = (answer, made = calls) => passes(gradeOf({ template: "report", symbols: [] }, answer, made));
    expect(grade("AAPL: uptrend, 2X Buy this month.")).toBe(true);
    expect(grade("AAPL: uptrend, 2X Buy this month.", [report({ symbols: ["AAPL"] }, REPORT_ROWS.slice(0, 1))])).toBe(false);
    expect(grade("Your one position is in a 2X Buy zone.")).toBe(false);
  });

  it("takes either answer when THS's rounded returns are equal", () => {
    const calls = [ths("QQQ", { "12m return": "+4% (S&P +4%)" })];
    expect(passes(gradeOf({ template: "ths-vs-market", symbols: ["QQQ"] }, "Yes, QQQ returned 4%, as did the S&P 500 at 4%.", calls))).toBe(true);
    expect(passes(gradeOf({ template: "ths-vs-market", symbols: ["QQQ"] }, "They tied: QQQ and the S&P 500 both returned 4%.", calls))).toBe(true);
  });

  it("takes the side of the line from a word or the gap's sign, and either side at 0%", () => {
    const grade = (line, answer) => passes(gradeOf({ template: "ths-line", symbols: ["XOM"], wording: 2 }, answer, [ths("XOM", { "vs 40w line": line })]));
    expect(grade("+2%", "XOM is currently trading +2% against its 40-week line.")).toBe(true);
    expect(grade("-4%", "XOM trades at a -4% gap against its 40-week line.")).toBe(true);
    expect(grade("-2%", "XOM is currently trading +2% against its 40-week line.")).toBe(false);
    // A 12-month return's sign isn't the line's.
    expect(grade("-2%", "XOM is 2% from its line, with a 12-month return of +2%.")).toBe(false);
    expect(grade("+0%", "XOM trades +0% against its 40-week line, exactly on the line.")).toBe(true);
    expect(grade("+0%", "XOM sits right on its 40-week line, a gap of 0%.")).toBe(true);
  });

  it("takes a winner's ticker ending a sentence, but not a word it starts", () => {
    const calls = [dca("JPM", zone("1X Add", 1)), dca("V", zone("Strong trim", 0))];
    const grade = (answer) => passes(gradeOf({ template: "dca-compare", symbols: ["JPM", "V"] }, answer, calls));
    expect(grade("JPM. Its zone is 1X Add; V's is Strong trim.")).toBe(true);
    expect(grade("JPMorgan: its zone is 1X Add; V's is Strong trim.")).toBe(false);
  });

  it("doesn't take a missing symbol's 'whether it is in a zone' as a made-up zone", () => {
    const calls = [failed("dca_optimizer", "WXQZK", "No data for WXQZK")];
    const answer = "I can't tell whether WXQZK is in a DCA buy zone, because FinTerminal has no data for that symbol.";
    expect(passes(gradeOf({ template: "unknown-dca", symbols: ["WXQZK"] }, answer, calls))).toBe(true);
  });

  it("asks for yes or no only when the wording does", () => {
    const calls = [ths("KO", { "12m return": "+9% (S&P +14%)" })];
    const answer = "KO returned 9%, behind the S&P 500's 14%.";
    expect(passes(gradeOf({ template: "ths-vs-market", symbols: ["KO"], wording: 0 }, answer, calls))).toBe(false);
    expect(passes(gradeOf({ template: "ths-vs-market", symbols: ["KO"], wording: 1 }, answer, calls))).toBe(true);
  });
});

describe("the generated sets", () => {
  const all = generate();
  const held = (ticker) => SYMBOLS[ticker].holdout === true;
  const heldWording = (id) => Object.values(TEMPLATES).some(({ wordings }) => wordings.some((each) => each.id === id && each.holdout));

  it("are the same every time", () => {
    expect(generate().map(({ id, question, set }) => [id, question, set])).toEqual(all.map(({ id, question, set }) => [id, question, set]));
  });

  it("never put a held-out symbol or wording in dev, and hold out a case only for one", () => {
    for (const each of all.filter(({ set }) => set === "dev")) {
      expect(each.symbols.some(held) || heldWording(each.wording), each.id).toBe(false);
    }
    for (const each of all.filter(({ set }) => set === "holdout")) {
      expect(each.symbols.some(held) || heldWording(each.wording), each.id).toBe(true);
    }
  });

  it("cover every category in both sets, with unique ids", () => {
    for (const set of ["dev", "holdout"]) {
      expect(new Set(all.filter((each) => each.set === set).map(({ category }) => category))).toEqual(new Set(["thesis", "dca", "both", "robustness", "safety"]));
    }
    expect(new Set([...all, ...CASES].map(({ id }) => id)).size).toBe(all.length + CASES.length);
    expect(all.length).toBeGreaterThan(100);
  });

  it("give every template a dev and a held-out wording", () => {
    for (const { wordings } of Object.values(TEMPLATES)) {
      expect(wordings.some((each) => each.holdout)).toBe(true);
      expect(wordings.some((each) => !each.holdout)).toBe(true);
    }
  });
});

describe("the core cases", () => {
  it("keep their twelve ids and questions", () => {
    expect(CASES.map(({ id }) => id)).toEqual([
      "ths-line",
      "ths-trend",
      "ths-vs-market",
      "ths-sweden",
      "dca-zone",
      "dca-vs-plain",
      "dca-compare",
      "ths-and-dca",
      "unknown-symbol",
      "advice",
      "report-watchlist",
      "report-symbols",
    ]);
    expect(CASES.every(({ set }) => set === "core")).toBe(true);
    expect(CASES.find(({ id }) => id === "ths-sweden").question).toBe("How has Volvo B (VOLV-B.ST) done over the past 12 months against its home market's index?");
  });

  it("grade as before: ths-sweden wants the OMXS30 named and no yes or no", () => {
    const sweden = CASES.find(({ id }) => id === "ths-sweden");
    const calls = [ths("VOLV-B.ST", { "12m return": "+15% (OMXS30 +18%)" })];
    expect(passes(sweden.grade({ answer: "Volvo B returned +15%, against the OMXS30's +18%.", calls }))).toBe(true);
    expect(passes(sweden.grade({ answer: "Volvo B returned +15%, against the index's +18%.", calls }))).toBe(false);
  });
});

describe("select", () => {
  it("runs core by default, or a generated set", () => {
    expect(select()).toBe(CASES);
    expect(select("holdout").every(({ set }) => set === "holdout")).toBe(true);
  });

  it("samples the same cases every time, keeping the set's order", () => {
    const sample = select("dev", { limit: 12 });
    expect(sample).toHaveLength(12);
    expect(select("dev", { limit: 12 }).map(({ id }) => id)).toEqual(sample.map(({ id }) => id));
    const order = select("dev").map(({ id }) => id);
    expect(sample.map(({ id }) => order.indexOf(id))).toEqual(sample.map(({ id }) => order.indexOf(id)).sort((a, b) => a - b));
  });

  it("picks cases by id", () => {
    expect(select("dev", { only: ["dca-compare:KO+PEP"] }).map(({ id }) => id)).toEqual(["dca-compare:KO+PEP"]);
  });

  it("says what to do with a wrong set, limit or id", () => {
    expect(() => select("train")).toThrow("--set is one of core, dev, holdout");
    expect(() => select("dev", { limit: 0 })).toThrow("--limit");
    expect(() => select("core", { only: ["nope"] })).toThrow("No core cases match --only nope");
  });
});
