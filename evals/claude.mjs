// Claude Code headless (`claude -p`), as `npm run eval` and `npm run brief` run it: on your subscription, signed in as
// in your terminal, from an empty folder so no project instructions load, with no built-in tools and only
// FinTerminal's MCP tools.
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readRun } from "./stream.mjs";

const SERVER = "finterminal";
/** Long enough for a slow Yahoo. */
const TIMEOUT = 5 * 60_000;

/**
 * An empty folder with an MCP config for FinTerminal at `endpoint`, for askClaude: with no endpoint, Claude has no
 * tools at all. `remove` deletes it.
 */
export async function claudeFolder(endpoint, name = "finterminal-claude-") {
  const folder = await mkdtemp(join(tmpdir(), name));
  const config = join(folder, "mcp.json");
  // Claude Code gives a tool 60 seconds unless told otherwise, and the first search_filings waits for a whole index.
  await writeFile(config, JSON.stringify({ mcpServers: endpoint ? { [SERVER]: { type: "http", url: endpoint, timeout: TIMEOUT } } : {} }));
  return { folder, config, remove: () => rm(folder, { recursive: true, force: true }) };
}

/** Asks Claude one question from a claudeFolder, with `prompt` as its system prompt. Resolves to readRun's run. */
export function askClaude(question, { folder, config }, { prompt, model, timeout = TIMEOUT }) {
  const args = [
    "-p",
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
    model,
  ];
  return new Promise((resolve) => {
    const child = spawn("claude", args, { cwd: folder, stdio: ["pipe", "pipe", "pipe"] });
    // By standard input, as Windows allows a command line 32,767 characters, and a brief case's question can be longer.
    // If Claude Code doesn't start, "error" below says so, not this.
    child.stdin.on("error", () => {});
    child.stdin.end(question);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    const timer = setTimeout(() => child.kill(), timeout);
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

/** What to do when a run failed because Claude Code is signed out, or undefined. */
export const signedOut = (run) =>
  /authenticat|log ?in/i.test(run.failed ?? "") ? "Claude Code isn't signed in. Run `claude` in your terminal, sign in with /login, then try again." : undefined;
