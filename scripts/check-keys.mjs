// Fails if a value from .env.local reached the files sent to the browser. Run it after `npm run build`.
// It reports names and paths, never a value.
// Sent to the browser: everything in .next/static, and the pages prerendered at build time, which Next writes
// under .next/server: .html, .rsc (with the segment payloads used for prefetching), a static route's .body, and
// the .meta that holds their response headers. The rest of .next/server is server code and manifests.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const NAMES = ["FRED_API_KEY", "FINNHUB_API_KEY", "SEC_USER_AGENT"];
const PRERENDERED = /\.(html|rsc|body|meta)$/;

if (!existsSync(".next/static") || !existsSync(".next/server")) {
  console.error("Nothing to check: run `npm run build` first.");
  process.exit(1);
}

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

const env = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const secrets = NAMES.flatMap((name) => {
  const value = env.match(new RegExp(`^${name}=(.*)$`, "m"))?.[1]?.trim().replace(/^["']|["']$/g, "");
  return value ? [{ name, value }] : [];
});

const files = [...filesIn(".next/static"), ...filesIn(".next/server").filter((file) => PRERENDERED.test(file))];

const leaks = files.flatMap((file) => {
  const contents = readFileSync(file);
  return secrets.filter(({ value }) => contents.includes(value)).map(({ name }) => `${name} is in ${file}`);
});

console.log(`Checked ${files.length} files for ${secrets.length} of ${NAMES.length} values.`);
if (leaks.length > 0) {
  console.error(leaks.join("\n"));
  process.exit(1);
}
console.log("No key values found.");
