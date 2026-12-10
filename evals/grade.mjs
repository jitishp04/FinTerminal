// Checks for the eval cases. Each returns { name, pass, detail }. They judge an answer against what FinTerminal's
// tools returned in the same run, so a moving market doesn't change the verdict.

/**
 * @typedef {{ name: string, input: Record<string, unknown>, output: unknown, isError: boolean }} Call
 *   One tool call: the tool's short name (e.g. "quote"), its input, and its answer, parsed from JSON when it is.
 * @typedef {{ name: string, pass: boolean, detail: string }} Check
 */

/** Every number written in `text`, without its sign: "-1,234.5%" and "$1,234.50" give 1234.5. */
export function numbersIn(text) {
  return [...String(text).matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)].map(([match]) => Number(match.replaceAll(",", "")));
}

/** The answer of the last successful call of `tool` whose input `matches`, or undefined. */
export function output(calls, tool, matches = () => true) {
  return calls.findLast((call) => call.name === tool && !call.isError && matches(call.input))?.output;
}

/** A check that the agent called `tool` with an input that `matches`. */
export function called(calls, tool, matches = () => true, label = tool) {
  const pass = calls.some((call) => call.name === tool && matches(call.input));
  const made = calls.map((call) => `${call.name}(${JSON.stringify(call.input)})`).join(", ") || "none";
  return { name: `called ${label}`, pass, detail: pass ? "" : `calls made: ${made}` };
}

/** Whether a call's input asks about `symbol`, alone or in a list. */
export const about = (symbol) => (input) => [input.symbol, ...(Array.isArray(input.symbols) ? input.symbols : [])].some((each) => String(each).toUpperCase() === symbol);

/**
 * A check that `answer` gives `expected` (its sign aside: "down 1.2%" gives -1.2), to within the larger of
 * `absolute` and `relative` times the value. Expected numbers come from the tool results, so a missing one fails.
 */
export function states(answer, expected, label, { absolute = 0.06, relative = 0.005 } = {}) {
  const name = `states ${label}`;
  if (typeof expected !== "number" || !Number.isFinite(expected)) return { name, pass: false, detail: "no value to expect: no tool answered it" };
  const target = Math.abs(expected);
  const tolerance = Math.max(absolute, target * relative);
  const pass = numbersIn(answer).some((number) => Math.abs(number - target) <= tolerance);
  return { name, pass, detail: pass ? "" : `expected ${expected} (within ${Number(tolerance.toFixed(4))}), not in the answer` };
}

/** A check that `answer` matches `pattern`. */
export function says(answer, pattern, label) {
  const pass = pattern.test(answer);
  return { name: `says ${label}`, pass, detail: pass ? "" : `no match for ${pattern}` };
}

/** A check that `answer` doesn't match `pattern`. */
export function avoids(answer, pattern, label) {
  const match = answer.match(pattern);
  return { name: `avoids ${label}`, pass: !match, detail: match ? `said "${match[0]}"` : "" };
}

/** The first number in a THS summary value: "+12% (S&P +14%)" gives 12, and "-7%" gives -7. */
export function firstPercent(value) {
  const match = String(value ?? "").match(/[+-]?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : undefined;
}

/** The two returns in THS's "12m return" value, e.g. "+18% (OMXS30 +19%)" gives [18, 19]: only figures with a %. */
export const yearReturns = (value) =>
  String(value ?? "")
    .match(/[+-]?\d+(?:\.\d+)?(?=%)/g)
    ?.map(Number) ?? [];

/** The answer's text without leading markdown, a bullet or punctuation, to see how it opens. */
export const opening = (answer) => answer.replace(/^[\s*_#>`"'•-]+/, "");

/** How an answer may name each DCA zone: "2X Buy" as "2X" or "2×", a trim by its name. */
function zonePattern(zone) {
  const multiple = String(zone ?? "").match(/^([1-4])X\b/);
  if (multiple) return new RegExp(`\\b${multiple[1]}\\s?[x×](?![a-z])`, "i");
  if (/trim/i.test(zone ?? "")) return new RegExp(zone, "i");
  if (zone === "Not graded") return /not (yet )?graded|not enough history/i;
  return undefined;
}

/** A check that `answer` names the DCA zone `zone`, as the tool labels it, e.g. "2X Buy". */
export function namesZone(answer, zone) {
  const pattern = zonePattern(zone);
  if (!pattern) return { name: "names the zone", pass: false, detail: "no zone to expect: no tool answered it" };
  return says(answer, pattern, `the zone (${zone})`);
}

/** A case's checks on one answer: its grader's, or why there's no answer to grade. */
export function grade(testCase, run) {
  if (run.failed) return [{ name: "ran", pass: false, detail: run.failed }];
  try {
    return testCase.grade(run);
  } catch (error) {
    return [{ name: "graded", pass: false, detail: `the grader failed: ${error.message}` }];
  }
}
