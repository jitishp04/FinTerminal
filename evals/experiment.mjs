// What a run of `npm run eval` was, so two runs can be compared knowing what changed between them: the code (git
// commit), the agent's prompt, and the tools it saw.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

/** A short, stable fingerprint of `text`. */
export const hashOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);

/** A fingerprint of tools as an agent sees them (name, description, input schema), whatever order they're listed in. */
export const toolsHash = (tools) =>
  hashOf(JSON.stringify([...tools].sort((a, b) => a.name.localeCompare(b.name)).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))));

/** This checkout's commit, and whether it has uncommitted changes. Undefined outside git. */
export function gitState(cwd) {
  try {
    const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return { commit: git("rev-parse", "--short", "HEAD"), dirty: git("status", "--porcelain").length > 0 };
  } catch {
    return { commit: undefined, dirty: undefined };
  }
}
