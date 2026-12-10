import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The folder for what FinTerminal keeps about you: the watchlist, and later each day's brief. FINTERMINAL_DATA, or
 * ~/.finterminal. Outside the repo, so your positions never reach git. In the home folder rather than %LOCALAPPDATA%,
 * because the Claude app redirects AppData writes from its sessions into a private copy: a dev server started there
 * would see other files than the background server. Server code only.
 */
export const dataDir = () => process.env.FINTERMINAL_DATA || join(homedir(), ".finterminal");
