import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ApiError } from "./api";

/**
 * The folder for what FinTerminal keeps about you: the watchlist, and each day's table. FINTERMINAL_DATA, or
 * ~/.finterminal. Outside the repo, so your positions never reach git. In the home folder rather than %LOCALAPPDATA%,
 * because the Claude app redirects AppData writes from its sessions into a private copy: a dev server started there
 * would see other files than the background server. Server code only.
 */
export const dataDir = () => process.env.FINTERMINAL_DATA || join(homedir(), ".finterminal");

/** Writes `text` to `path` in the data folder whole: beside the old file, then swapped in, so a failed write never leaves half a file. */
export async function writeData(path: string, text: string): Promise<void> {
  const file = join(dataDir(), path);
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, text);
    await rename(`${file}.tmp`, file);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new ApiError(500, `Can't write to ${dataDir()}${code ? ` (${code})` : ""}.`);
  }
}
