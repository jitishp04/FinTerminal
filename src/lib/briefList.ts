// The stocks the cloud's daily brief covers. The cloud can't read this PC, so the PC sends them: if the data folder has
// `brief-list`, a clone of a private repository of the user's, its symbols.txt gets the names of what they own, committed
// and pushed when they change. Names only, never shares, costs or targets. Server code only.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { dataDir, writeData } from "./dataDir";
import { readPortfolio } from "./portfolioFile";

const FOLDER = "brief-list";
const FILE = "symbols.txt";

/** What was last pushed since the server started, and the send under way: git allows one at a time. */
let sent: string | undefined;
let sending = Promise.resolve();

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

/** What they own, a name a line. Yahoo doesn't have what they price themselves. */
async function list(): Promise<string> {
  const { holdings } = await readPortfolio();
  return holdings.filter(({ own }) => !own).map(({ symbol }) => `${symbol}\n`).join("");
}

/**
 * Sends the list if it isn't what was last sent. Called after the portfolio is read or saved, so what failed to send,
 * with the PC offline, goes the next time FinTerminal is opened. Never throws: failures go to the log.
 */
export function sendBriefList(): Promise<void> {
  if (!existsSync(join(dataDir(), FOLDER, ".git"))) return Promise.resolve();
  sending = sending.then(async () => {
    try {
      const text = await list();
      if (text === sent) return;
      await writeData(join(FOLDER, FILE), text);
      if (await git("status", "--porcelain", "--", FILE)) {
        await git("add", "--", FILE);
        await git("commit", "--quiet", "--message", "Update the brief's stocks", "--", FILE);
      }
      await git("push", "--quiet", "origin", "HEAD");
      sent = text;
    } catch (error) {
      console.error("Couldn't send the daily brief its stocks:", error);
    }
  });
  return sending;
}
