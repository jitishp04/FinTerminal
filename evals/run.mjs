// `npm run eval`: asks an agent each question in a set from evals/cases.mjs, with only FinTerminal's THS and DCA data, and grades the
// answers against the tools' results from the same run. Two agents, with the same prompt (src/lib/agent-prompt.json):
// - local, the default: ASK, the small model on this PC, asked at /api/ask as its panel asks. Free, no Claude usage.
//   If Ollama isn't answering, the run starts `ollama serve` and stops it afterwards.
// - claude: Claude Code headless (`claude -p`) on your subscription, signed in as in your terminal, through the MCP
//   endpoint. It starts in an empty folder, so no project instructions load, with no built-in tools.
// FinTerminal must be running: the background server at :3000, or a dev server with --url.
//   npm run eval
//   npm run eval -- --agent claude
//   npm run eval -- --only dca-zone,advice --url http://localhost:3001 --model qwen3.5:4b
//   npm run eval -- --set dev --limit 20
// --set picks the questions: core (the default, ten hand-written ones), or dev or holdout, generated from templates
// across many symbols (see cases.mjs). --limit runs a sample of them, the same one each time.
// --model picks the Ollama model for local runs (FinTerminal's OLLAMA_MODEL by default), or the Claude model for
// Claude runs (Haiku by default, the cheapest, which passes every case).
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, parseEnv } from "node:util";
import { select } from "./cases.mjs";
import { askLocal, ensureOllama, hasAsk } from "./local.mjs";
import { readRun } from "./stream.mjs";

const { values: options } = parseArgs({
  options: {
    agent: { type: "string", default: "local" },
    url: { type: "string", default: "http://localhost:3000" },
    only: { type: "string" },
    set: { type: "string", default: "core" },
    limit: { type: "string" },
    model: { type: "string" },
  },
});
if (options.agent !== "local" && options.agent !== "claude") {
  console.error(`--agent is local or claude, not ${options.agent}.`);
  process.exit(1);
}
const LOCAL = options.agent === "local";
const MODEL = options.model ?? (LOCAL ? undefined : "haiku");
const ENDPOINT = new URL(LOCAL ? "/api/ask" : "/api/mcp", options.url).href;
const SERVER = "finterminal";
/** Long enough for a first answer that loads the local model from disk, or a slow Yahoo. */
const TIMEOUT = 5 * 60_000;

/** Exits with what to do. */
function stop(...lines) {
  for (const line of lines) console.error(line);
  process.exit(1);
}

/** The MCP endpoint's tools, or an exit with what to do. */
async function mcpTools() {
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
    stop(`FinTerminal's MCP endpoint isn't answering at ${ENDPOINT}: ${error.message}.`, "Start FinTerminal, or point at one with --url http://localhost:3001.");
  }
}

/** Where FinTerminal asks Ollama: OLLAMA_URL, from the environment or .env.local as Next reads it, or Ollama's own. */
async function ollamaUrl() {
  const local = await readFile(new URL("../.env.local", import.meta.url), "utf8").catch(() => "");
  return process.env.OLLAMA_URL || parseEnv(local).OLLAMA_URL || "http://127.0.0.1:11434";
}

/** Checks that FinTerminal has ASK and that Ollama answers. Returns what stops an Ollama this run started. */
async function localReady() {
  let ready;
  try {
    ready = await hasAsk(options.url);
  } catch (error) {
    stop(`FinTerminal isn't answering at ${options.url}: ${error.message}.`, "Start FinTerminal, or point at one with --url http://localhost:3001.");
  }
  if (!ready) stop(`FinTerminal at ${options.url} has no ASK yet. Restart it on a build that has (npm run service restart), or use --url.`);
  try {
    return await ensureOllama(await ollamaUrl());
  } catch (error) {
    stop(error.message);
  }
}

/** Asks Claude one question, from `folder`, with only FinTerminal's tools. */
function askClaude(question, folder, config, prompt) {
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
    MODEL,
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

let cases;
try {
  cases = select(options.set, { only: options.only?.split(",").map((id) => id.trim()), limit: options.limit === undefined ? undefined : Number(options.limit) });
} catch (error) {
  stop(error.message);
}
const countBy = (list) => Object.entries(Object.groupBy(list, ({ category }) => category)).map(([category, each]) => `${category} ${each.length}`).join(" · ");
const ID_WIDTH = Math.max(16, ...cases.map(({ id }) => id.length));

let stopOllama = () => {};
let ask;
let cleanUp = async () => {};
if (LOCAL) {
  stopOllama = await localReady();
  ask = (question) => askLocal(options.url, question, MODEL, TIMEOUT);
  console.log(`${cases.length} ${options.set} cases (${countBy(cases)}) for the local agent at ${ENDPOINT}${MODEL ? ` with ${MODEL}` : ""}. The first may take longer: it loads the model.\n`);
} else {
  const tools = await mcpTools();
  console.log(`${cases.length} ${options.set} cases (${countBy(cases)}) for Claude (${MODEL}) at ${ENDPOINT} (tools: ${tools.join(", ")})\n`);
  const folder = await mkdtemp(join(tmpdir(), "finterminal-eval-"));
  const config = join(folder, "mcp.json");
  await writeFile(config, JSON.stringify({ mcpServers: { [SERVER]: { type: "http", url: ENDPOINT } } }));
  // The same prompt and date ASK gives the local model (src/lib/agent.ts), so the two agents are compared fairly.
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const prompt = JSON.parse(await readFile(new URL("../src/lib/agent-prompt.json", import.meta.url), "utf8")).join("\n").replace("{today}", today);
  ask = (question) => askClaude(question, folder, config, prompt);
  cleanUp = () => rm(folder, { recursive: true, force: true });
}

const results = [];
try {
  for (const testCase of cases) {
    const started = Date.now();
    const run = await ask(testCase.question);
    run.ms ??= Date.now() - started;
    const checks = grade(testCase, run);
    const pass = checks.every((check) => check.pass);
    results.push({ ...testCase, grade: undefined, pass, checks, ...run });
    const calls = `${run.calls.length} ${run.calls.length === 1 ? "call " : "calls"}`;
    console.log(`${pass ? "PASS" : "FAIL"}  ${testCase.id.padEnd(ID_WIDTH)} ${testCase.category.padEnd(11)} ${calls} ${`${(run.ms / 1000).toFixed(1)}s`.padStart(6)}`);
    for (const check of checks.filter((each) => !each.pass)) console.log(`        x ${check.name}: ${check.detail}`);
    if (!LOCAL && /authenticat|log ?in/i.test(run.failed ?? "")) {
      console.error("\nClaude Code isn't signed in. Run `claude` in your terminal, sign in with /login, then try again.");
      break;
    }
    if (LOCAL && /isn't running|isn't downloaded/.test(run.failed ?? "")) {
      console.error(`\n${run.failed}`);
      break;
    }
  }
} finally {
  await cleanUp();
  stopOllama();
}

const categories = [...new Set(results.map(({ category }) => category))];
const tally = (list) => `${list.filter(({ pass }) => pass).length}/${list.length}`;
console.log(`\n${categories.map((category) => `${category} ${tally(results.filter((each) => each.category === category))}`).join(" · ")}`);
const model = results.find((each) => each.model)?.model ?? MODEL ?? "unknown model";
await mkdir(new URL("./results/", import.meta.url), { recursive: true });
const file = `${new Date().toISOString().replaceAll(":", "-").slice(0, 19)}-${options.agent}-${options.set}.json`;
await writeFile(new URL(`./results/${file}`, import.meta.url), JSON.stringify({ agent: options.agent, set: options.set, endpoint: ENDPOINT, model, cases: results }, null, 2));
console.log(`${tally(results)} ${options.set} cases passed with ${model} (${options.agent}). Saved evals/results/${file}.`);
process.exitCode = results.length === cases.length && results.every(({ pass }) => pass) ? 0 : 1;
