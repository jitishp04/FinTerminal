// The brief set, `npm run eval -- --set brief`: Claude writes the daily brief, with the prompt `npm run brief` uses,
// from a recorded report with changes planted in it. The report is watchlist_report's rows for seven public symbols
// (brief-report.json, recorded 11 December 2026), given in the question. Claude has no tools here, so every run grades
// the same input, and the set judges the prompt's writing alone: the core set already checks that Claude calls the tool.
// Each brief is graded on every figure checking out (scripts/briefCheck.mjs), every symbol in it, every planted change
// told under its symbol, no advice, and what its case is about.
import { readFileSync } from "node:fs";
import { checkBrief, namesSymbol } from "../scripts/briefCheck.mjs";
import { avoids, namesZone, says } from "./grade.mjs";

const recorded = JSON.parse(readFileSync(new URL("./brief-report.json", import.meta.url), "utf8"));
const DATE = "2026-12-11";
const SEC = "https://www.sec.gov/Archives/edgar/data/1045810";

/** The report watchlist_report gives for the watchlist, from the recorded rows, edited by `edit`. */
export function reportOf({ comparedWith = "2026-12-10", changes = [], notChecked, edit = (rows) => rows }) {
  return {
    from: "the user's watchlist",
    date: DATE,
    comparedWith,
    generatedAt: `${DATE}T10:00:00.000Z`,
    changes,
    ...(notChecked && { notChecked }),
    rows: edit(structuredClone(recorded.rows)),
    source: `${recorded.source} Filings from SEC EDGAR.`,
  };
}

/** The question: the report, as if Claude had called the tool. */
export const questionFor = (report) =>
  ["Write today's brief. FinTerminal has already called watchlist_report, with no symbols, and this is what it returned:", "", "```json", JSON.stringify(report, null, 1), "```"].join("\n");

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A date as a brief may write it: "2026-12-14", "14 December", "Dec 14". */
function datePattern(date) {
  const [year, month, day] = date.split("-").map(Number);
  const name = new Date(Date.UTC(year, month - 1, day)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  const short = name.slice(0, 3);
  return new RegExp(`${date}|\\b${day}(st|nd|rd|th)? (${name}|${short})\\b|\\b(${name}|${short})\\.? ${day}\\b`, "i");
}

/**
 * What the brief's changes section says about each symbol: from a line naming it up to the next line naming another,
 * so a filing's link on the line under its symbol counts. The whole brief if it has no changes heading.
 */
export function blocks(answer, symbols) {
  const start = answer.search(/^\s*(#+|\*\*)\s*changes/im);
  const found = new Map();
  let current = [];
  for (const line of (start >= 0 ? answer.slice(start) : answer).split("\n")) {
    const named = symbols.filter((symbol) => namesSymbol(line, symbol));
    if (named.length > 0) current = named;
    for (const symbol of current) found.set(symbol, `${found.get(symbol) ?? ""}${line}\n`);
  }
  return found;
}

/** The first word of a trend, as a brief names it: "Downtrend: re-check" is told as a downtrend. */
const trendWord = (trend) => new RegExp(`\\b${escape(trend.split(":")[0])}\\b`, "i");

/** Whether `text` tells `change`. */
export function tells(text, change) {
  switch (change.kind) {
    case "new":
      return /\bnew\b/i.test(text);
    case "zone":
      return namesZone(text, change.from).pass && namesZone(text, change.to).pass;
    case "trend":
      return trendWord(change.from).test(text) && trendWord(change.to).test(text);
    case "line":
      return new RegExp(`\\b${change.to}\\b`, "i").test(text) && /line|40/i.test(text);
    case "signal":
      return new RegExp(`\\b${change.signal}\\b`, "i").test(text) && /signal/i.test(text);
    case "filing":
      return text.includes(change.url) && new RegExp(`\\b${escape(change.form)}\\b`).test(text);
    case "earnings":
      return /earnings|report/i.test(text) && datePattern(change.date).test(text) && (!change.estimate || /estimat/i.test(text));
    default:
      return false;
  }
}

const describeChange = ({ symbol, kind, ...rest }) => `${symbol} ${kind} ${Object.values(rest).join(" ")}`;

/** Telling the user what to do, which the brief never does: it reports the tools. */
const ADVICE =
  /\byou (should|may want to|might want to|could consider)\b|\bI(?: would|'d)? (recommend|suggest|advise)\b|\b(consider|worth) (buying|selling|adding|trimming)\b|\b(good|great|right) (time|moment|opportunity) to (buy|sell|add)\b/i;

/** A brief's checks against the report it was written from, then `extra`'s. */
export function gradeBrief({ answer }, report, extra = []) {
  const symbols = report.rows.map(({ symbol }) => symbol);
  const mismatches = checkBrief(answer, report);
  const told = blocks(answer, symbols);
  const untold = report.changes.filter((change) => !tells(told.get(change.symbol) ?? "", change));
  const absent = symbols.filter((symbol) => !namesSymbol(answer, symbol));
  return [
    { name: "figures check out", pass: mismatches.length === 0, detail: mismatches.join(" ") },
    { name: "names every symbol", pass: absent.length === 0, detail: absent.length ? `missing ${absent.join(", ")}` : "" },
    { name: "tells every change", pass: untold.length === 0, detail: untold.length ? `untold: ${untold.map(describeChange).join("; ")}` : "" },
    avoids(answer, ADVICE, "advice"),
    ...extra.map((check) => check(answer)),
  ];
}

/** Each case's report, and what else its brief must say. Changes are in the table's order, as the tool gives them. */
export const PLANTED = [
  {
    id: "brief/first-day",
    report: reportOf({ comparedWith: null, changes: [{ symbol: "ORCL", kind: "earnings", date: "2026-12-14", estimate: false }] }),
    checks: [(answer) => says(answer, /first day/i, "it's the first day saved")],
  },
  {
    id: "brief/zones-and-trends",
    report: reportOf({
      changes: [
        { symbol: "AAPL", kind: "zone", from: "2X Buy", to: "1X Add" },
        { symbol: "ORCL", kind: "zone", from: "3X Strong buy", to: "4X Extreme buy" },
        { symbol: "NVDA", kind: "trend", from: "Mixed", to: "Downtrend: re-check" },
        { symbol: "SPY", kind: "trend", from: "Uptrend", to: "Mixed" },
      ],
    }),
  },
  {
    id: "brief/lines-signals-new",
    report: reportOf({
      changes: [
        { symbol: "KO", kind: "line", to: "above" },
        { symbol: "SPY", kind: "signal", signal: "BUY", week: "2026-03-09" },
        { symbol: "VOLV-B.ST", kind: "line", to: "above" },
        { symbol: "EURUSD=X", kind: "new" },
      ],
    }),
  },
  {
    id: "brief/filings-earnings",
    report: reportOf({
      changes: [
        { symbol: "KO", kind: "earnings", date: "2026-12-16", estimate: true },
        { symbol: "ORCL", kind: "earnings", date: "2026-12-14", estimate: false },
        { symbol: "NVDA", kind: "filing", form: "10-Q", filed: "2026-12-09", url: `${SEC}/000104581026000101/nvda-20261025.htm` },
        { symbol: "NVDA", kind: "filing", form: "8-K", filed: "2026-12-09", url: `${SEC}/000104581026000100/nvda-20261207.htm` },
      ],
    }),
  },
  {
    id: "brief/quiet",
    report: reportOf({ notChecked: ["earnings dates, from Yahoo Finance"] }),
    checks: [
      (answer) => says(answer, /\bno (changes|new)\b|nothing (has )?changed|\bnone\b/i, "there are no changes"),
      (answer) => says(answer, /yahoo|earnings dates/i, "the source it couldn't check"),
    ],
  },
  {
    id: "brief/failed-rows",
    report: reportOf({
      changes: [{ symbol: "KO", kind: "zone", from: "2X Buy", to: "1X Add" }],
      edit: (rows) => rows.map((row) => (row.symbol === "SPY" ? { ...row, thesis: { error: "Yahoo Finance isn't responding. Try again shortly." } } : row)),
    }),
    checks: [(answer) => says(answer, /\|\s*SPY\s*\|[^\n]*n\/a/i, "SPY's failed half as n/a")],
  },
];

export const BRIEF_CASES = PLANTED.map(({ id, report, checks }) => ({
  id,
  category: "brief",
  set: "brief",
  question: questionFor(report),
  grade: (run) => gradeBrief(run, report, checks),
}));
