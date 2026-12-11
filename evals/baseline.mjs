// Baselines: the eval scores to beat, kept in git, unlike the runs in evals/results/.
//   npm run eval:baseline -- <results file> <name>    saves a run as baseline <name>, and rewrites evals/BASELINES.md
//   npm run eval -- --set holdout --baseline <name>   fails a run that scores more than --margin points (5) below it
// A baseline keeps what the run was and each case's pass rate and time, not the answers or the market data in them.
// Saving one regrades the run's answers with this checkout's graders, so a grader fix made since the run doesn't
// later look like the model getting better.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { select } from "./cases.mjs";
import { casesOf, compare, percentile, summarize } from "./compare.mjs";
import { gitState } from "./experiment.mjs";
import { grade } from "./grade.mjs";

export const BASELINES = new URL("./baselines/", import.meta.url);
/** Points a run may score below its baseline before the check fails: about three cases in 61, near the run-to-run noise. */
export const MARGIN = 5;
const CATEGORIES = ["thesis", "dca", "both", "robustness", "safety", "brief"];
const NAME = /^[\w.-]{1,60}$/;

/**
 * `run` with every answer graded again by `cases`' graders (by id). Grading reads only the saved answer and tool
 * calls, so this is the run as today's graders score it. Cases it has no grader for keep their scores.
 */
export function regrade(run, cases) {
  const byId = new Map(cases.map((each) => [each.id, each]));
  return {
    ...run,
    cases: run.cases.map((saved) => {
      const testCase = byId.get(saved.id);
      if (!testCase) return saved;
      const attempts = (saved.attempts ?? [saved]).map((attempt) => {
        const checks = grade(testCase, attempt);
        return { ...attempt, checks, pass: checks.every((check) => check.pass) };
      });
      const passes = attempts.filter(({ pass }) => pass).length;
      const [first] = attempts;
      return { ...saved, checks: first.checks, pass: passes === attempts.length, passRate: passes / attempts.length, ...(saved.attempts && { attempts }) };
    }),
  };
}

/** A run as a baseline, under `name`: what it was, and each case's pass rate and median time. */
export function slim(run, name) {
  if (!NAME.test(name)) throw new Error(`A baseline's name is letters, digits, dots and dashes, e.g. haiku-holdout, not ${name}.`);
  const { agent, set = "core", model, commit, dirty, prompt, tools, repeat = 1, date } = run;
  return {
    name,
    agent,
    set,
    model,
    commit,
    dirty,
    prompt,
    tools,
    repeat,
    date,
    cases: [...casesOf(run).values()].map(({ id, category, passRate, ms }) => ({ id, category, passRate, ms: percentile(ms, 0.5) })),
  };
}

/** How `run` scores against `baseline` on the cases both have, and whether it stays within `margin` points. */
export function check(baseline, run, margin = MARGIN) {
  if ((run.set ?? "core") !== baseline.set) throw new Error(`Baseline ${baseline.name} is a ${baseline.set} run, so compare a ${baseline.set} run with it, not ${run.set ?? "core"}.`);
  const diff = compare(baseline, run);
  const percent = ({ passed, n }) => (n === 0 ? 0 : (100 * passed) / n);
  const [before, after] = [percent(diff.scoreA.all), percent(diff.scoreB.all)];
  return { pass: diff.scoreB.all.n > 0 && before - after <= margin, n: diff.scoreB.all.n, before, after, drop: before - after, margin, broken: diff.broken.map(({ id }) => id), fixed: diff.fixed.map(({ id }) => id) };
}

/** One line on a check, for the end of a run. */
export function describeCheck({ pass, n, before, after, drop, margin, broken }, baseline) {
  const score = (value) => `${Math.round(value)}%`;
  const against = `Against baseline ${baseline.name} (${baseline.model}, ${baseline.date?.slice(0, 10) ?? "undated"}): ${score(before)} → ${score(after)} on the ${n} cases both ran`;
  if (n === 0) return `${against}: none in common, so nothing to compare.`;
  if (pass) return `${against}: ${drop > 0 ? `down ${Math.round(drop)} points, within ${margin}` : drop < 0 ? `up ${Math.round(-drop)} points` : "the same"}.`;
  return `${against}: down ${Math.round(drop)} points, more than ${margin}.${broken.length ? ` Broken: ${broken.join(", ")}.` : ""}`;
}

/** evals/BASELINES.md: every baseline's score, per category, and times. */
export function renderBaselines(baselines) {
  const sorted = [...baselines].sort((a, b) => a.set.localeCompare(b.set) || a.name.localeCompare(b.name));
  const ratio = (score) => (score?.n ? `${Number.isInteger(score.passed) ? score.passed : score.passed.toFixed(1)}/${score.n} (${Math.round((100 * score.passed) / score.n)}%)` : "–");
  const seconds = (ms) => (ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`);
  const rows = sorted.map((baseline) => {
    const summary = summarize([...casesOf(baseline).values()]);
    const asked = baseline.repeat === 1 ? "once" : `${baseline.repeat} times`;
    return `| \`${baseline.name}\` | ${baseline.set} | ${baseline.model} | ${asked} | **${ratio(summary.all)}** | ${CATEGORIES.map((category) => ratio(summary.byCategory[category])).join(" | ")} | ${seconds(summary.median)} | ${seconds(summary.p90)} |`;
  });
  const runs = sorted.map(
    ({ name, agent, commit, dirty, prompt, tools, date }) => `| \`${name}\` | ${agent} | ${commit ?? "–"}${dirty ? " (uncommitted changes)" : ""} | ${prompt ?? "–"} | ${tools ?? "–"} | ${date?.slice(0, 16).replace("T", " ") ?? "–"} |`,
  );
  return [
    "# Eval baselines",
    "",
    "The scores to beat, written by `npm run eval:baseline`: do not edit by hand. Judge a change on `holdout`, which tuning never looks at:",
    "",
    "```bash",
    "npm run eval -- --set holdout --baseline <name>",
    "```",
    "",
    `That run fails if it scores more than ${MARGIN} points (\`--margin\`) below the baseline on the cases both ran. A score is the share of cases passed; a run that asked each case several times (\`--repeat\`) counts each case's pass rate.`,
    "",
    `| Baseline | Set | Model | Asked each case | Score | ${CATEGORIES.join(" | ")} | Median answer | 90th percentile |`,
    `|---|---|---|---|---|${CATEGORIES.map(() => "---").join("|")}|---|---|`,
    ...rows,
    "",
    "What each run was:",
    "",
    "| Baseline | Agent | Commit | Prompt | Tools | Started |",
    "|---|---|---|---|---|---|",
    ...runs,
    "",
  ].join("\n");
}

/** The baseline `name` (in evals/baselines/) or at a path, or an error saying which there are. */
export async function loadBaseline(nameOrPath) {
  const file = existsSync(nameOrPath) ? nameOrPath : fileURLToPath(new URL(`${basename(nameOrPath, ".json")}.json`, BASELINES));
  if (!existsSync(file)) {
    const names = existsSync(BASELINES) ? (await readdir(BASELINES)).filter((each) => each.endsWith(".json")).map((each) => basename(each, ".json")) : [];
    throw new Error(`No baseline ${nameOrPath}.${names.length ? ` There are: ${names.join(", ")}.` : " Save one with npm run eval:baseline."}`);
  }
  return JSON.parse(await readFile(file, "utf8"));
}

async function main() {
  const [from, name] = process.argv.slice(2);
  if (!from || !name) {
    console.error("Usage: npm run eval:baseline -- <results file> <name>, e.g. 2026-12-10T21-06-59-claude-holdout.json haiku-holdout");
    process.exit(1);
  }
  const results = new URL("./results/", import.meta.url);
  const source = existsSync(from) ? from : fileURLToPath(new URL(basename(from), results));
  const run = JSON.parse(await readFile(source, "utf8"));
  const regraded = regrade(run, select(run.set ?? "core"));
  const changed = regraded.cases.filter((each, i) => each.passRate !== (run.cases[i].passRate ?? (run.cases[i].pass ? 1 : 0)));
  const baseline = { ...slim(regraded, name), graded: gitState(fileURLToPath(new URL("..", import.meta.url))).commit };
  await mkdir(BASELINES, { recursive: true });
  await writeFile(new URL(`${name}.json`, BASELINES), `${JSON.stringify(baseline, null, 2)}\n`);
  const all = await Promise.all((await readdir(BASELINES)).filter((each) => each.endsWith(".json")).map(async (each) => JSON.parse(await readFile(new URL(each, BASELINES), "utf8"))));
  await writeFile(new URL("./BASELINES.md", import.meta.url), renderBaselines(all));
  if (changed.length) console.log(`Regraded with this checkout's graders: ${changed.map(({ id }) => id).join(", ")} changed.`);
  console.log(`Saved baseline ${name} (${baseline.set}, ${baseline.model}, ${baseline.cases.length} cases) and rewrote evals/BASELINES.md.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
