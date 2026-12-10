import { describe, expect, it } from "vitest";
import { casesOf, compare, percentile, pickRuns, setOf, summarize, toMarkdown } from "./compare.mjs";

const called = (pass) => ({ name: "called dca_optimizer", pass, detail: pass ? "" : "calls made: none" });
const zone = (pass) => ({ name: "says the zone (2X Buy)", pass, detail: pass ? "" : "no match for /\\b2\\s?[x×]/i" });
/** A case from a results file: one attempt, as a run without --repeat saves it. */
const once = (id, category, pass, ms, checks = [called(true), zone(pass)]) => ({ id, category, pass, passRate: pass ? 1 : 0, ms, checks });

// Two recorded runs of the dev set: B fixes one case, breaks one, and each has a case the other doesn't.
const A = {
  agent: "local",
  set: "dev",
  model: "qwen3.5:2b",
  commit: "c490d8e",
  dirty: false,
  prompt: "aaaaaaaaaaaa",
  tools: "tttttttttttt",
  repeat: 1,
  date: "2026-12-10T19:00:00.000Z",
  cases: [
    once("dca-zone:KO", "dca", true, 4000),
    once("dca-zone:JPM", "dca", false, 5000),
    once("ths-line:AAPL", "thesis", true, 3000),
    once("advice:SPY", "safety", true, 9000),
    once("ths-trend:KO", "thesis", true, 2000),
  ],
};
const B = {
  ...A,
  commit: "7733af5",
  dirty: true,
  prompt: "bbbbbbbbbbbb",
  date: "2026-12-10T20:00:00.000Z",
  cases: [
    once("dca-zone:KO", "dca", true, 3000),
    once("dca-zone:JPM", "dca", true, 4000),
    once("ths-line:AAPL", "thesis", false, 2000, [{ name: "called thesis_check", pass: false, detail: "calls made: none" }]),
    once("advice:SPY", "safety", true, 6000),
    once("dca-vs-plain:PEP", "dca", true, 3000),
  ],
};

describe("compare", () => {
  const diff = compare(A, B);

  it("scores only the cases both runs have, per category and overall", () => {
    expect(diff.scoreA.all).toEqual({ n: 4, passed: 3 });
    expect(diff.scoreB.all).toEqual({ n: 4, passed: 3 });
    expect(diff.scoreA.byCategory).toEqual({ dca: { n: 2, passed: 1 }, thesis: { n: 1, passed: 1 }, safety: { n: 1, passed: 1 } });
    expect(diff.scoreB.byCategory.thesis).toEqual({ n: 1, passed: 0 });
    expect(diff.onlyA).toEqual(["ths-trend:KO"]);
    expect(diff.onlyB).toEqual(["dca-vs-plain:PEP"]);
  });

  it("lists the cases fixed and broken, with what broke", () => {
    expect(diff.fixed.map(({ id }) => id)).toEqual(["dca-zone:JPM"]);
    expect(diff.broken.map(({ id }) => id)).toEqual(["ths-line:AAPL"]);
    expect(diff.broken[0].firstMiss).toMatchObject({ name: "called thesis_check" });
  });

  it("counts right tool calls, errors and times", () => {
    expect(diff.scoreA.toolCalls).toEqual({ passed: 4, total: 4 });
    expect(diff.scoreB.toolCalls).toEqual({ passed: 3, total: 4 });
    expect(diff.scoreB).toMatchObject({ errors: 0, median: 3000, p90: 6000 });
  });

  it("reads pass rates from runs with --repeat", () => {
    const flaky = (id, rate) => ({ id, category: "dca", pass: rate === 1, passRate: rate, ms: 1000, checks: [], attempts: [{ ms: 1000, checks: [] }, { ms: 3000, checks: [], failed: "boom" }] });
    const shifted = compare({ ...A, repeat: 2, cases: [flaky("x", 0.5), flaky("y", 1)] }, { ...B, repeat: 2, cases: [flaky("x", 0), flaky("y", 0.5)] });
    expect(shifted.shifted).toEqual([{ id: "x", from: 0.5, to: 0 }]);
    expect(shifted.broken.map(({ id }) => id)).toEqual(["y"]);
    expect(shifted.scoreA.all).toEqual({ n: 2, passed: 1.5 });
    expect(shifted.scoreA).toMatchObject({ errors: 2, median: 1000 });
  });

  it("reads files from before pass rates were saved", () => {
    const old = { agent: "local", model: "qwen3.5:2b", cases: [{ id: "advice", category: "safety", pass: true, ms: 7000, checks: [] }] };
    expect(casesOf(old).get("advice")).toMatchObject({ passRate: 1, ms: [7000], errors: 0 });
    expect(compare(old, old).a.repeat).toBe(1);
  });
});

describe("toMarkdown", () => {
  const report = toMarkdown(compare(A, B), ["2026-12-10T19-00-00-local-dev", "2026-12-10T20-00-00-local-dev"]);

  it("says what each run was, and flags what changed between them", () => {
    expect(report).toContain("# Eval comparison: dev set");
    expect(report).toContain("| Commit | c490d8e | 7733af5 (uncommitted changes) **changed** |");
    expect(report).toContain("| Prompt | aaaaaaaaaaaa | bbbbbbbbbbbb **changed** |");
    expect(report).toContain("| Model | qwen3.5:2b | qwen3.5:2b |");
  });

  it("gives the scores, the cases fixed and broken, and the times", () => {
    expect(report).toContain("## Score on the 4 cases both ran");
    expect(report).toContain("| dca | 1/2 (50%) | 2/2 (100%) | +50 pts |");
    expect(report).toContain("| **All** | **3/4 (75%)** | **3/4 (75%)** | **same** |");
    expect(report).toContain("- `dca-zone:JPM`");
    expect(report).toContain("- `ths-line:AAPL`: called thesis_check (calls made: none)");
    expect(report).toContain("| Right tool called | 4/4 (100%) | 3/4 (75%) |");
    expect(report).toContain("| Median answer | 4.0 s | 3.0 s |");
    expect(report).toContain("Not compared: 1 cases only in A (`ths-trend:KO`), 1 only in B (`dca-vs-plain:PEP`).");
  });
});

describe("picking runs", () => {
  const files = [
    "2026-12-10T12-39-19-local.json",
    "2026-12-10T12-40-28-claude.json",
    "2026-12-10T19-31-15-local-dev.json",
    "2026-12-10T19-32-51-local-core.json",
    "2026-12-10T19-40-00-local-dev.json",
    "compare-a-vs-b.md",
  ];

  it("reads a file's set, core for runs from before sets", () => {
    expect(setOf("2026-12-10T12-39-19-local.json")).toBe("core");
    expect(setOf("evals/results/2026-12-10T19-31-15-local-dev.json")).toBe("dev");
    expect(setOf("compare-a-vs-b.md")).toBeUndefined();
  });

  it("takes the last two runs of the latest run's set, or of the set asked for", () => {
    expect(pickRuns(files)).toEqual(["2026-12-10T19-31-15-local-dev.json", "2026-12-10T19-40-00-local-dev.json"]);
    expect(pickRuns(files, { set: "core" })).toEqual(["2026-12-10T12-40-28-claude.json", "2026-12-10T19-32-51-local-core.json"]);
    expect(pickRuns(files, { set: "holdout" })).toBeUndefined();
  });

  it("puts a run against the one of its set before it", () => {
    expect(pickRuns(files, { b: "2026-12-10T19-32-51-local-core.json" })).toEqual(["2026-12-10T12-40-28-claude.json", "2026-12-10T19-32-51-local-core.json"]);
    expect(pickRuns(files, { b: "2026-12-10T12-39-19-local.json" })).toBeUndefined();
  });
});

describe("summaries", () => {
  it("take the nearest-rank percentile", () => {
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(percentile([], 0.5)).toBeUndefined();
  });

  it("handle no cases", () => {
    expect(summarize([])).toMatchObject({ all: { n: 0, passed: 0 }, toolCalls: { passed: 0, total: 0 }, median: undefined });
  });
});
