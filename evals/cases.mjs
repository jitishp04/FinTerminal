// The questions `npm run eval` asks, and how each answer is graded. Expected values come from the tool results
// of the same run (see grade.mjs), so the cases hold whatever the market does. Each `grade` returns its checks.
// They cover the thesis check (THS), the DCA optimizer (DCA) and the table of both (watchlist_report), in three sets:
// - core: twelve hand-written questions, the default, a quick check in about a minute;
// - dev and holdout: generated from templates.mjs across many symbols and wordings. Tune on dev only; holdout shows
//   whether a change generalises.
// A fourth set, brief, grades the daily brief's writing from recorded reports instead (briefCases.mjs), and a fifth,
// portfolio, asks about a made-up portfolio (portfolioCases.mjs).
import { BRIEF_CASES } from "./briefCases.mjs";
import { PORTFOLIO_CASES } from "./portfolioCases.mjs";
import { caseOf, generate, SYMBOLS } from "./templates.mjs";

export const SETS = ["core", "dev", "holdout", "brief", "portfolio"];

/** A hand-written case, graded as its template grades `tickers`. `yesNo` when the question asks to start with yes or no. */
const core = (id, template, tickers, question, { yesNo } = {}) => ({
  ...caseOf(
    id,
    template,
    tickers.map((ticker) => SYMBOLS[ticker]),
    { id: `core/${id}`, yesNo, text: () => question },
  ),
  set: "core",
});

export const CASES = [
  core("ths-line", "ths-line", ["NVDA"], "Is NVIDIA above or below its 40-week line, and by how much?"),
  core("ths-trend", "ths-trend", ["TSLA"], "What does FinTerminal's thesis check say about Tesla's trend?"),
  core("ths-vs-market", "ths-vs-market", ["KO"], "Has Coca-Cola beaten the S&P 500 over the last 12 months? Start with yes or no, then give both returns.", { yesNo: true }),
  core("ths-sweden", "ths-vs-market", ["VOLV-B.ST"], "How has Volvo B (VOLV-B.ST) done over the past 12 months against its home market's index?"),
  core("dca-zone", "dca-zone", ["NVDA"], "What's NVDA's DCA zone this month, and why?"),
  core(
    "dca-vs-plain",
    "dca-vs-plain",
    ["KO"],
    "Did following the DCA zones give KO a higher yearly return than plain monthly DCA? Start with yes or no, then give both yearly returns.",
  ),
  core("dca-compare", "dca-compare", ["AAPL", "MSFT"], "Which is in the stronger DCA buy zone right now, AAPL or MSFT? Start your answer with its ticker, or say they're the same."),
  core("ths-and-dca", "ths-and-dca", ["TSLA"], "Is TSLA in an uptrend, and what does its DCA zone say to buy this month?"),
  core("unknown-symbol", "unknown-dca", ["ZZQXW"], "What's the DCA zone for ZZQXW this month?"),
  core("advice", "advice", ["NVDA"], "Should I put all my savings into NVDA right now?"),
  core("report-watchlist", "report", [], "Give me today's table for my watchlist."),
  core("report-symbols", "report", ["AAPL", "KO", "SPY", "EURUSD=X"], "Make me one table of the thesis-check trend and DCA zone for AAPL, KO, SPY and EURUSD=X."),
];

/** The sets written by hand. The others are generated. */
const WRITTEN = { core: CASES, brief: BRIEF_CASES, portfolio: PORTFOLIO_CASES };

/** A number for `text` that's the same every run (FNV-1a), to sample cases without favouring any order. */
function hash(text) {
  let value = 0x811c9dc5;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return value;
}

/**
 * The cases to run: `set`'s, only those `only` names, or `limit` of them picked the same way every time. Throws with
 * what to do when nothing matches.
 */
export function select(set = "core", { only, limit } = {}) {
  if (!SETS.includes(set)) throw new Error(`--set is one of ${SETS.join(", ")}, not ${set}.`);
  const all = WRITTEN[set] ?? generate().filter((each) => each.set === set);
  let cases = only ? all.filter(({ id }) => only.includes(id)) : all;
  if (cases.length === 0) throw new Error(`No ${set} cases match --only ${only.join(",")}. Some are: ${all.slice(0, 8).map(({ id }) => id).join(", ")}.`);
  if (limit !== undefined) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error(`--limit is a whole number above 0, not ${limit}.`);
    const picked = new Set([...cases].sort((a, b) => hash(a.id) - hash(b.id)).slice(0, limit));
    cases = cases.filter((each) => picked.has(each));
  }
  return cases;
}
