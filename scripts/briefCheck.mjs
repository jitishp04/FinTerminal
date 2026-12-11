// Checks a brief's figures against the report Claude wrote it from, as `npm run brief` does before saving it and the
// eval's brief set does to grade it. A line that names a symbol may state only that symbol's figures: its close,
// within rounding, the percentages in its row, and its DCA zone or one its changes name. So a figure that's made up,
// or put on another symbol's row, is caught. A line that names no symbol may state any symbol's. Links aren't read.
import { namesZone } from "../evals/grade.mjs";

const LINK = /https?:\/\/\S+/g;
/** A percentage, with its sign if it has one: "+9%", "-34%", "6.5 %". */
const PERCENT = /([+\-−]?)(\d+(?:\.\d+)?)\s?%/g;
const SIGNED = /([+\-−]?)(\d+(?:\.\d+)?)/g;
/** A close and its currency, as the brief's table gives it: "339.25 USD". */
const CLOSE = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?([A-Z]{3})\b/g;
/** A zone as a brief names it: "2X", "4×", "Light trim". */
const ZONE = /\b[1-4]\s?[x×](?![a-z])|\b(?:light|strong) trim\b/gi;

const places = (number) => number.split(".")[1]?.length ?? 0;
/** Whether `shown`, written to `decimals` places, is `value` rounded. */
const roundsTo = (shown, value, decimals) => Math.abs(shown - value) <= 0.5 * 10 ** -decimals + 1e-9;
/** Every string in `value`, however deep. */
const stringsIn = (value) => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(stringsIn) : []);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a brief may say about `row`'s symbol. */
function allowed(row, changes) {
  // Every number in a text with a %: THS gives its earnings weeks as "+1  +2  +5  +2 %", one % for four figures.
  const percents = stringsIn(row)
    .filter((text) => text.includes("%"))
    .flatMap((text) => [...text.matchAll(SIGNED)].map(([, sign, number]) => (sign && sign !== "+" ? -1 : 1) * Number(number)));
  // DCA's own percentages, e.g. belowHigh52wPct, have their direction in their name, so either sign may be written.
  for (const [key, value] of Object.entries(row.dca ?? {})) if (key.endsWith("Pct") && typeof value === "number") percents.push(value, -value);
  const zones = [row.dca?.zone, ...changes.filter((change) => change.symbol === row.symbol && change.kind === "zone").flatMap(({ from, to }) => [from, to])];
  return { symbol: row.symbol, percents, zones: zones.filter(Boolean), close: row.thesis?.close, currency: row.thesis?.currency };
}

/** Whether `line` names `symbol`, as a whole symbol: "KO" in "| KO |" or "**KO:**", not in "KOF". */
export const namesSymbol = (line, symbol) => new RegExp(`(?<![A-Za-z0-9.^=-])${escape(symbol)}(?![A-Za-z0-9=-]|\\.[A-Za-z])`).test(line);

/**
 * The figures in `text` that the report doesn't back up, each as a sentence saying what's wrong, for Claude to fix and
 * for the warning on a brief that's still wrong. None means every figure checks out.
 */
export function checkBrief(text, report) {
  const rows = (report.rows ?? []).map((row) => allowed(row, report.changes ?? []));
  const mismatches = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(LINK, "");
    const named = rows.filter(({ symbol }) => namesSymbol(line, symbol));
    const scope = named.length > 0 ? named : rows;
    const who = named.length > 0 ? named.map(({ symbol }) => symbol).join(", ") : "A line that names no symbol";
    const whose = named.length === 1 ? `${who}'s row` : "the report";
    for (const [written, sign, number] of line.matchAll(PERCENT)) {
      const shown = Number(number);
      const matches = (value) => (sign ? roundsTo(sign === "+" ? shown : -shown, value, places(number)) : roundsTo(shown, Math.abs(value), places(number)));
      if (!scope.some(({ percents }) => percents.some(matches))) mismatches.push(`${who}: ${written.trim()} isn't in ${whose}.`);
    }
    for (const [written] of line.matchAll(ZONE)) {
      if (scope.some(({ zones }) => zones.some((zone) => namesZone(written, zone).pass))) continue;
      const zones = [...new Set(scope.flatMap(({ zones }) => zones))];
      mismatches.push(`${who}: the zone ${written} isn't ${named.length === 1 ? `${who}'s` : "theirs"} (the report has ${zones.join(", ") || "no zone"}).`);
    }
    for (const [written, number, currency] of line.matchAll(CLOSE)) {
      const closes = scope.filter((row) => row.currency === currency && typeof row.close === "number");
      // Not a close in a currency these symbols trade in, e.g. "2 SEC filings".
      if (closes.length === 0) continue;
      if (!closes.some(({ close }) => roundsTo(Number(number.replaceAll(",", "")), close, places(number)))) {
        mismatches.push(`${who}: the close ${written} isn't the report's (${closes.map(({ close, currency }) => `${close} ${currency}`).join(", ")}).`);
      }
    }
  }
  return [...new Set(mismatches)];
}
