// `npm run brief`: today's brief of your watchlist, written by Claude Code headless (evals/claude.mjs) on your
// subscription, with only FinTerminal's MCP tools and the prompt in scripts/brief-prompt.json. Claude calls
// watchlist_report, which saves the day's rows, and search_filings to quote what new filings say, then writes what
// changed. This saves that beside the rows, as briefs/YYYY-MM-DD.md, under the title and table, which are written here
// from the report so that Claude can't get a cell wrong, and above a footer: the data's dates, the model, the prompt's
// fingerprint and "Not investment advice."
// Before saving, it checks Claude's figures against the report, and its quotes against the filings (briefCheck.mjs).
// If any don't match, Claude writes it again, told which; if they still don't, the brief is saved with a warning at the
// top naming each one.
// FinTerminal must be running, with a watchlist saved.
//   npm run brief
//   npm run brief -- --url http://localhost:3001 --model sonnet
//   npm run brief:schedule 11:00     weekdays at 11:00, from Windows Task Scheduler: run it in your own terminal
//   npm run brief:unschedule
// In Windows PowerShell, npm drops a bare "--", so quote it there: npm run brief '--' --model sonnet.
// The model is --model, else BRIEF_MODEL from the environment or .env.local, else haiku. The data folder is the app's:
// FINTERMINAL_DATA, else ~/.finterminal. Each run adds a line to brief.log there, so a scheduled run can be checked.
import { spawnSync } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, win32 } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { askClaude, claudeFolder, signedOut } from "../evals/claude.mjs";
import { hashOf } from "../evals/experiment.mjs";
import { checkBrief, passagesOf } from "./briefCheck.mjs";

const QUESTION = "Write today's brief.";
const TASK = "FinTerminal brief";
/** How long a scheduled run waits for FinTerminal, which may still be starting after the PC wakes or signs in. */
const SCHEDULED_WAIT = 180;

/** A run that can't go on, with what to do. Nothing has been saved. */
export class BriefError extends Error {}

/** `name` from the environment, else from .env.local's `NAME=value` line, without quotes; undefined if neither has it. */
export function setting(name, envText, env = process.env) {
  if (env[name]) return env[name];
  const value = envText.split(/\r?\n/).flatMap((line) => line.match(new RegExp(`^\\s*${name}\\s*=(.*)$`))?.[1] ?? [])[0];
  return value?.trim().replace(/^(["'])(.*)\1$/, "$2") || undefined;
}

/** Whether the report has filings for the brief to quote: new ones, or the latest results of a company that moved. */
const toRead = ({ changes = [], latestResults = [] }) => latestResults.length > 0 || changes.some(({ kind }) => kind === "filing");

/**
 * What's above Claude's part of the brief, copied from the report: the title, the table with a row a symbol, and the
 * heading for what changed. A DCA zone that failed says why in its cell, the table's last, which wraps in BRIEF; a close
 * and trend that failed say why under the table, so that the reason doesn't widen a column.
 */
export function opening({ date, comparedWith, rows }) {
  const lines = rows.map(({ symbol, thesis, dca }) => {
    const { summary } = thesis;
    const weekly = thesis.error
      ? Array(5).fill("n/a")
      : [`${thesis.close.toFixed(symbol.endsWith("=X") ? 4 : 2)} ${thesis.currency ?? ""}`.trim(), summary.Trend, summary["vs 40w line"], summary["12m return"], summary["From 52w high"]];
    return [symbol, ...weekly, dca.error ? `n/a: ${dca.error}` : dca.zone];
  });
  const table = [["Symbol", "Close", "Trend", "vs 40w line", "12m return", "From 52w high", "DCA zone"], ...lines].map((cells) => `| ${cells.join(" | ")} |`);
  const failed = rows.filter(({ thesis }) => thesis.error).map(({ symbol, thesis }) => `- ${symbol} has no close or trend: ${thesis.error}`);
  const changes = comparedWith ? `## Changes since ${comparedWith}` : "## Changes";
  return [`# Brief for ${date}`, "", table[0], "|---|---|---|---|---|---|---|", ...table.slice(1), "", ...(failed.length > 0 ? [...failed, ""] : []), changes].join("\n");
}

/** The brief's last line: what its data is from, who wrote it, with which prompt, and that it isn't advice. */
export function footer(report, { model, seconds, prompt, retried = false, searched = true }) {
  const latest = (pick) => report.rows.map(pick).filter(Boolean).sort().at(-1);
  const [week, asOf] = [latest((row) => row.thesis?.week), latest((row) => row.dca?.asOf)];
  const data = [
    week && `weekly closes to the week of ${week}`,
    asOf && `DCA zones as of ${asOf}`,
    report.comparedWith ? `changes since ${report.comparedWith}` : "the first day saved, so no changes yet",
    // There were filings to read, but the index was empty or the search failed: the brief has their links alone.
    !searched && toRead(report) && "no filings were searched",
  ].filter(Boolean);
  return `*Data: ${data.join(", ")}. Prices may be delayed. Changes written by ${model} in ${seconds} s${retried ? ", on a second try" : ""}, from brief prompt ${prompt}. Not investment advice.*`;
}

/** The watchlist FinTerminal keeps, asking again every 10 s for up to `wait` seconds while it doesn't answer. */
async function readWatchlist(url, { fetch, wait, sleep }) {
  for (let waited = 0; ; waited += 10) {
    try {
      const response = await fetch(new URL("/api/watchlist", url));
      if (response.ok) return await response.json();
    } catch {
      // Not answering yet.
    }
    if (waited >= wait) break;
    await sleep(10_000);
  }
  throw new BriefError(`FinTerminal isn't answering at ${url}. Start it (npm run service start, or npm run dev), or point at it with --url.`);
}

/** What Claude is asked when its first brief had figures or quotes that don't check out. */
export const retryQuestion = (mismatches) =>
  [
    "Write today's brief. A first draft had figures or quotes that don't match the report and filings:",
    ...mismatches.map((mismatch) => `- ${mismatch}`),
    "Call the tools again. Copy every figure, date and zone as watchlist_report gives them, under the symbol they belong to, and every quote word for word from the passage it links.",
    "Write the whole brief again, as the brief alone: no note about this draft.",
  ].join("\n");

/** The warning above a brief whose figures or quotes still don't check out after a retry. BRIEF shows it as a warning. */
export const warning = (mismatches) =>
  ["> **Check these.** They don't match the day's report or its filings, even after a retry:", ...mismatches.map((mismatch) => `> - ${mismatch}`)].join("\n");

/**
 * Writes today's brief: checks that FinTerminal answers and has a watchlist, asks Claude what changed, checks its figures
 * and quotes (asking once more if any are wrong), and saves them under the day's table. Resolves to the file, the seconds
 * it took, whether Claude was asked again, and what's still wrong. Throws a BriefError saying what to do, and saves nothing,
 * if FinTerminal isn't running, the watchlist is empty, Claude Code is signed out, or Claude didn't read the report.
 */
export async function writeBrief({ url, model, dataDir, promptFile, ask, fetch = globalThis.fetch, wait = 0, sleep, now = Date.now }) {
  const started = now();
  const watchlist = await readWatchlist(url, { fetch, wait, sleep: sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))) });
  if (!watchlist.saved) throw new BriefError(`No watchlist is saved yet. Open W at ${url}, add your symbols, then try again.`);
  if (watchlist.symbols.length === 0) throw new BriefError(`Your watchlist is empty. Add symbols in W at ${url}, then try again.`);

  const today = new Date(started).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const prompt = JSON.parse(promptFile).join("\n").replace("{today}", today);
  /** Claude's brief for `question`, the report it read, and whether a search of the filings answered. */
  async function draft(question) {
    const run = await ask(question, { prompt, model });
    const signIn = signedOut(run);
    if (signIn) throw new BriefError(signIn);
    if (run.failed) throw new BriefError(`Claude Code failed: ${run.failed}`);
    const report = run.calls.findLast(({ name, input, isError }) => name === "watchlist_report" && !isError && input.symbols === undefined)?.output;
    if (typeof report !== "object" || report === null || typeof report.date !== "string" || !Array.isArray(report.rows)) {
      const calls = run.calls.map(({ name }) => name).join(", ") || "none";
      throw new BriefError(`Claude didn't read the watchlist's report (its calls: ${calls}), so no brief was saved. Try again.`);
    }
    const text = run.answer.trim();
    if (!text) throw new BriefError("Claude's brief was empty, so none was saved. Try again.");
    const searched = run.calls.some(({ name, isError }) => name === "search_filings" && !isError);
    return { text, report, searched, model: run.model ?? model, mismatches: checkBrief(text, report, passagesOf(run)) };
  }

  let brief = await draft(QUESTION);
  const retried = brief.mismatches.length > 0;
  if (retried) {
    try {
      brief = await draft(retryQuestion(brief.mismatches));
    } catch (error) {
      // The second try failed: the first brief is saved, with its warning.
      if (!(error instanceof BriefError)) throw error;
    }
  }

  const seconds = Math.round((now() - started) / 1000);
  const { text, report, searched, mismatches } = brief;
  const file = join(dataDir, "briefs", `${report.date}.md`);
  await mkdir(dirname(file), { recursive: true });
  const top = mismatches.length > 0 ? `${warning(mismatches)}\n\n` : "";
  await writeFile(file, `${top}${opening(report)}\n\n${text}\n\n---\n\n${footer(report, { model: brief.model, seconds, prompt: hashOf(promptFile), retried, searched })}\n`);
  return { file, seconds, retried, mismatches };
}

/** Runs PowerShell, encoded so no quoting is lost; returns its output, or throws with its error. */
function powershell(script) {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new BriefError((result.stderr || result.stdout || "PowerShell failed").trim());
  return result.stdout ?? "";
}

/**
 * The PowerShell that registers the weekday task in Windows Task Scheduler, replacing any earlier one. It runs this
 * script with `node`, under conhost --headless so no window opens, as the background server runs.
 */
export function scheduleScript(time, { repo, node, systemRoot = "C:\\Windows" }) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new BriefError(`--schedule takes a time as HH:MM, e.g. 11:00, not ${time}.`);
  // Windows paths wherever this runs, so tests on Linux check what Windows gets.
  const conhost = win32.join(systemRoot, "System32", "conhost.exe");
  const args = `--headless "${node}" "${win32.join(repo, "scripts", "brief.mjs")}" --wait ${SCHEDULED_WAIT}`;
  const quote = (text) => `'${text.replaceAll("'", "''")}'`;
  return [
    `$action = New-ScheduledTaskAction -Execute ${quote(conhost)} -Argument ${quote(args)} -WorkingDirectory ${quote(repo)}`,
    `$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At ${quote(time)}`,
    // As local time with no zone, so it stays at that hour after the clocks change, rather than at that UTC time.
    `$trigger.StartBoundary = (Get-Date ${quote(time)}).ToString("yyyy-MM-dd'T'HH:mm:ss")`,
    // Woken for it, run late after a missed time (the PC was off), and stopped if it ever hangs.
    "$settings = New-ScheduledTaskSettingsSet -WakeToRun -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 20)",
    `Register-ScheduledTask -TaskName ${quote(TASK)} -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`,
  ].join("\n");
}

function schedule(time, repo) {
  if (process.platform !== "win32") throw new BriefError("--schedule uses Windows Task Scheduler. Elsewhere, run npm run brief from cron or launchd.");
  powershell(scheduleScript(time, { repo, node: process.execPath, systemRoot: process.env.SystemRoot }));
  return `Scheduled: "${TASK}" writes the brief on weekdays at ${time}, from ${repo}. The PC must be on or asleep, with you signed in. Each run adds a line to brief.log in the data folder.`;
}

function unschedule() {
  if (process.platform !== "win32") throw new BriefError("--unschedule uses Windows Task Scheduler.");
  powershell(`Unregister-ScheduledTask -TaskName '${TASK}' -Confirm:$false -ErrorAction SilentlyContinue`);
  return `Removed the "${TASK}" task, if there was one.`;
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        url: { type: "string", default: "http://localhost:3000" },
        model: { type: "string" },
        wait: { type: "string", default: "0" },
        schedule: { type: "string" },
        unschedule: { type: "boolean" },
      },
    }));
  } catch (error) {
    // Most likely PowerShell: npm keeps the flags when it loses the "--", and passes on only their values.
    console.error(`${error.message}\nIn Windows PowerShell, npm drops a bare --: quote it, as in npm run brief '--' --model sonnet. To schedule the brief, run npm run brief:schedule 11:00.`);
    process.exitCode = 1;
    return;
  }
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const envText = await readFile(join(repo, ".env.local"), "utf8").catch(() => "");
  const dataDir = setting("FINTERMINAL_DATA", envText) ?? join(homedir(), ".finterminal");
  const log = (line) => mkdir(dataDir, { recursive: true }).then(() => appendFile(join(dataDir, "brief.log"), `${new Date().toLocaleString("sv-SE")} ${line}\n`));
  try {
    if (values.schedule !== undefined) return console.log(schedule(values.schedule, repo));
    if (values.unschedule) return console.log(unschedule());
    const wait = Number(values.wait);
    if (!Number.isInteger(wait) || wait < 0) throw new BriefError(`--wait is seconds, 0 or more, not ${values.wait}.`);
    const model = values.model ?? setting("BRIEF_MODEL", envText) ?? "haiku";
    const promptFile = await readFile(new URL("./brief-prompt.json", import.meta.url), "utf8");
    const place = await claudeFolder(new URL("/api/mcp", values.url).href, "finterminal-brief-");
    try {
      const { file, seconds, retried, mismatches } = await writeBrief({ url: values.url, model, dataDir, promptFile, wait, ask: (question, options) => askClaude(question, place, options) });
      const how = mismatches.length > 0 ? `, flagged: ${mismatches.length} of its figures or quotes don't check out` : retried ? ", after a second try fixed its figures or quotes" : "";
      console.log(`Saved today's brief to ${file} in ${seconds} s${how}.`);
      for (const mismatch of mismatches) console.log(`  ${mismatch}`);
      await log(`saved ${file} in ${seconds} s with ${model}${how}`);
    } finally {
      await place.remove();
    }
  } catch (error) {
    const message = error instanceof BriefError ? error.message : `The brief failed: ${error.message}`;
    console.error(message);
    if (values.schedule === undefined && !values.unschedule) await log(`failed: ${message}`).catch(() => {});
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
