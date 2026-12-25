// The stocks the cloud's daily brief covers. The cloud can't read this PC, so the PC sends them: if the data folder has
// `brief-list`, a clone of a private repository of the user's, its symbols.txt gets the names of what they own and watch,
// committed and pushed when they change. Names only, never shares, costs or targets. Server code only.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { dataDir, writeData } from "./dataDir";
import { readPortfolio } from "./portfolioFile";
import { MAX_QUOTE_SYMBOLS } from "./types";
import { readWatchlist } from "./watchlistFile";

const FOLDER = "brief-list";
const FILE = "symbols.txt";

/** What was last pushed, and the send under way. On globalThis, as each route may have its own copy of this module. */
const shared = globalThis as typeof globalThis & { briefList?: { sent?: string; sending: Promise<void> } };

/** Git in the clone. It never asks for a password, as nobody would see it, and the commits are FinTerminal's. */
async function git(...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", ["-c", "user.name=FinTerminal", "-c", "user.email=finterminal@localhost", ...args], {
    cwd: join(dataDir(), FOLDER),
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
    timeout: 60_000,
    windowsHide: true,
  });
  return stdout;
}

/** What they own, then what else they watch, a name a line, as many as a watchlist holds. Yahoo doesn't have what they price themselves. */
async function list(): Promise<string> {
  const [{ holdings }, watchlist] = await Promise.all([readPortfolio(), readWatchlist()]);
  const symbols = new Set([...holdings.filter(({ own }) => !own).map(({ symbol }) => symbol), ...(watchlist.saved ? watchlist.symbols : [])]);
  return [...symbols].slice(0, MAX_QUOTE_SYMBOLS).map((symbol) => `${symbol}\n`).join("");
}

/**
 * Sends the list if it isn't what was last sent. Called after the portfolio or the watchlist is read or saved, so what
 * failed to send, with the PC offline, goes the next time FinTerminal is opened. Never throws: failures go to the log.
 */
export function sendBriefList(): Promise<void> {
  if (!existsSync(join(dataDir(), FOLDER, ".git"))) return Promise.resolve();
  const state = (shared.briefList ??= { sending: Promise.resolve() });
  state.sending = state.sending.then(async () => {
    try {
      const text = await list();
      if (text === state.sent) return;
      await writeData(join(FOLDER, FILE), text);
      if (await git("status", "--porcelain", "--", FILE)) {
        await git("add", "--", FILE);
        await git("commit", "--quiet", "--message", "Update the brief's stocks", "--", FILE);
      }
      await git("push", "--quiet", "origin", "HEAD");
      state.sent = text;
    } catch (error) {
      console.error("Couldn't send the daily brief its stocks:", error);
    }
  });
  return state.sending;
}
