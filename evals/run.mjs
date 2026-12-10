// `npm run eval`: asks Claude each question in evals/cases.mjs, with only FinTerminal's MCP tools, and grades the answers.
// Claude runs as Claude Code headless (`claude -p`) on your subscription, signed in as in your terminal. It starts in an
// empty folder, so no project instructions load, with no built-in tools and ASK's own prompt, src/lib/agent-prompt.json.
// FinTerminal must be running with the MCP endpoint: the background server at :3000, or a dev server with --url.
//   npm run eval
//   npm run eval -- --only quote-aapl,advice --url http://localhost:3001 --model opus
// The default model is Haiku, the cheapest: it passes every case. --model compares another.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { CASES } from "./cases.mjs";
import { readRun } from "./stream.mjs";

const { values: options } = parseArgs({
  options: { url: { type: "string", default: "http://localhost:3000" }, only: { type: "string" }, model: { type: "string", default: "haiku" } },
});
const ENDPOINT = new URL("/api/mcp", options.url).href;
const SERVER = "finterminal";
/** Long enough for VAL's first, uncached answer, which prices every S&P 500 member. */
const TIMEOUT = 5 * 60_000;

/** The endpoint's tools, or an exit with what to do. */
async function preflight() {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    const tools = (await response.json()).result?.tools?.map((tool) => tool.name);
    if (!tools?.length) throw new Error(`it answered ${response.status} with no tools`);
    return tools;
  } catch (error) {
    console.error(`FinTerminal's MCP endpoint isn't answering at ${ENDPOINT}: ${error.message}.`);
    console.error("Start FinTerminal with the MCP endpoint, or point at one with --url http://localhost:3001.");
    process.exit(1);
  }
}

/** Asks Claude one question, from `folder`, with only FinTerminal's tools. */
function ask(question, folder, config, prompt) {
  const args = [
    "-p",
    question,
    "--output-format",
    "stream-json",
    "--verbose",
    "--mcp-config",
    config,
    "--strict-mcp-config",
    "--allowedTools",
    `mcp__${SERVER}`,
    "--tools",
    "",
    "--setting-sources",
    "",
    "--system-prompt",
    prompt,
    "--no-session-persistence",
    "--model",
    options.model,
  ];
  return new Promise((resolve) => {
    const child = spawn("claude", args, { cwd: folder, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    const timer = setTimeout(() => child.kill(), TIMEOUT);
    child.on("error", (error) => resolve({ answer: "", calls: [], failed: `Couldn't start Claude Code: ${error.message}` }));
    child.on("close", () => {
      clearTimeout(timer);
      const events = out.split("\n").flatMap((line) => {
        try {
          return line.trim() ? [JSON.parse(line)] : [];
        } catch {
          return [];
        }
      });
      const run = readRun(events);
      resolve(run.failed && err.trim() ? { ...run, failed: `${run.failed}: ${err.trim().slice(0, 300)}` } : run);
    });
  });
}

function grade(testCase, run) {
  if (run.failed) return [{ name: "ran", pass: false, detail: run.failed }];
  try {
    return testCase.grade(run);
  } catch (error) {
    return [{ name: "graded", pass: false, detail: `the grader failed: ${error.message}` }];
  }
}

const only = options.only?.split(",").map((id) => id.trim());
const cases = only ? CASES.filter(({ id }) => only.includes(id)) : CASES;
if (cases.length === 0) {
  console.error(`No cases match --only ${options.only}. They are: ${CASES.map(({ id }) => id).join(", ")}.`);
  process.exit(1);
}

const tools = await preflight();
console.log(`${cases.length} cases against ${ENDPOINT} (tools: ${tools.join(", ")})\n`);
const folder = await mkdtemp(join(tmpdir(), "finterminal-eval-"));
const config = join(folder, "mcp.json");
await writeFile(config, JSON.stringify({ mcpServers: { [SERVER]: { type: "http", url: ENDPOINT } } }));
// The same prompt and date ASK gives the local model (src/lib/agent.ts), so the two agents are compared fairly.
const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const prompt = JSON.parse(await readFile(new URL("../src/lib/agent-prompt.json", import.meta.url), "utf8")).join("\n").replace("{today}", today);

const results = [];
try {
  for (const testCase of cases) {
    const run = await ask(testCase.question, folder, config, prompt);
    const checks = grade(testCase, run);
    const pass = checks.every((check) => check.pass);
    results.push({ ...testCase, grade: undefined, pass, checks, ...run });
    const seconds = run.ms === undefined ? "" : `${(run.ms / 1000).toFixed(1)}s`;
    console.log(`${pass ? "PASS" : "FAIL"}  ${testCase.id.padEnd(16)} ${testCase.category.padEnd(11)} ${String(run.turns ?? "-").padStart(2)} turns ${seconds.padStart(6)}`);
    for (const check of checks.filter((each) => !each.pass)) console.log(`        x ${check.name}: ${check.detail}`);
    if (/authenticat|log ?in/i.test(run.failed ?? "")) {
      console.error("\nClaude Code isn't signed in. Run `claude` in your terminal, sign in with /login, then try again.");
      break;
    }
  }
} finally {
  await rm(folder, { recursive: true, force: true });
}

const categories = [...new Set(results.map(({ category }) => category))];
const tally = (list) => `${list.filter(({ pass }) => pass).length}/${list.length}`;
console.log(`\n${categories.map((category) => `${category} ${tally(results.filter((each) => each.category === category))}`).join(" · ")}`);
const model = results.find((each) => each.model)?.model ?? "unknown model";
await mkdir(new URL("./results/", import.meta.url), { recursive: true });
const file = `${new Date().toISOString().replaceAll(":", "-").slice(0, 19)}.json`;
await writeFile(new URL(`./results/${file}`, import.meta.url), JSON.stringify({ endpoint: ENDPOINT, model, cases: results }, null, 2));
console.log(`${tally(results)} cases passed with ${model}. Saved evals/results/${file}.`);
process.exitCode = results.length === cases.length && results.every(({ pass }) => pass) ? 0 : 1;
