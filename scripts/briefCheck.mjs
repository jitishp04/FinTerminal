// Checks a brief's figures and quotes against what Claude wrote it from, as `npm run brief` does before saving it and
// the eval's brief set does to grade it.
// - Figures, against the report: a line that names a symbol, or is under one, may state only that symbol's, i.e. its
//   close, within rounding, the percentages in its row, and its DCA zone or one its changes name. So a figure that's made
//   up, or put under another symbol, is caught. A line under no symbol may state any symbol's. Links and quotes aren't read.
// - Dates, against the report's and the filings' for that symbol.
// - A table, as the script writes the brief's own.
// - Quotes, against the filings' passages search_filings gave: each must be in a passage word for word, with that
//   passage's link on its line, under the symbol whose filing it is.
import { namesZone } from "../evals/grade.mjs";

/** A link's address, up to the bracket Markdown closes it with. */
const LINK = /https?:\/\/[^\s)"]+/g;
/** A percentage, with its sign if it has one: "+9%", "-34%", "6.5 %". */
const PERCENT = /([+\-−]?)(\d+(?:\.\d+)?)\s?%/g;
const SIGNED = /([+\-−]?)(\d+(?:\.\d+)?)/g;
/** A close and its currency, as the brief's table gives it: "339.25 USD". */
const CLOSE = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?([A-Z]{3})\b/g;
/** An amount in dollars, as filings give them: "$115.8 billion". A close may be written so too. */
const DOLLARS = /\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/g;
/** A date as the report gives them: "2026-12-14". */
const DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
/** A zone as a brief names it: "2X", "4×", "Light trim". */
const ZONE = /\b[1-4]\s?[x×](?![a-z])|\b(?:light|strong) trim\b/gi;

const places = (number) => number.split(".")[1]?.length ?? 0;
/** Whether `shown`, written to `decimals` places, is `value` rounded. */
const roundsTo = (shown, value, decimals) => Math.abs(shown - value) <= 0.5 * 10 ** -decimals + 1e-9;
/** Every string in `value`, however deep. */
const stringsIn = (value) => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(stringsIn) : []);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a brief may say about `row`'s symbol. */
function allowed(row, { date, comparedWith, changes = [], latestResults = [] }, passages) {
  const own = ({ symbol }) => symbol === row.symbol;
  // Every number in a text with a %: THS gives its earnings weeks as "+1  +2  +5  +2 %", one % for four figures.
  const percents = stringsIn(row)
    .filter((text) => text.includes("%"))
    .flatMap((text) => [...text.matchAll(SIGNED)].map(([, sign, number]) => (sign && sign !== "+" ? -1 : 1) * Number(number)));
  // DCA's own percentages, e.g. belowHigh52wPct, have their direction in their name, so either sign may be written.
  for (const [key, value] of Object.entries(row.dca ?? {})) if (key.endsWith("Pct") && typeof value === "number") percents.push(value, -value);
  const zones = [row.dca?.zone, ...changes.filter((change) => own(change) && change.kind === "zone").flatMap(({ from, to }) => [from, to])];
  const dates = stringsIn([row, date, comparedWith, changes.filter(own), latestResults.filter(own), passages.filter(own).map(({ filed }) => filed)]);
  return { symbol: row.symbol, percents, dates, zones: zones.filter(Boolean), close: row.thesis?.close, currency: row.thesis?.currency };
}

/** Whether `line` names `symbol`, as a whole symbol: "KO" in "| KO |" or "**KO:**", not in "KOF". */
export const namesSymbol = (line, symbol) => new RegExp(`(?<![A-Za-z0-9.^=-])${escape(symbol)}(?![A-Za-z0-9=-]|\\.[A-Za-z])`).test(line);

/** The passages of filings a run's searches gave it, as search_filings returns them. */
export const passagesOf = (run) => run.calls.filter(({ name, isError }) => name === "search_filings" && !isError).flatMap(({ output }) => output?.passages ?? []);

/** A text's words alone, for comparing a quote: whatever its line breaks, its marks, or Markdown's backslashes. */
const plain = (text) => text.replace(/\\(?=[^\w\s])/g, "").replace(/["“”]/g, "").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
/** A quote's words, without the full stop its sentence may lend it. */
const quoted = (quote) => plain(quote).replace(/[\s.,;:]+$/, "");

/**
 * What `line` quotes, without the marks. A quote may hold marks of its own, as in 'Oracle Corporation ("Oracle") held',
 * so all from the first mark to the last is one quote if `known` knows it, and otherwise each pair of marks is.
 */
function quotesIn(line, known) {
  const marks = [...line.matchAll(/["“”]/g)].map(({ index }) => index);
  if (marks.length < 2) return [];
  const whole = line.slice(marks[0] + 1, marks.at(-1));
  if (marks.length % 2 === 1 || known(whole)) return [whole];
  return marks.flatMap((mark, i) => (i % 2 === 0 ? [line.slice(mark + 1, marks[i + 1])] : []));
}

/** What's wrong with `quote`, on a line with `links` under `symbols`, or undefined. */
function quoteProblem(quote, links, symbols, passages) {
  const from = passages.filter(({ text }) => plain(text).includes(quoted(quote)));
  const shown = `the quote "${quote.length > 80 ? `${quote.slice(0, 80)}…` : quote}"`;
  if (from.length === 0) return `${shown} isn't word for word in a passage search_filings gave.`;
  const own = from.filter(({ symbol }) => symbols.includes(symbol));
  if (own.length === 0) return `${shown} is from ${from[0].symbol}'s filing.`;
  if (!own.some(({ url }) => links.includes(url))) return `${shown} needs its passage's link on its line: ${own[0].url}`;
}

/**
 * What in `text` the report and the filings' `passages` don't back up, each as a sentence saying what's wrong, for
 * Claude to fix and for the warning on a brief that's still wrong. None means every figure and quote checks out.
 */
export function checkBrief(text, report, passages = []) {
  const rows = (report.rows ?? []).map((row) => allowed(row, report, passages));
  const inReport = stringsIn(report).map(plain);
  const known = (quote) => [...inReport, ...passages.map((passage) => plain(passage.text))].some((each) => each.includes(quoted(quote)));
  const mismatches = [];
  if (/^\s*\|/m.test(text)) mismatches.push("Claude wrote a table of its own. FinTerminal writes the brief's table.");
  // The rows of the symbols the last line to name one named: what's on the line under "**KO**" is KO's.
  let under = [];
  for (const raw of text.split("\n")) {
    const links = [...raw.matchAll(LINK)].map(([link]) => link.replace(/[.,;:]+$/, ""));
    const linkless = raw.replace(LINK, "");
    const quotes = quotesIn(linkless, known);
    const line = quotes.reduce((rest, quote) => rest.replace(quote, () => ""), linkless);
    const named = rows.filter(({ symbol }) => namesSymbol(line, symbol));
    if (named.length > 0) under = named;
    const symbols = under.map(({ symbol }) => symbol);
    const who = symbols.join(", ") || "A line under no symbol";
    for (const quote of quotes) {
      // The report's own words, such as a trend's name, need no link.
      if (inReport.some((each) => each.includes(quoted(quote)))) continue;
      const problem = quoteProblem(quote, links, symbols, passages);
      if (problem) mismatches.push(`${who}: ${problem}`);
    }
    const scope = under.length > 0 ? under : rows;
    const whose = under.length === 1 ? `${who}'s row` : "the report";
    for (const [written, sign, number] of line.matchAll(PERCENT)) {
      const shown = Number(number);
      const matches = (value) => (sign ? roundsTo(sign === "+" ? shown : -shown, value, places(number)) : roundsTo(shown, Math.abs(value), places(number)));
      if (!scope.some(({ percents }) => percents.some(matches))) mismatches.push(`${who}: ${written.trim()} isn't in ${whose}.`);
    }
    for (const [written] of line.matchAll(ZONE)) {
      if (scope.some(({ zones }) => zones.some((zone) => namesZone(written, zone).pass))) continue;
      const zones = [...new Set(scope.flatMap(({ zones }) => zones))];
      mismatches.push(`${who}: the zone ${written} isn't ${under.length === 1 ? `${who}'s` : "theirs"} (the report has ${zones.join(", ") || "no zone"}).`);
    }
    for (const [written] of line.matchAll(DATE)) {
      if (!scope.some(({ dates }) => dates.includes(written))) mismatches.push(`${who}: the date ${written} isn't one the report gives${symbols.length > 0 ? ` for ${who}` : ""}.`);
    }
    for (const [written, number, currency] of line.matchAll(CLOSE)) {
      const closes = scope.filter((row) => row.currency === currency && typeof row.close === "number");
      // Not a close in a currency these symbols trade in, e.g. "2 SEC filings".
      if (closes.length === 0) continue;
      if (!closes.some(({ close }) => roundsTo(Number(number.replaceAll(",", "")), close, places(number)))) {
        mismatches.push(`${who}: the close ${written} isn't the report's (${closes.map(({ close, currency }) => `${close} ${currency}`).join(", ")}).`);
      }
    }
    for (const [written, number] of line.matchAll(DOLLARS)) {
      const isClose = ({ close, currency }) => currency === "USD" && roundsTo(Number(number.replaceAll(",", "")), close, places(number));
      if (!scope.some(isClose)) mismatches.push(`${who}: ${written} isn't in ${whose}. A filing's figures belong inside a quote from it.`);
    }
  }
  return [...new Set(mismatches)];
}
