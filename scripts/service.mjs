// Runs FinTerminal in the background at http://localhost:3000, and starts it whenever you sign in to Windows.
//
//   npm run service install     start it now, and at every sign-in
//   npm run service uninstall   stop it, and undo everything `install` did
//   npm run service start | stop | restart
//
// It serves a production build of `main` from its own copy of the repo, a git worktree in
// %LOCALAPPDATA%\FinTerminal\app, so switching branches, `npm ci` or `npm run build` in a checkout can't break it.
// Each start moves that copy to `main`, then installs and builds only if that changed anything.
// It reads keys from the main checkout's .env.local, and listens on 127.0.0.1 only.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 3000;
const URL = `http://localhost:${PORT}`;
const HOME = join(process.env.LOCALAPPDATA ?? "", "FinTerminal");
/** The copy of the repo it serves. */
const APP = join(HOME, "app");
/** A copy of this script, which is what Windows runs at sign-in, so it's there whatever a checkout has. */
const LAUNCHER = join(HOME, "service.mjs");
const LOG = join(HOME, "server.log");
const NEXT = join(APP, "node_modules", "next", "dist", "bin", "next");
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const NAME = "FinTerminal";
// conhost --headless runs node with no window. It must start with no standard handles, as it does at sign-in
// and through WMI, or it exits at once.
const COMMAND = `"${join(process.env.SystemRoot ?? "C:\\Windows", "System32", "conhost.exe")}" --headless "${process.execPath}" "${LAUNCHER}" serve`;

const commands = { install, uninstall, start, stop, restart, serve };
const command = commands[process.argv[2]];
if (process.platform !== "win32") fail("The background service is for Windows.");
if (!command) fail("Usage: npm run service <install|uninstall|start|stop|restart>");
// Some commands are synchronous, and any of them may throw: both go through fail.
try {
  await command();
} catch (error) {
  fail(error.message);
}

async function install() {
  refuseIfRedirected();
  mkdirSync(HOME, { recursive: true });
  if (!existsSync(APP)) run("git", ["worktree", "add", "--detach", APP, "main"], { cwd: dirname(import.meta.dirname) });
  copyFileSync(fileURLToPath(import.meta.url), LAUNCHER);
  run("reg", ["add", RUN_KEY, "/v", NAME, "/t", "REG_SZ", "/d", COMMAND, "/f"], { stdio: "ignore" });
  console.log("FinTerminal now starts whenever you sign in to Windows. Task Manager lists it under Startup apps.");
  await start();
}

function uninstall() {
  refuseIfRedirected();
  stop();
  spawnSync("reg", ["delete", RUN_KEY, "/v", NAME, "/f"], { stdio: "ignore" });
  rmSync(HOME, { recursive: true, force: true });
  spawnSync("git", ["worktree", "prune"], { cwd: dirname(import.meta.dirname) });
  console.log(`FinTerminal no longer starts at sign-in, and ${HOME} is gone.`);
}

async function start() {
  if (serving().length > 0) return console.log(`FinTerminal is already running at ${URL}.`);
  if (await listening()) fail(`Something else is using port ${PORT}, probably \`npm run dev\`. Stop it, then try again.`);
  if (!existsSync(LAUNCHER)) fail("Run `npm run service install` first.");
  // Through WMI, it starts outside this terminal's process tree, so closing the terminal doesn't stop it.
  const created = powershell(
    `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${COMMAND.replaceAll("'", "''")}' }).ReturnValue`,
  );
  if (created.trim() !== "0") fail(`Windows didn't start it (WMI answered ${created.trim() || "nothing"}).`);
  console.log(`Starting. It builds first if \`main\` changed, which takes a few minutes. Log: ${LOG}`);

  for (let tries = 0; tries < 600; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (await listening()) return console.log(`FinTerminal is running at ${URL}.`);
    if (tries % 5 === 4 && serving().length === 0) {
      const lines = existsSync(LOG) ? readFileSync(LOG, "utf8").trimEnd().split("\n").slice(-15).join("\n") : "";
      fail(`It stopped before it was ready. The end of ${LOG}:\n${lines}`);
    }
  }
  fail(`It isn't answering after 20 minutes. See ${LOG}.`);
}

function stop() {
  const pids = serving();
  for (const pid of pids) spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
  console.log(pids.length > 0 ? "Stopped FinTerminal." : "FinTerminal isn't running.");
}

async function restart() {
  stop();
  await start();
}

/** What Windows runs, with no window: update the copy, install and build if needed, then serve until stopped. */
function serve() {
  const log = openSync(LOG, "w");
  const say = (line) => writeSync(log, `[${new Date().toLocaleString()}] ${line}\n`);
  const step = (file, args, options) => {
    say(`${file} ${args.join(" ")}`);
    run(file, args, { cwd: APP, stdio: ["ignore", log, log], ...options });
  };
  // Installing and building need the network (the build fetches the font), which may not be up yet right after sign-in.
  const online = (file, args, options) => {
    for (let tries = 1; ; tries++) {
      try {
        return step(file, args, options);
      } catch (error) {
        if (tries === 5) throw error;
        say(`${error.message}. Trying again in a minute.`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000);
      }
    }
  };
  try {
    try {
      step("git", ["checkout", "--force", "--detach", "main"]);
    } catch (error) {
      say(`${error.message}. Serving what's there.`);
    }
    const latest = join(APP, "scripts", "service.mjs");
    if (existsSync(latest)) copyFileSync(latest, LAUNCHER);

    const checkout = dirname(read("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]));
    if (existsSync(join(checkout, ".env.local"))) process.loadEnvFile(join(checkout, ".env.local"));
    // It's for trying out failures in development, not for the terminal you use.
    delete process.env.FAIL_SOURCES;

    const installed = join(APP, "node_modules", ".install-hash");
    const deps = createHash("sha256")
      .update(readFileSync(join(APP, "package.json")))
      .update(readFileSync(join(APP, "package-lock.json")))
      .digest("hex");
    if (stamp(installed) !== deps) {
      // npm is a .cmd shim on Windows, which Node only runs through a shell.
      online("npm", ["ci", "--no-audit", "--no-fund"], { shell: true });
      writeFileSync(installed, deps);
    }

    const built = join(APP, ".next", "BUILT_FROM");
    const commit = read("git", ["rev-parse", "HEAD"]);
    if (stamp(built) !== commit) {
      online(process.execPath, [NEXT, "build"]);
      writeFileSync(built, commit);
    }

    say(`Serving ${commit.slice(0, 7)} at ${URL}.`);
    step(process.execPath, [NEXT, "start", "--hostname", "127.0.0.1", "--port", String(PORT)]);
  } catch (error) {
    say(error.message);
    process.exit(1);
  }
}

/**
 * Windows gives a packaged app, such as the Claude desktop app, and whatever it runs, a private copy of AppData and
 * the registry. Written from there, the sign-in entry and the copy of the repo would exist only for that app.
 */
function refuseIfRedirected() {
  const probe = `finterminal-probe-${process.pid}`;
  writeFileSync(join(process.env.LOCALAPPDATA, probe), "");
  const packages = join(process.env.LOCALAPPDATA, "Packages");
  const redirected = existsSync(packages) && readdirSync(packages).some((name) => existsSync(join(packages, name, "LocalCache", "Local", probe)));
  rmSync(join(process.env.LOCALAPPDATA, probe));
  if (redirected) fail("Run this in your own terminal, such as PowerShell: from inside an app like Claude's, Windows keeps the changes private to that app.");
}

function run(file, args, options = {}) {
  const result = spawnSync(file, args, { encoding: "utf8", windowsHide: true, ...options });
  if (result.status !== 0) {
    const detail = result.stderr?.trim() || `exit ${result.status ?? result.error?.message}`;
    throw new Error(`${file} ${args[0]} failed: ${detail}`);
  }
}

function read(file, args) {
  return spawnSync(file, args, { cwd: APP, encoding: "utf8", windowsHide: true }).stdout.trim();
}

function stamp(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

/** The ids of the node processes serving it. */
function serving() {
  // conhost passes node the path without its quotes.
  const script = `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*${LAUNCHER.replaceAll("'", "''")}*serve' } | ForEach-Object ProcessId`;
  return powershell(script).split(/\s+/).filter(Boolean).map(Number);
}

function powershell(script) {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    encoding: "utf8",
    windowsHide: true,
  });
  return result.stdout ?? "";
}

/** Whether something accepts connections on the port. */
function listening() {
  return new Promise((resolve) => {
    const socket = connect(PORT, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
