// `npm run eval:compare`: puts two runs of `npm run eval` side by side, case by case, as an experiment tracker would:
// what each run was, the score per category, the cases fixed and broken, tool calls and speed. It reads the results
// files in evals/results/, prints the comparison as Markdown, and saves it there.
//   npm run eval:compare                  the last two runs of the latest run's set
//   npm run eval:compare -- --set dev     the last two dev runs
//   npm run eval:compare -- <b>           run b against the run of its set before it
//   npm run eval:compare -- <a> <b>       any two runs, by file name or path
// Only cases in both runs are scored, so a --limit sample compares fairly with a full run.
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** A results file's name: when it ran, which agent, and the set (runs before sets existed were core). */
const FILE = /^(\d{4}-\d{2}-\d{2}T[\d-]+)-(local|claude)(?:-(core|dev|holdout))?\.json$/;

/** The set a results file holds, from its name, or undefined for a file that isn't one. */
export const setOf = (file) => {
  const match = basename(file).match(FILE);
  return match ? (match[3] ?? "core") : undefined;
};

/**
 * The two runs to compare from `files` (names in evals/results/): the last two of `set`, or of the latest run's set.
 * With `b` given, b and the run of its set before it.
 */
export function pickRuns(files, { set, b } = {}) {
  const runs = files.filter((file) => setOf(file)).sort();
  if (b) {
    const earlier = runs.filter((file) => setOf(file) === setOf(b) && file < basename(b));
    return earlier.length ? [earlier.at(-1), b] : undefined;
  }
  const wanted = set ?? setOf(runs.at(-1) ?? "");
  const ofSet = runs.filter((file) => setOf(file) === wanted);
  return ofSet.length >= 2 ? ofSet.slice(-2) : undefined;
}

/** A run's cases by id, each with its pass rate, times, tool-call checks and errors, with or without --repeat. */
export function casesOf(run) {
  return new Map(
    run.cases.map((each) => {
      const attempts = each.attempts ?? [each];
      return [
        each.id,
        {
          id: each.id,
          category: each.category,
          passRate: each.passRate ?? (each.pass ? 1 : 0),
          ms: attempts.map(({ ms }) => ms).filter((ms) => typeof ms === "number"),
          toolChecks: attempts.flatMap(({ checks = [] }) => checks.filter(({ name }) => name.startsWith("called "))),
          errors: attempts.filter(({ failed }) => failed).length,
          firstMiss: attempts.flatMap(({ checks = [] }) => checks).find(({ pass }) => !pass),
        },
      ];
    }),
  );
}

/** The value below which `share` of `values` fall (nearest rank), or undefined for none. */
export function percentile(values, share) {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))];
}

/** Scores and times for some cases: overall, per category, tool calls and speed. */
export function summarize(cases) {
  const score = (list) => ({ n: list.length, passed: list.reduce((sum, { passRate }) => sum + passRate, 0) });
  const toolChecks = cases.flatMap(({ toolChecks }) => toolChecks);
  const ms = cases.flatMap(({ ms }) => ms);
  return {
    all: score(cases),
    byCategory: Object.fromEntries(Object.entries(Object.groupBy(cases, ({ category }) => category)).map(([category, list]) => [category, score(list)])),
    toolCalls: { passed: toolChecks.filter(({ pass }) => pass).length, total: toolChecks.length },
    errors: cases.reduce((sum, { errors }) => sum + errors, 0),
    median: percentile(ms, 0.5),
    p90: percentile(ms, 0.9),
  };
}

/** What two runs were, and how B differs from A on the cases both ran. */
export function compare(a, b) {
  const [casesA, casesB] = [casesOf(a), casesOf(b)];
  const common = [...casesA.keys()].filter((id) => casesB.has(id));
  const pairs = common.map((id) => [casesA.get(id), casesB.get(id)]);
  const about = ({ agent, set, model, commit, dirty, prompt, tools, repeat, date }) => ({ agent, set, model, commit, dirty, prompt, tools, repeat: repeat ?? 1, date });
  return {
    a: about(a),
    b: about(b),
    scoreA: summarize(pairs.map(([x]) => x)),
    scoreB: summarize(pairs.map(([, y]) => y)),
    fixed: pairs.filter(([x, y]) => x.passRate < 1 && y.passRate === 1).map(([, y]) => y),
    broken: pairs.filter(([x, y]) => x.passRate === 1 && y.passRate < 1).map(([, y]) => y),
    shifted: pairs.filter(([x, y]) => x.passRate < 1 && y.passRate < 1 && x.passRate !== y.passRate).map(([x, y]) => ({ id: y.id, from: x.passRate, to: y.passRate })),
    onlyA: [...casesA.keys()].filter((id) => !casesB.has(id)),
    onlyB: [...casesB.keys()].filter((id) => !casesA.has(id)),
  };
}

const ratio = ({ passed, n }) => (n === 0 ? "–" : `${Number.isInteger(passed) ? passed : passed.toFixed(1)}/${n} (${Math.round((100 * passed) / n)}%)`);
const points = (a, b) => {
  if (!a?.n || !b?.n) return "";
  const change = Math.round((100 * b.passed) / b.n - (100 * a.passed) / a.n);
  return change === 0 ? "same" : `${change > 0 ? "+" : ""}${change} pts`;
};
const seconds = (ms) => (ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`);
const percent = (rate) => `${Math.round(100 * rate)}%`;
const ids = (list) => list.map((id) => `\`${id}\``).join(", ");

/** The comparison as Markdown, with A and B named by `names`. */
export function toMarkdown(diff, names = ["A", "B"]) {
  const { a, b, scoreA, scoreB } = diff;
  const row = (label, x, y, flag = x !== y) => `| ${label} | ${x ?? "–"} | ${y ?? "–"}${flag && x !== undefined && y !== undefined ? " **changed**" : ""} |`;
  const commit = ({ commit, dirty }) => (commit ? `${commit}${dirty ? " (uncommitted changes)" : ""}` : undefined);
  const categories = [...new Set([...Object.keys(scoreA.byCategory), ...Object.keys(scoreB.byCategory)])];
  const listed = (title, list, line) => [`**${title} (${list.length})**${list.length ? "" : ": none"}`, ...list.map(line), ""];
  return [
    `# Eval comparison: ${b.set ?? a.set ?? "core"} set`,
    "",
    `| | A | B |`,
    `|---|---|---|`,
    `| Run | ${names[0]} | ${names[1]} |`,
    row("Agent", a.agent, b.agent),
    row("Model", a.model, b.model),
    row("Commit", commit(a), commit(b)),
    row("Prompt", a.prompt, b.prompt),
    row("Tools", a.tools, b.tools),
    row("Asked each case", a.repeat === 1 ? "once" : `${a.repeat} times`, b.repeat === 1 ? "once" : `${b.repeat} times`),
    row("Date", a.date?.slice(0, 16).replace("T", " "), b.date?.slice(0, 16).replace("T", " "), false),
    "",
    `## Score on the ${scoreA.all.n} cases both ran`,
    "",
    `| Category | A | B | Change |`,
    `|---|---|---|---|`,
    ...categories.map((category) => `| ${category} | ${ratio(scoreA.byCategory[category] ?? { n: 0 })} | ${ratio(scoreB.byCategory[category] ?? { n: 0 })} | ${points(scoreA.byCategory[category], scoreB.byCategory[category])} |`),
    `| **All** | **${ratio(scoreA.all)}** | **${ratio(scoreB.all)}** | **${points(scoreA.all, scoreB.all)}** |`,
    "",
    "## Cases",
    "",
    ...listed("Fixed", diff.fixed, ({ id }) => `- \`${id}\``),
    ...listed("Broken", diff.broken, ({ id, firstMiss }) => `- \`${id}\`${firstMiss ? `: ${firstMiss.name}${firstMiss.detail ? ` (${firstMiss.detail})` : ""}` : ""}`),
    ...(diff.shifted.length ? listed("Pass rate changed", diff.shifted, ({ id, from, to }) => `- \`${id}\`: ${percent(from)} → ${percent(to)}`) : []),
    "## Tool calls and speed",
    "",
    `| | A | B |`,
    `|---|---|---|`,
    `| Right tool called | ${ratio({ passed: scoreA.toolCalls.passed, n: scoreA.toolCalls.total })} | ${ratio({ passed: scoreB.toolCalls.passed, n: scoreB.toolCalls.total })} |`,
    `| Answers that errored | ${scoreA.errors} | ${scoreB.errors} |`,
    `| Median answer | ${seconds(scoreA.median)} | ${seconds(scoreB.median)} |`,
    `| 90th percentile | ${seconds(scoreA.p90)} | ${seconds(scoreB.p90)} |`,
    ...(diff.onlyA.length || diff.onlyB.length
      ? ["", `Not compared: ${diff.onlyA.length} cases only in A${diff.onlyA.length ? ` (${ids(diff.onlyA.slice(0, 5))}${diff.onlyA.length > 5 ? ", …" : ""})` : ""}, ${diff.onlyB.length} only in B${diff.onlyB.length ? ` (${ids(diff.onlyB.slice(0, 5))}${diff.onlyB.length > 5 ? ", …" : ""})` : ""}.`]
      : []),
    "",
  ].join("\n");
}

async function main() {
  const results = new URL("./results/", import.meta.url);
  const { values, positionals } = parseArgs({ options: { set: { type: "string" } }, allowPositionals: true });
  const files = existsSync(results) ? await readdir(results) : [];
  const where = (file) => (existsSync(file) ? file : fileURLToPath(new URL(basename(file), results)));
  const picked = positionals.length >= 2 ? positionals.slice(0, 2) : pickRuns(files, { set: values.set, b: positionals[0] && basename(positionals[0]) });
  if (!picked) {
    console.error(`No two runs to compare${values.set ? ` in the ${values.set} set` : ""}. Run \`npm run eval\` twice, or name two files in evals/results/.`);
    process.exit(1);
  }
  const [a, b] = await Promise.all(picked.map(async (file) => JSON.parse(await readFile(where(file), "utf8"))));
  const names = picked.map((file) => basename(file, ".json"));
  const report = toMarkdown(compare(a, b), names);
  const out = new URL(`compare-${names[0]}-vs-${names[1]}.md`, results);
  await writeFile(out, report);
  console.log(report);
  console.log(`Saved evals/results/${basename(fileURLToPath(out))}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
