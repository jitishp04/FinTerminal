// `npm run brief:cloud`: the daily brief from start to finish on a machine that keeps nothing between runs, such as a
// scheduled Claude Code cloud session with your PC off. It builds FinTerminal, serves it from an empty data folder with
// the watchlist in WATCHLIST, runs `npm run brief` against it, prints the brief, then stops the server and deletes the
// folder. There's no earlier day to compare with, so the server works the last weekday's table out again from the
// prices before it (REBUILD_LAST_DAY, in src/lib/mcpTools.ts).
// WATCHLIST is your positions, as "AAPL, KO, VOLV-B.ST". It goes in the cloud environment's settings, never in this
// repo, which is public.
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const NEXT = join(REPO, "node_modules", "next", "dist", "bin", "next");
/** Neither the background server's port nor a dev server's, so it also runs on the PC. */
const PORT = 3002;
const FINTERMINAL = `http://localhost:${PORT}`;
/** How many seconds the server has to start. */
const START = 60;

/** The symbols in WATCHLIST, split at commas, spaces or lines. The server checks them. */
export const symbolsFrom = (watchlist = "") => watchlist.split(/[\s,]+/).filter(Boolean);

/** Saves the watchlist on the server, waiting for it to start. Throws if it doesn't, or if a symbol isn't one. */
async function saveWatchlist(symbols) {
  for (let waited = 0; waited < START; waited++) {
    const response = await fetch(`${FINTERMINAL}/api/watchlist`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbols }),
    }).catch(() => undefined);
    if (response?.ok) return;
    if (response) throw new Error(`WATCHLIST wasn't accepted: ${(await response.json()).error}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`FinTerminal didn't start within ${START} s.`);
}

async function main() {
  const symbols = symbolsFrom(process.env.WATCHLIST);
  if (symbols.length === 0) throw new Error('WATCHLIST isn\'t set. Add it to the cloud environment\'s variables, e.g. WATCHLIST="AAPL, KO, VOLV-B.ST".');
  const data = await mkdtemp(join(tmpdir(), "finterminal-cloud-"));
  const env = { ...process.env, FINTERMINAL_DATA: data, REBUILD_LAST_DAY: "true" };
  let server;
  try {
    console.log("Building FinTerminal.");
    const build = spawnSync(process.execPath, [NEXT, "build"], { cwd: REPO, encoding: "utf8", windowsHide: true });
    if (build.status !== 0) throw new Error(`The build failed:\n${build.stdout}${build.stderr}`);
    server = spawn(process.execPath, [NEXT, "start", "-H", "127.0.0.1", "-p", String(PORT)], { cwd: REPO, env, stdio: ["ignore", "ignore", "inherit"], windowsHide: true });
    await saveWatchlist(symbols);
    console.log(`Writing the brief of ${symbols.length} symbols. With their filings to fetch, it can take a few minutes.`);
    const brief = spawnSync(process.execPath, [join(REPO, "scripts", "brief.mjs"), "--url", FINTERMINAL], { env, stdio: "inherit", windowsHide: true });
    // It has said why.
    if (brief.status !== 0) return void (process.exitCode = 1);
    const briefs = join(data, "briefs");
    const file = (await readdir(briefs)).find((name) => name.endsWith(".md"));
    console.log(`\n${await readFile(join(briefs, file), "utf8")}`);
  } finally {
    server?.kill();
    // Windows may hold the files for a moment after the server stops.
    await rm(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
