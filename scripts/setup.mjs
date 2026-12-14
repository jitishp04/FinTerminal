// `npm run setup`: from a fresh clone to a running FinTerminal with your own keys.
// 1. Checks Node, and installs the dependencies (npm ci) if they aren't there.
// 2. Asks for the three free keys one at a time, checks each with one request, and writes .env.local. Keys are never
//    printed: one already set shows as "set", and Enter keeps it.
// 3. Builds, then starts at the first free port from 3000. `node scripts/setup.mjs --no-start` stops after the build.
// Plain Node with no dependencies, so it runs before npm ci.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const NODE_MAJOR = 22;
const NEXT = join(REPO, "node_modules", "next", "dist", "bin", "next");

/** The keys it asks for, in order, with what each unlocks and where to get it. */
export const KEYS = [
  {
    name: "SEC_USER_AGENT",
    unlocks: "FA, CF, INS and DCF: SEC financials, filings and insider trades",
    how: "No signup. The SEC asks for your name and email, for example: FinTerminal Jane Doe jane@example.com",
  },
  {
    name: "FRED_API_KEY",
    unlocks: "ECO, CURV, DCF, and the Treasury comparison in VAL",
    how: "Create a free account at https://fredaccount.stlouisfed.org/apikeys, then request a key.",
  },
  {
    name: "FINNHUB_API_KEY",
    unlocks: "live prices, a backup for quotes, and more headlines in N. Optional",
    how: "Register at https://finnhub.io/register and copy the key from your dashboard.",
  },
];

/** One request that works only with a good key, and what a refusal means. */
const CHECKS = {
  SEC_USER_AGENT: (value) => ({
    url: "https://www.sec.gov/files/company_tickers.json",
    headers: { "User-Agent": value },
    refused: "the SEC refused it. Give your name and a real email",
  }),
  FRED_API_KEY: (value) => ({
    url: `https://api.stlouisfed.org/fred/series?series_id=DGS10&file_type=json&api_key=${encodeURIComponent(value)}`,
    refused: "FRED didn't accept the key",
  }),
  FINNHUB_API_KEY: (value) => ({
    url: `https://finnhub.io/api/v1/quote?symbol=AAPL&token=${encodeURIComponent(value)}`,
    refused: "Finnhub didn't accept the key",
  }),
};

/**
 * Checks a key with one request. `ok` is true if it works, false with the reason if it doesn't, and undefined if it
 * couldn't be checked. A reason never holds the key.
 */
export async function checkKey(name, value, fetchImpl = fetch) {
  if (name === "SEC_USER_AGENT" && !/\S+@\S+\.\S+/.test(value)) {
    return { ok: false, reason: "it needs an email address, for example: FinTerminal Jane Doe jane@example.com" };
  }
  const { url, headers, refused } = CHECKS[name](value);
  let response;
  try {
    response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15_000) });
  } catch {
    return { ok: undefined, reason: "it couldn't be checked: no answer from the source" };
  }
  if (response.ok) return { ok: true };
  if ([400, 401, 403].includes(response.status)) return { ok: false, reason: refused };
  return { ok: undefined, reason: `it couldn't be checked: the source answered ${response.status}` };
}

const line = (name) => new RegExp(`^\\s*${name}\\s*=(.*)$`);

/** The values set in an env file's text, by name. An empty one isn't set. */
export function readEnv(text) {
  const values = {};
  for (const { name } of KEYS) {
    const match = text.split(/\r?\n/).map((each) => each.match(line(name))).find(Boolean);
    const value = match?.[1].trim().replace(/^(["'])(.*)\1$/, "$2");
    if (value) values[name] = value;
  }
  return values;
}

/** `text`, an env file, with each of `values` set: in place of its line, or at the end. Other lines stay as they are. */
export function mergeEnv(text, values) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  for (const [name, value] of Object.entries(values)) {
    const at = lines.findIndex((each) => line(name).test(each));
    if (at >= 0) lines[at] = `${name}=${value}`;
    else lines.push(`${name}=${value}`);
  }
  return `${lines.join("\n")}\n`;
}

/** The first port from `from` that `isFree` says is free, trying ten. */
export async function firstFreePort(isFree, from = 3000) {
  for (let port = from; port < from + 10; port++) {
    if (await isFree(port)) return port;
  }
  throw new Error(`Ports ${from} to ${from + 9} are all taken. Stop something using one, then run npm start.`);
}

/** Whether nothing listens on `port` on this PC, where FinTerminal listens. */
const isFree = (port) =>
  new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });

const say = (text = "") => console.log(text);

function fail(text) {
  console.error(text);
  process.exit(1);
}

/**
 * The commands it runs show their output, and get no input: on Windows, a process started on the input the questions
 * were read from can hang until that input closes.
 */
const STDIO = ["ignore", "inherit", "inherit"];

/** Runs an npm command here. npm is a .cmd shim on Windows, which Node runs only through a shell. */
function npm(args) {
  const result = spawnSync(`npm ${args.join(" ")}`, { cwd: REPO, stdio: STDIO, shell: true });
  if (result.status !== 0) fail(`npm ${args[0] === "run" ? args.slice(0, 2).join(" ") : args[0]} failed. Fix what it says above, then run npm run setup again.`);
}

/** Asks questions on the terminal. Reads piped answers too, which arrive before they're asked. */
function prompter() {
  const reader = createInterface({ input: process.stdin });
  const lines = reader[Symbol.asyncIterator]();
  const ask = async (question) => {
    process.stdout.write(question);
    const { value, done } = await lines.next();
    if (done || !process.stdin.isTTY) process.stdout.write("\n");
    return done ? "" : value.trim();
  };
  ask.close = () => reader.close();
  return ask;
}

async function main() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < NODE_MAJOR) fail(`FinTerminal needs Node.js ${NODE_MAJOR} or later, and this is ${process.version}. Get it at https://nodejs.org`);

  if (!existsSync(join(REPO, "node_modules", "next"))) {
    say("Installing FinTerminal's dependencies…");
    npm(["ci", "--no-audit", "--no-fund"]);
  }

  const file = join(REPO, ".env.local");
  const had = existsSync(file);
  const text = readFileSync(had ? file : join(REPO, ".env.example"), "utf8");
  const set = readEnv(text);
  say();
  say("Three free keys unlock more of FinTerminal. None needs a credit card, and they stay in .env.local on this PC.");
  say("Quotes and charts work without any, so you can skip them and run npm run setup again later.");
  const ask = prompter();
  const values = {};
  for (const key of KEYS) {
    say();
    say(`${key.name}: ${key.unlocks}.`);
    say(`  ${key.how}`);
    const answer = await ask(set[key.name] ? "  It's set. Press Enter to keep it, or paste a new one: " : "  Paste it, or press Enter to skip: ");
    if (!answer) continue;
    const { ok, reason } = await checkKey(key.name, answer);
    if (ok) say("  ✓ It works.");
    else if (ok === undefined) say(`  Saved, but ${reason}.`);
    else {
      say(`  ✗ Not saved: ${reason}.`);
      if (!/^y/i.test(await ask("  Save it anyway? [y/N] "))) continue;
    }
    values[key.name] = answer;
  }
  ask.close();
  if (!had || Object.keys(values).length > 0) writeFileSync(file, mergeEnv(text, values));
  say();
  say(had ? `.env.local: ${Object.keys(values).length || "no"} keys changed.` : "Wrote .env.local.");

  say("Building FinTerminal, which takes a minute or two…");
  npm(["run", "build"]);
  if (process.argv.includes("--no-start")) {
    say("Built. Start it with: npm start");
    return;
  }

  const port = await firstFreePort(isFree).catch((error) => fail(error.message));
  const url = `http://localhost:${port}`;
  say();
  // A bare -- after npm start is dropped by Windows PowerShell, so another port is started with npx.
  const again = port === 3000 ? "npm start" : `npx next start -H 127.0.0.1 -p ${port}`;
  say(`FinTerminal is starting at ${url}. Ctrl+C stops it, and ${again} starts it again.`);
  say(`To let Claude Code use it: claude mcp add --transport http finterminal ${url}/api/mcp`);
  say();
  spawnSync(process.execPath, [NEXT, "start", "-H", "127.0.0.1", "-p", String(port)], { cwd: REPO, stdio: STDIO });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
