// Makes the README's demo video in two steps:
// 1. Builds FinTerminal and serves it from a data folder of its own, holding a watchlist of public symbols and the
//    sample brief, so no one's positions can reach a clip. It shoots clips of each feature in headless Chrome, keeping
//    every frame Chrome paints, then records what the Claude scenes show: an answer Claude Code gives through the MCP
//    tools, and a filing search. The shots run once quickly first, to fill the server's caches.
// 2. Renders the demo (demo/Demo.tsx) with Remotion to docs/demo.mp4.
// `npm run demo -- --render-only` skips step 1 and renders with the clips already in demo/public/clips.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { askClaude, claudeFolder } from "../evals/claude.mjs";

const PORT = 3003;
const APP = `http://localhost:${PORT}`;
const NEXT = "node_modules/next/dist/bin/next";
/** The demo's watchlist: the sample brief's symbols, all public. */
const WATCHLIST = ["KO", "JPM", "WMT", "MSFT", "MCD", "ORCL", "SPY", "VOLV-B.ST"];
/** What the MCP scene asks Claude, and what the search scene looks for. */
const QUESTION = "Is NVDA above its 40-week line, and what's its DCA zone this month?";
const SEARCH = { query: "water scarcity", symbols: ["KO"] };
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const CLIPS = "demo/public/clips";
const OUT = "docs";
// The page is laid out at 1440×810 and drawn at 4/3 scale: 1080p clips, with text big enough to read once scaled down.
const VIEWPORT = { width: 1440, height: 810 };
const SCALE = 4 / 3;
const FPS = 30;
const FFPROBE = process.env.FFPROBE ?? "ffprobe";
// GitHub takes videos of up to 10 MB from a free account.
const MP4_BYTES = 9.5e6;

/** The clips, each a shot of the app once it has loaded. The app opens with HELP, AAPL GP, WEI and W in panels 1 to 4. */
async function shots(d) {
  // Each feature fills the screen: panel 1, maximized, shows them in turn.
  await d.run("NVDA GP");
  await d.maximize();
  await d.shot("gp", () => d.hoverChart(4500));
  await d.run("THS");
  await d.shot("ths", () => d.hoverChart(4500));
  await d.run("DCA");
  await d.shot("dca", () => d.hoverChart(4500));
  await d.run("AAPL DCF");
  await d.shot("dcf", () => d.sweep([0.2, 0.55], [0.7, 0.55], 4500));
  await d.run("AAPL FA");
  await d.shot("fa", () => d.sweep([0.15, 0.45], [0.6, 0.45], 4500));
  await d.run("NVDA INS");
  await d.shot("ins", () => d.sweep([0.3, 0.3], [0.3, 0.7], 4500));
  await d.run("VAL");
  await d.shot("val", () => d.sweep([0.08, 0.2], [0.45, 0.2], 4500));
  await d.run("SECT");
  await d.shot("sect", () => d.sweep([0.15, 0.35], [0.8, 0.6], 4500));
  await d.run("ROT");
  await d.shot("rot", () => d.sweep([0.25, 0.3], [0.6, 0.6], 4500));
  // The dashboard, then a row clicked open into its chart.
  await d.run("ECO");
  await d.shot("eco", async () => {
    await d.hold(400);
    await d.clickText("CPI, year on year");
    await d.hoverChart(3000);
  });
  await d.run("CURV");
  await d.shot("curv", () => d.hoverChart(4500));
  await d.run("CRYPTO");
  await d.shot("crypto", () => d.sweep([0.95, 0.9], [0.9, 0.95], 4500));
  await d.run("BRIEF");
  await d.shot("brief", async () => {
    await d.hold(800);
    await d.scroll(700, 3700);
  });

  // Shorter clips of the rest, for a wall of tiles, with the pointer out of the way.
  await d.sweep([0.99, 0.97], [0.995, 0.99], 600);
  for (const [name, command] of [
    ["omon", "AAPL OMON"],
    ["eqs", "EQS"],
    ["most", "MOST"],
    ["news", "N"],
    ["wei", "WEI"],
    ["fx", "FX"],
    ["cmdty", "CMDTY"],
    ["cf", "AAPL CF"],
    ["w", "W"],
  ]) {
    await d.run(command);
    // As long as the wall is on screen, so no tile runs out.
    await d.shot(name, () => d.hold(5200));
  }
  await d.restore();

  // Then all four panels, with one opened from the command bar.
  await d.focus(2);
  await d.run("VAL");
  await d.focus(3);
  await d.run("AAPL FA");
  await d.focus(4);
  await d.run("CRYPTO");
  await d.focus(1);
  await d.run("NVDA GP");
  await d.shot("command", async () => {
    await d.hold(600);
    await d.run("NVDA THS");
    await d.hold(1500);
  });
  await d.shot("grid", () => d.hoverChart(5000));
}

/** A pointer drawn in the page, since headless Chrome has none. */
function overlay() {
  addEventListener("DOMContentLoaded", () => {
    const pointer = document.createElement("div");
    pointer.style.cssText = "position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; opacity: 0; transition: opacity .3s";
    pointer.innerHTML = `<svg width="22" height="22" viewBox="0 0 22 22"><path d="M2 2 L2 18 L6.5 13.5 L9.5 20 L12.5 18.7 L9.6 12.3 L16 12.3 Z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
    document.body.append(pointer);
    addEventListener("mousemove", (e) => {
      pointer.style.transform = `translate(${e.clientX - 2}px, ${e.clientY - 2}px)`;
      pointer.style.opacity = "1";
    }, true);
  });
}

/** The actions the shots are written in. Fast mode shortens every pause, to warm the caches. */
function director(page, fast) {
  const problems = new Set();
  const marks = [];
  const focused = 'section[aria-current="true"]';
  const pause = (ms) => page.waitForTimeout(fast ? Math.min(ms, 150) : ms);
  let pointer = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };

  /** Moves the pointer to (x, y) over `ms`, easing in and out, so the move can be followed. */
  async function glide(x, y, ms) {
    const from = pointer;
    const steps = fast ? 1 : Math.max(1, Math.round(ms / 16));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      await page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
      if (!fast) await page.waitForTimeout(16);
    }
    pointer = { x, y };
  }

  async function click(locator) {
    const box = await locator.boundingBox();
    if (!box) throw new Error(`Nothing to click: ${locator}`);
    await glide(box.x + box.width / 2, box.y + box.height / 2, 700);
    await pause(150);
    await page.mouse.down();
    await page.mouse.up();
  }

  /** Waits until the focused panel has nothing left loading, and notes any panel showing an error. */
  async function settle() {
    await page.waitForTimeout(300);
    await page.waitForFunction(
      (selector) => {
        const panel = document.querySelector(selector);
        return panel && ![...panel.querySelectorAll("p, span, [role=status]")].some((el) => /^Loading\b/.test(el.textContent.trim()));
      },
      focused,
      { timeout: 60_000 },
    );
    for (const text of await page.locator("main [role=alert]").allTextContents()) problems.add(text);
  }

  return {
    problems,
    marks,
    hold: pause,
    /** Runs `act` and notes when it started and ended, as a clip named `name`. */
    async shot(name, act) {
      const from = Date.now() / 1000;
      await act();
      marks.push({ name, from, to: Date.now() / 1000 });
    },
    async run(command) {
      const bar = page.locator("[data-command-bar]");
      await bar.focus();
      await bar.pressSequentially(command, { delay: fast ? 0 : 110 });
      await pause(600);
      await page.keyboard.press("Enter");
      await settle();
      await pause(400);
    },
    /** Clicks the first thing in the focused panel reading `text`, and waits for what it opens. */
    async clickText(text) {
      await click(page.locator(focused).getByText(text, { exact: true }).first());
      await settle();
    },
    async focus(panel) {
      await click(page.locator(`section[aria-label^="Panel ${panel}:"] header h2`));
      await pause(400);
    },
    async maximize() {
      await click(page.locator(focused).getByRole("button", { name: "Maximize panel" }));
      await settle();
      await pause(600);
    },
    async restore() {
      await page.keyboard.press("Escape");
      await pause(800);
    },
    /** Sweeps the pointer across the focused panel's chart, so its crosshair and readouts show. */
    async hoverChart(ms) {
      const box = await page.locator(`${focused} [role=figure]`).first().boundingBox();
      if (!box) return;
      await glide(box.x + box.width * 0.15, box.y + box.height * 0.45, 500);
      await glide(box.x + box.width * 0.8, box.y + box.height * 0.35, ms - 500);
    },
    /** Scrolls the focused panel down by `dy` pixels over `ms`, with the pointer over it. */
    async scroll(dy, ms) {
      const box = await page.locator(focused).boundingBox();
      if (!box) return;
      await glide(box.x + box.width * 0.6, box.y + box.height * 0.6, 500);
      const steps = fast ? 1 : Math.max(1, Math.round((ms - 500) / 16));
      for (let i = 0; i < steps; i++) {
        await page.mouse.wheel(0, dy / steps);
        if (!fast) await page.waitForTimeout(16);
      }
    },
    /** Moves the pointer between two points given as fractions of the page, over `ms`. */
    async sweep([x1, y1], [x2, y2], ms) {
      await glide(VIEWPORT.width * x1, VIEWPORT.height * y1, 500);
      await glide(VIEWPORT.width * x2, VIEWPORT.height * y2, ms - 500);
    },
  };
}

async function newPage(browser) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE, colorScheme: "dark" });
  await context.addInitScript(overlay);
  // The four panels: the Desk layout in Settings.
  await context.addInitScript(() => localStorage.setItem("finterminal.frame.v1", "desk"));
  const page = await context.newPage();
  await page.goto(APP);
  await page.locator("[data-command-bar]").waitFor();
  return page;
}

/** Runs `act` while keeping every frame Chrome paints, with the time it was painted. */
async function film(page, act) {
  const dir = mkdtempSync(join(tmpdir(), "finterminal-demo-"));
  const frames = [];
  let rolling = true;
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    // A frame can still arrive after the screencast is stopped.
    if (!rolling) return;
    const file = `${String(frames.length).padStart(6, "0")}.jpg`;
    frames.push({ file, at: metadata.timestamp ?? Date.now() / 1000 });
    writeFileSync(join(dir, file), Buffer.from(data, "base64"));
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920, maxHeight: 1080 });
  await act();
  const end = Date.now() / 1000;
  rolling = false;
  await cdp.send("Page.stopScreencast");
  await cdp.detach();
  return { dir, frames, end };
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? `exit ${result.status}`}`);
}

const ffmpeg = (args) => run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args]);

/** The take as one video, each frame shown until the next was painted (Chrome only paints when something changes), cut into clips. */
function cut({ dir, frames, end }, marks) {
  // Full paths with forward slashes: some Windows builds of ffmpeg don't find names relative to the list.
  const path = (frame) => `file '${join(dir, frame.file).replaceAll("\\", "/")}'`;
  const list = ["ffconcat version 1.0"];
  frames.forEach((frame, i) => {
    const until = i + 1 < frames.length ? frames[i + 1].at : end;
    list.push(path(frame), `duration ${Math.max(until - frame.at, 0.001).toFixed(4)}`);
  });
  // The concat format needs the last file twice for its duration to count.
  list.push(path(frames.at(-1)));
  writeFileSync(join(dir, "frames.txt"), list.join("\n"));
  const take = join(dir, "take.mp4");
  ffmpeg(["-f", "concat", "-safe", "0", "-i", join(dir, "frames.txt"), "-vf", `fps=${FPS},scale=1920:-2,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "14", take]);

  rmSync(CLIPS, { recursive: true, force: true });
  mkdirSync(CLIPS, { recursive: true });
  const start = frames[0].at;
  for (const { name, from, to } of marks) {
    ffmpeg(["-ss", (from - start).toFixed(3), "-t", (to - from).toFixed(3), "-i", take, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", join(CLIPS, `${name}.mp4`)]);
  }
}

/** Whether anything answers at `url`. */
const answers = (url) => fetch(url).then(
  () => true,
  () => false,
);

/**
 * Builds FinTerminal and serves it from a temporary data folder holding the demo's watchlist and the sample brief, so
 * the shots never read the data folder of the FinTerminal you use. `stop` stops it and deletes the folder.
 */
async function serve() {
  for (const port of [3000, 3001]) {
    if (await answers(`http://localhost:${port}`)) {
      throw new Error(`FinTerminal is running at port ${port}. Its Finnhub stream and the demo's would share one key, and one would drop. Stop it first: npm run service stop, or stop npm run dev.`);
    }
  }
  const data = mkdtempSync(join(tmpdir(), "finterminal-demo-data-"));
  writeFileSync(join(data, "watchlist.json"), JSON.stringify(WATCHLIST));
  // BRIEF shows the sample brief, without the note above it.
  const sample = readFileSync("docs/sample-brief.md", "utf8");
  const brief = sample.slice(sample.indexOf("# Brief for"));
  const date = brief.match(/^# Brief for (\d{4}-\d{2}-\d{2})/)[1];
  mkdirSync(join(data, "briefs"));
  writeFileSync(join(data, "briefs", `${date}.md`), brief);
  // That day's table, for BRIEF's THS and DCA buttons beside each symbol. Its halves read as failed, so the report
  // compares nothing with them.
  const missing = { error: "Not kept for the demo." };
  writeFileSync(join(data, "briefs", `${date}.json`), JSON.stringify({ date, rows: WATCHLIST.map((symbol) => ({ symbol, thesis: missing, dca: missing })) }));

  console.log("Building FinTerminal…");
  run(process.execPath, [NEXT, "build"]);
  const server = spawn(process.execPath, [NEXT, "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    env: { ...process.env, FINTERMINAL_DATA: data },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const stop = () => {
    server.kill();
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  for (let waited = 0; !(await answers(APP)); waited++) {
    if (waited === 60) {
      stop();
      throw new Error("FinTerminal didn't start within a minute.");
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { stop };
}

/** Calls one of FinTerminal's MCP tools, as Claude would, and returns its answer. */
async function tool(name, args) {
  const response = await fetch(`${APP}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result } = await response.json();
  if (!result || result.isError) throw new Error(`${name} failed: ${result?.content[0].text ?? response.status}`);
  return JSON.parse(result.content[0].text);
}

/** Records what the Claude scenes show, as JSON beside the clips: a filing search, and an answer through the MCP tools. */
async function record() {
  console.log("Recording a filing search and an answer from Claude…");
  // The report starts indexing the watchlist's filings, and a search waits for that.
  await tool("watchlist_report", {});
  const { passages } = await tool("search_filings", SEARCH);
  const found = passages.slice(0, 3).map(({ symbol, form, filed, section, text }) => ({ symbol, form, filed, section, text }));
  writeFileSync(join(CLIPS, "search.json"), JSON.stringify({ ...SEARCH, passages: found }, null, 1));

  const place = await claudeFolder(`${APP}/api/mcp`, "finterminal-demo-");
  try {
    const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const prompt = JSON.parse(readFileSync("evals/agent-prompt.json", "utf8")).join("\n").replace("{today}", today);
    const answer = await askClaude(QUESTION, place, { prompt, model: "haiku" });
    if (answer.failed || !answer.answer) throw new Error(`Claude Code didn't answer: ${answer.failed ?? "an empty answer"}`);
    const calls = answer.calls.map(({ name, input }) => ({ name, input }));
    writeFileSync(join(CLIPS, "mcp.json"), JSON.stringify({ question: QUESTION, model: answer.model, calls, answer: answer.answer.trim() }, null, 1));
  } finally {
    await place.remove();
  }
}

async function shoot() {
  // The screencast keeps the page's scale only when Chrome itself draws at that scale, not just the page.
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: [`--force-device-scale-factor=${SCALE}`] });
  try {
    console.log("Warming the server's caches…");
    await shots(director(await newPage(browser), true));

    console.log("Shooting the clips…");
    const page = await newPage(browser);
    await page.waitForTimeout(1500);
    const d = director(page, false);
    const take = await film(page, () => shots(d));
    console.log(`Cutting ${d.marks.length} clips from ${take.frames.length} frames…`);
    cut(take, d.marks);
    rmSync(take.dir, { recursive: true, force: true });
    if (d.problems.size > 0) throw new Error(`A panel showed an error while shooting, so shoot again:\n${[...d.problems].join("\n")}`);
  } finally {
    await browser.close();
  }
  await record();
}

function render() {
  console.log("Rendering the demo…");
  const dir = mkdtempSync(join(tmpdir(), "finterminal-demo-"));
  const master = join(dir, "demo.mp4");
  try {
    // Remotion would download its own Chrome; the installed one renders the same composition.
    run(process.execPath, ["node_modules/@remotion/cli/remotion-cli.js", "render", "demo/index.ts", "Demo", master, "--public-dir=demo/public", `--browser-executable=${CHROME}`, "--crf=16", "--log=warn"]);

    mkdirSync(OUT, { recursive: true });
    const mp4 = join(OUT, "demo.mp4");
    // Two passes at the bitrate that fills MP4_BYTES: the sharpest text that still fits.
    const seconds = Number(spawnSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", master], { encoding: "utf8" }).stdout);
    if (!(seconds > 0)) throw new Error(`ffprobe couldn't read the render's length. Set FFPROBE to its path.`);
    const encode = ["-i", master, "-c:v", "libx264", "-preset", "slow", "-b:v", String(Math.floor((MP4_BYTES * 8) / seconds)), "-pix_fmt", "yuv420p", "-passlogfile", join(dir, "pass")];
    ffmpeg([...encode, "-pass", "1", "-an", "-f", "null", "-"]);
    ffmpeg([...encode, "-pass", "2", "-movflags", "+faststart", mp4]);
    console.log(`Wrote ${mp4}.`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  if (spawnSync(FFMPEG, ["-version"]).error) throw new Error(`ffmpeg isn't on PATH. Install it (winget install Gyan.FFmpeg) or set FFMPEG to its path.`);
  if (!process.argv.includes("--render-only")) {
    const server = await serve();
    try {
      await shoot();
    } finally {
      server.stop();
    }
  }
  render();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
