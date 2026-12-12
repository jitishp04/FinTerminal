import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashOf } from "../evals/experiment.mjs";
import { BriefError, footer, opening, retryQuestion, scheduleScript, setting, warning, writeBrief } from "./brief.mjs";

const PROMPT = JSON.stringify(["Brief the watchlist. Today is {today}."]);
const URL = "http://localhost:3000";

/** The report as watchlist_report gives it, cut down to what the script reads. */
const REPORT = {
  date: "2026-12-11",
  comparedWith: "2026-12-10",
  changes: [{ symbol: "KO", kind: "zone", from: "1X Add", to: "2X Buy" }],
  rows: [
    {
      symbol: "KO",
      thesis: { week: "2026-12-07", close: 94.8351, currency: "USD", summary: { Trend: "Uptrend", "vs 40w line": "+11%", "12m return": "+34% (S&P +4%)", "From 52w high": "-6%" } },
      dca: { asOf: "2026-12-10", zone: "2X Buy" },
    },
    {
      symbol: "EURUSD=X",
      thesis: { week: "2026-12-07", close: 1.07891, currency: "USD", summary: { Trend: "Downtrend: re-check", "vs 40w line": "-6%", "12m return": "-8% (S&P +4%)", "From 52w high": "-10%" } },
      dca: { error: "DCA works on stocks. EURUSD=X is a currency." },
    },
  ],
};
/** What the script writes from REPORT, above Claude's part. */
const OPENING = [
  "# Brief for 2026-12-11",
  "",
  "| Symbol | Close | Trend | vs 40w line | 12m return | From 52w high | DCA zone |",
  "|---|---|---|---|---|---|---|",
  "| KO | 94.84 USD | Uptrend | +11% | +34% (S&P +4%) | -6% | 2X Buy |",
  "| EURUSD=X | 1.0789 USD | Downtrend: re-check | -6% | -8% (S&P +4%) | -10% | n/a: DCA works on stocks. EURUSD=X is a currency. |",
  "",
  "## Changes since 2026-12-10",
].join("\n");
/** What Claude writes under it. */
const BRIEF = "**KO**\n- DCA zone moved from 1X Add to 2X Buy, with the close +11% from its 40-week line.";
/** BRIEF with KO's zone and gap wrong. */
const WRONG = BRIEF.replace("2X Buy", "3X Strong buy").replace("+11%", "+12%");
const WRONG_FIGURES = ["KO: +12% isn't in KO's row.", "KO: the zone 3X isn't KO's (the report has 2X Buy, 1X Add)."];
const reportCall = (output = REPORT, input = {}) => ({ name: "watchlist_report", input, output, isError: false });
const answered = (answer = BRIEF, calls = [reportCall()]) => ({ model: "claude-haiku-5-5", answer, calls });
const serving = (watchlist = { symbols: ["KO", "EURUSD=X"], saved: true }) => vi.fn(async () => new Response(JSON.stringify(watchlist)));

let dataDir;
beforeEach(async () => (dataDir = await mkdtemp(join(tmpdir(), "finterminal-brief-test-"))));
afterEach(() => rm(dataDir, { recursive: true, force: true }));

const brief = (overrides) => writeBrief({ url: URL, model: "haiku", dataDir, promptFile: PROMPT, fetch: serving(), ask: vi.fn(async () => answered()), ...overrides });
const saved = async () => readdir(join(dataDir, "briefs")).catch(() => []);

describe("writeBrief", () => {
  it("asks Claude with the prompt for today, and saves its changes as the report's day, between its table and a footer", async () => {
    const ask = vi.fn(async () => answered());
    let clock = Date.UTC(2026, 11, 11, 10);
    const { file, seconds } = await brief({ ask, now: () => (clock += 20_500) });
    expect(ask).toHaveBeenCalledWith("Write today's brief.", { model: "haiku", prompt: expect.stringMatching(/^Brief the watchlist\. Today is Friday,? 11 December 2026\.$/) });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(file).toBe(join(dataDir, "briefs", "2026-12-11.md"));
    expect(seconds).toBe(21);
    expect(await readFile(file, "utf8")).toBe(
      `${OPENING}\n\n${BRIEF}\n\n---\n\n*Data: weekly closes to the week of 2026-12-07, DCA zones as of 2026-12-10, changes since 2026-12-10. Prices may be delayed. ` +
        `Changes written by claude-haiku-5-5 in 21 s, from brief prompt ${hashOf(PROMPT)}. Not investment advice.*\n`,
    );
  });

  it("stops, saving nothing, when FinTerminal isn't answering", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const ask = vi.fn();
    await expect(brief({ fetch, ask })).rejects.toThrow(new BriefError(`FinTerminal isn't answering at ${URL}. Start it (npm run service start, or npm run dev), or point at it with --url.`));
    expect(ask).not.toHaveBeenCalled();
    expect(await saved()).toEqual([]);
  });

  it("waits for FinTerminal when told to, as a scheduled run does after the PC wakes", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(new Response("starting", { status: 503 })).mockImplementation(serving());
    const sleep = vi.fn(async () => {});
    await brief({ fetch, sleep, wait: 30 });
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(await saved()).toEqual(["2026-12-11.md"]);
    await expect(brief({ fetch: vi.fn().mockRejectedValue(new TypeError("fetch failed")), sleep, wait: 30 })).rejects.toThrow("isn't answering");
  });

  it("stops before asking Claude when no watchlist is saved, or it's empty", async () => {
    const ask = vi.fn();
    await expect(brief({ ask, fetch: serving({ symbols: ["AAPL"], saved: false }) })).rejects.toThrow(`No watchlist is saved yet. Open W at ${URL}`);
    await expect(brief({ ask, fetch: serving({ symbols: [], saved: true }) })).rejects.toThrow("Your watchlist is empty.");
    expect(ask).not.toHaveBeenCalled();
  });

  it("says to sign in when Claude Code is signed out, and stops on another failure", async () => {
    await expect(brief({ ask: async () => ({ answer: "", calls: [], failed: "Invalid API key · Please run /login" }) })).rejects.toThrow("Claude Code isn't signed in.");
    await expect(brief({ ask: async () => ({ answer: "", calls: [], failed: "error_max_turns" }) })).rejects.toThrow("Claude Code failed: error_max_turns");
    expect(await saved()).toEqual([]);
  });

  it("saves nothing when Claude didn't read the watchlist's report, or wrote nothing", async () => {
    const noReport = brief({ ask: async () => answered(BRIEF, [{ name: "thesis_check", input: { symbol: "KO" }, output: {}, isError: false }]) });
    await expect(noReport).rejects.toThrow("Claude didn't read the watchlist's report (its calls: thesis_check)");
    await expect(brief({ ask: async () => answered(BRIEF, [reportCall(REPORT, { symbols: ["KO"] })]) })).rejects.toThrow("didn't read the watchlist's report");
    await expect(brief({ ask: async () => answered(BRIEF, [{ ...reportCall(), isError: true, output: "The data source failed." }]) })).rejects.toThrow("didn't read");
    await expect(brief({ ask: async () => answered("  \n") })).rejects.toThrow("Claude's brief was empty");
    expect(await saved()).toEqual([]);
  });
});

describe("writeBrief's check of the figures", () => {
  it("asks once more, saying what was wrong, and saves the second brief when its figures match", async () => {
    const ask = vi.fn().mockResolvedValueOnce(answered(WRONG)).mockResolvedValueOnce(answered());
    const result = await brief({ ask });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1][0]).toBe(retryQuestion(WRONG_FIGURES));
    expect(retryQuestion(WRONG_FIGURES)).toContain("- KO: +12% isn't in KO's row.\n");
    expect(result).toMatchObject({ retried: true, mismatches: [] });
    const text = await readFile(result.file, "utf8");
    expect(text.startsWith(`${OPENING}\n\n${BRIEF}`)).toBe(true);
    expect(text).toContain("in 0 s, on a second try, from brief prompt");
  });

  it("saves a brief still wrong after the second try, with a warning at the top naming each figure", async () => {
    const result = await brief({ ask: vi.fn(async () => answered(WRONG)) });
    expect(result).toMatchObject({ retried: true, mismatches: WRONG_FIGURES });
    const text = await readFile(result.file, "utf8");
    expect(text.startsWith(`${warning(WRONG_FIGURES)}\n\n${OPENING}\n\n${WRONG}\n\n---\n\n`)).toBe(true);
    expect(warning(WRONG_FIGURES)).toBe(
      "> **Check these.** They don't match the day's report or its filings, even after a retry:\n> - KO: +12% isn't in KO's row.\n> - KO: the zone 3X isn't KO's (the report has 2X Buy, 1X Add).",
    );
  });

  it("saves the first brief, with its warning, when the second try fails", async () => {
    const ask = vi.fn().mockResolvedValueOnce(answered(WRONG)).mockResolvedValueOnce({ answer: "", calls: [], failed: "error_max_turns" });
    const result = await brief({ ask });
    expect(result.mismatches).toEqual(WRONG_FIGURES);
    expect(await readFile(result.file, "utf8")).toContain(`${warning(WRONG_FIGURES)}\n\n${OPENING}\n\n${WRONG}`);
  });
});

describe("writeBrief's quotes from filings", () => {
  const URL_8K = "https://www.sec.gov/Archives/edgar/data/21344/1/ko-8k.htm";
  const report = { ...REPORT, changes: [...REPORT.changes, { symbol: "KO", kind: "filing", form: "8-K", filed: "2026-12-10", url: URL_8K }], latestResults: [] };
  const search = { name: "search_filings", input: { symbols: ["KO"], filing: URL_8K }, output: { passages: [{ symbol: "KO", text: "David Elkins will become Chief Financial Officer.", url: URL_8K }] }, isError: false };
  const quoting = (quote) => `${BRIEF}\n- 8-K, 2026-12-10 ([link](${URL_8K})): "${quote}"`;
  const RIGHT = quoting("David Elkins will become Chief Financial Officer.");

  it("checks each against the passages Claude was given, and asks again for one that's wrong", async () => {
    const calls = [reportCall(report), search];
    const ask = vi.fn().mockResolvedValueOnce(answered(quoting("David Elkins will become Chief Executive Officer."), calls)).mockResolvedValueOnce(answered(RIGHT, calls));
    const result = await brief({ ask });
    expect(ask.mock.calls[1][0]).toContain('- KO: the quote "David Elkins will become Chief Executive Officer." isn\'t word for word in a passage search_filings gave.\n');
    expect(result).toMatchObject({ retried: true, mismatches: [] });
    expect(await readFile(result.file, "utf8")).not.toContain("no filings were searched");
  });

  it("still writes the brief when the index is empty, and the footer says no filings were searched", async () => {
    const links = `${BRIEF}\n- 8-K, 2026-12-10 ([link](${URL_8K}))`;
    const failed = { ...search, output: "No filings indexed for KO.", isError: true };
    for (const calls of [[reportCall(report), failed], [reportCall(report)]]) {
      const { file, retried } = await brief({ ask: async () => answered(links, calls) });
      expect(retried).toBe(false);
      expect(await readFile(file, "utf8")).toContain("changes since 2026-12-10, no filings were searched. Prices may be delayed.");
    }
    // With nothing filed, there was nothing to search for.
    const { file } = await brief({ ask: async () => answered(BRIEF, [reportCall({ ...REPORT, latestResults: [] })]) });
    expect(await readFile(file, "utf8")).not.toContain("no filings were searched");
  });
});

describe("opening", () => {
  it("copies every row from the report, closes to 2 decimals, or 4 for a currency pair", () => {
    expect(opening(REPORT)).toBe(OPENING);
  });

  it("says why half a row failed, and still gives the other half", () => {
    const error = "Yahoo Finance isn't responding. Try again shortly.";
    const [ko] = REPORT.rows;
    const rows = [{ ...ko, thesis: { error } }, { symbol: "XYZ", thesis: { error: "No data for XYZ" }, dca: { error: "No data for XYZ" } }];
    expect(opening({ ...REPORT, rows }).split("\n").slice(4)).toEqual([
      "| KO | n/a | n/a | n/a | n/a | n/a | 2X Buy |",
      "| XYZ | n/a | n/a | n/a | n/a | n/a | n/a: No data for XYZ |",
      "",
      `- KO has no close or trend: ${error}`,
      "- XYZ has no close or trend: No data for XYZ",
      "",
      "## Changes since 2026-12-10",
    ]);
  });

  it("has no date to compare with on the first day", () => {
    expect(opening({ ...REPORT, comparedWith: null })).toMatch(/\n\n## Changes$/);
  });
});

describe("footer", () => {
  it("says when there's nothing to compare yet, and leaves out dates no row has", () => {
    const first = { ...REPORT, comparedWith: null, rows: [{ symbol: "X", thesis: { error: "No data for X" }, dca: { error: "No data for X" } }] };
    expect(footer(first, { model: "m", seconds: 3, prompt: "p" })).toBe(
      "*Data: the first day saved, so no changes yet. Prices may be delayed. Changes written by m in 3 s, from brief prompt p. Not investment advice.*",
    );
  });
});

describe("setting", () => {
  const ENV_LOCAL = "# keys\nFRED_API_KEY=abc\nBRIEF_MODEL=\"sonnet\"\n  FINTERMINAL_DATA = D:/data\nEMPTY=\n";

  it("takes the environment first, then .env.local's line, without quotes", () => {
    expect(setting("BRIEF_MODEL", ENV_LOCAL, {})).toBe("sonnet");
    expect(setting("BRIEF_MODEL", ENV_LOCAL, { BRIEF_MODEL: "opus" })).toBe("opus");
    expect(setting("FINTERMINAL_DATA", ENV_LOCAL, {})).toBe("D:/data");
  });

  it("is undefined when neither has it, or it's empty", () => {
    expect(setting("MISSING", ENV_LOCAL, {})).toBeUndefined();
    expect(setting("EMPTY", ENV_LOCAL, {})).toBeUndefined();
  });
});

describe("scheduleScript", () => {
  const where = { repo: "C:\\Users\\o'brien\\FinTerminal", node: "C:\\Program Files\\nodejs\\node.exe", systemRoot: "C:\\Windows" };

  it("runs this script headless on weekdays at the time, waiting for FinTerminal, woken for it and caught up if missed", () => {
    const script = scheduleScript("11:00", where);
    expect(script).toContain("-Execute 'C:\\Windows\\System32\\conhost.exe'");
    expect(script).toContain(`-Argument '--headless "C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\o''brien\\FinTerminal\\scripts\\brief.mjs" --wait 180'`);
    expect(script).toContain("-WorkingDirectory 'C:\\Users\\o''brien\\FinTerminal'");
    expect(script).toContain("-DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At '11:00'");
    expect(script).toContain(`$trigger.StartBoundary = (Get-Date '11:00').ToString("yyyy-MM-dd'T'HH:mm:ss")`);
    expect(script).toContain("-WakeToRun -StartWhenAvailable");
    expect(script).toContain("Register-ScheduledTask -TaskName 'FinTerminal brief'");
  });

  it("wants a time as HH:MM", () => {
    for (const time of ["11", "9:00", "24:00", "11:60", "11am"]) expect(() => scheduleScript(time, where)).toThrow("--schedule takes a time as HH:MM");
    expect(() => scheduleScript("09:05", where)).not.toThrow();
  });
});
