import { describe, expect, it } from "vitest";
import { check, describeCheck, loadBaseline, regrade, renderBaselines, slim } from "./baseline.mjs";

/** A run of `set` from a results file, its cases passing as `passes` says, each with an answer and market data. */
const run = (set, passes, extra = {}) => ({
  agent: "local",
  set,
  model: "qwen3.5:2b",
  commit: "619f576",
  dirty: false,
  prompt: "554824fd6ecb",
  tools: "ce432e0b8711",
  repeat: 1,
  date: "2026-12-10T20:00:00.000Z",
  cases: passes.map((pass, i) => ({
    id: `case-${i}`,
    category: i % 2 ? "dca" : "thesis",
    pass,
    passRate: pass ? 1 : 0,
    ms: 1000 * (i + 1),
    answer: "NVDA is in the 2X Buy zone.",
    calls: [{ name: "dca_optimizer", input: { symbol: "NVDA" }, output: { price: 182.1 } }],
    checks: [],
  })),
  ...extra,
});

describe("slim", () => {
  it("keeps what the run was and each case's pass rate and time, not answers or market data", () => {
    const baseline = slim(run("holdout", [true, false]), "qwen3.5-2b-holdout");
    expect(baseline).toMatchObject({ name: "qwen3.5-2b-holdout", set: "holdout", model: "qwen3.5:2b", commit: "619f576", prompt: "554824fd6ecb", repeat: 1 });
    expect(baseline.cases).toEqual([
      { id: "case-0", category: "thesis", passRate: 1, ms: 1000 },
      { id: "case-1", category: "dca", passRate: 0, ms: 2000 },
    ]);
    expect(JSON.stringify(baseline)).not.toMatch(/answer|calls|182\.1/);
  });

  it("keeps a repeated case's pass rate and median time", () => {
    const repeated = { ...run("dev", [false]), repeat: 3 };
    repeated.cases[0] = { ...repeated.cases[0], passRate: 2 / 3, attempts: [{ ms: 3000 }, { ms: 1000 }, { ms: 2000 }] };
    expect(slim(repeated, "x").cases[0]).toMatchObject({ passRate: 2 / 3, ms: 2000 });
  });

  it("wants a plain name", () => {
    expect(() => slim(run("dev", [true]), "../evil")).toThrow("A baseline's name");
  });
});

describe("regrade", () => {
  // Today's grader for case-0: the answer must say 2X.
  const cases = [{ id: "case-0", grade: ({ answer }) => [{ name: "says 2X", pass: /2X/.test(answer), detail: "" }] }];

  it("grades saved answers again with today's graders", () => {
    const saved = run("dev", [false, false]);
    const again = regrade(saved, cases);
    expect(again.cases[0]).toMatchObject({ pass: true, passRate: 1, checks: [{ name: "says 2X", pass: true }] });
    // No grader for case-1 today: it keeps its score.
    expect(again.cases[1]).toEqual(saved.cases[1]);
  });

  it("grades each attempt of a repeated case, and keeps failed answers failed", () => {
    const saved = run("dev", [false]);
    saved.cases[0].attempts = [
      { answer: "2X Buy", calls: [], ms: 1000 },
      { answer: "", calls: [], ms: 9000, failed: "The model kept calling tools without answering." },
      { answer: "1X Add", calls: [], ms: 2000 },
    ];
    const [again] = regrade(saved, cases).cases;
    expect(again.passRate).toBeCloseTo(1 / 3);
    expect(again.pass).toBe(false);
    expect(again.attempts.map(({ pass }) => pass)).toEqual([true, false, false]);
    expect(again.attempts[1].checks).toEqual([{ name: "ran", pass: false, detail: "The model kept calling tools without answering." }]);
  });
});

describe("check", () => {
  // 20 cases, 16 passed: 80%.
  const baseline = slim(run("holdout", [...Array(16).fill(true), ...Array(4).fill(false)]), "base");

  it("passes a run that holds its score, or drops no more than the margin", () => {
    expect(check(baseline, run("holdout", [...Array(16).fill(true), ...Array(4).fill(false)]))).toMatchObject({ pass: true, n: 20, before: 80, after: 80, drop: 0 });
    // One case fewer: 75%, 5 points down.
    expect(check(baseline, run("holdout", [...Array(15).fill(true), ...Array(5).fill(false)]))).toMatchObject({ pass: true, drop: 5 });
  });

  it("fails a run that drops more than the margin, naming the cases it broke", () => {
    const outcome = check(baseline, run("holdout", [...Array(14).fill(true), ...Array(6).fill(false)]));
    expect(outcome).toMatchObject({ pass: false, drop: 10, broken: ["case-14", "case-15"] });
    expect(check(baseline, run("holdout", [...Array(14).fill(true), ...Array(6).fill(false)]), 10).pass).toBe(true);
  });

  it("scores only the cases both have", () => {
    const sample = run("holdout", [true, true]);
    expect(check(baseline, sample)).toMatchObject({ pass: true, n: 2, before: 100, after: 100 });
  });

  it("wants the baseline's set, and some cases in common", () => {
    expect(() => check(baseline, run("dev", [true]))).toThrow("Baseline base is a holdout run");
    expect(check(baseline, { set: "holdout", cases: [] }).pass).toBe(false);
  });

  it("says how a run did against it", () => {
    expect(describeCheck(check(baseline, run("holdout", Array(20).fill(true))), baseline)).toBe(
      "Against baseline base (qwen3.5:2b, 2026-12-10): 80% → 100% on the 20 cases both ran: up 20 points.",
    );
    expect(describeCheck(check(baseline, run("holdout", [...Array(14).fill(true), ...Array(6).fill(false)])), baseline)).toBe(
      "Against baseline base (qwen3.5:2b, 2026-12-10): 80% → 70% on the 20 cases both ran: down 10 points, more than 5. Broken: case-14, case-15.",
    );
  });
});

describe("renderBaselines", () => {
  it("tabulates each baseline's score per category, times and what it was", () => {
    const markdown = renderBaselines([slim(run("holdout", [true, false, true, true]), "qwen3.5-2b-holdout"), slim({ ...run("dev", [true, true]), repeat: 3 }, "qwen3.5-2b-dev")]);
    expect(markdown).toContain("# Eval baselines");
    expect(markdown).toContain("| `qwen3.5-2b-dev` | dev | qwen3.5:2b | 3 times | **2/2 (100%)** | 1/1 (100%) | 1/1 (100%) | – | – | – | – | 1.0 s | 2.0 s |");
    expect(markdown).toContain("| `qwen3.5-2b-holdout` | holdout | qwen3.5:2b | once | **3/4 (75%)** | 2/2 (100%) | 1/2 (50%) | – | – | – | – | 2.0 s | 4.0 s |");
    expect(markdown).toContain("| `qwen3.5-2b-holdout` | local | 619f576 | 554824fd6ecb | ce432e0b8711 | 2026-12-10 20:00 |");
    // dev sorts before holdout.
    expect(markdown.indexOf("`qwen3.5-2b-dev` | dev")).toBeLessThan(markdown.indexOf("`qwen3.5-2b-holdout` | holdout"));
  });
});

describe("loadBaseline", () => {
  it("says which baselines there are when the name is wrong", async () => {
    await expect(loadBaseline("no-such-baseline")).rejects.toThrow("No baseline no-such-baseline.");
  });
});
