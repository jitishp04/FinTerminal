// Makes the README's demo video in two steps:
// 1. Builds FinTerminal and serves it from a data folder of its own, holding a watchlist of public symbols, a made-up
//    portfolio and the sample brief, so no one's positions can reach a clip. It shoots clips of each feature in headless Chrome, keeping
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
/** The demo's portfolio, made up. */
const PORTFOLIO = {
  base: "USD",
  holdings: [
    { symbol: "SPY", shares: 18, cost: 610, target: 0.3 },
    { symbol: "MSFT", shares: 14, cost: 395, target: 0.15 },
    { symbol: "KO", shares: 70, cost: 66, target: 0.15 },
    { symbol: "MCD", shares: 18, cost: 288, target: 0.12 },
    { symbol: "JPM", shares: 12, cost: 236, target: 0.1 },
    { symbol: "WMT", shares: 30, cost: 92, target: 0.08 },
    { symbol: "VOLV-B.ST", shares: 90, cost: 268, target: 0.08 },
  ],
  cash: [{ currency: "USD", amount: 1500 }],
  rules: { margin: 0.02, sectors: { Technology: 0.25 }, currencies: {} },
};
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

/** The clips, each a shot of the app once it has loaded. */
async function shots(d) {
  // Each feature is its own page, opened at its address.
  await d.open("/home");
  await d.shot("search", async () => {
    await d.hold(400);
    await d.search("coca-cola buy zone");
    await d.hold(2500);
  });
  await d.open("/home");
  await d.shot("home", () => d.sweep([0.3, 0.3], [0.5, 0.62], 4500));
  await d.open("/portfolio");
  await d.shot("port", () => d.sweep([0.25, 0.4], [0.7, 0.62], 4500));
  await d.open("/portfolio/risk");
  await d.shot("risk", () => d.sweep([0.3, 0.3], [0.6, 0.6], 4500));
  await d.open("/portfolio/new-money");
  await d.shot("money", async () => {
    await d.hold(300);
    await d.type("Amount to put in", "2000");
    await d.hold(3200);
  });
  await d.open("/stock/NVDA");
  await d.shot("stock", () => d.hoverChart(4500));
  await d.open("/stock/NVDA/trend");
  await d.shot("ths", () => d.hoverChart(4500));
  await d.open("/stock/NVDA/buy-zone");
  await d.shot("dca", () => d.hoverChart(4500));
  await d.open("/stock/AAPL/valuation");
  await d.shot("dcf", () => d.sweep([0.3, 0.55], [0.7, 0.55], 4500));
  await d.open("/stock/AAPL/financials");
  await d.shot("fa", () => d.sweep([0.25, 0.45], [0.7, 0.45], 4500));
  await d.open("/markets");
  await d.shot("markets", () => d.sweep([0.3, 0.3], [0.6, 0.6], 4500));
  await d.open("/markets/rotation");
  await d.shot("rot", () => d.sweep([0.3, 0.3], [0.6, 0.6], 4500));
  await d.open("/markets/valuation");
  await d.shot("val", () => d.sweep([0.2, 0.25], [0.55, 0.3], 4500));
  await d.open("/economy/yield-curve");
  await d.shot("curv", () => d.hoverChart(4500));
  await d.open("/markets/crypto");
  await d.shot("crypto", () => d.sweep([0.95, 0.9], [0.9, 0.95], 4500));
  await d.open("/news/brief");
  await d.shot("brief", async () => {
    await d.hold(800);
    await d.scroll(700, 3700);
  });

  // Shorter clips of the rest, for a wall of tiles, with the pointer out of the way.
  for (const [name, path] of [
    ["ins", "/stock/NVDA/insiders"],
    ["omon", "/stock/AAPL/options"],
    ["cf", "/stock/AAPL/filings"],
    ["eqs", "/find-stocks"],
    ["most", "/markets/movers"],
    ["news", "/news"],
    ["eco", "/economy"],
    ["sect", "/markets/sectors"],
    ["w", "/watchlist"],
  ]) {
    await d.open(path);
    // As long as the wall is on screen, so no tile runs out.
    await d.shot(name, () => d.hold(5200));
  }

  // The Desk layout: a holding clicked in one tile changes the chart in another.
  await d.setting("finterminal.frame.v1", "desk");
  await d.open("/");
  await d.shot("desk", async () => {
    await d.hold(1200);
    await d.clickText("Portfolio", "The Coca-Cola Company");
    await d.hold(1200);
    await d.clickText("Portfolio", "McDonald's Corporation");
    await d.hold(2000);
  });
  await d.setting("finterminal.frame.v1", "pages");

  // One page in each look.
  for (const look of ["light", "blue", "orange", "dark"]) {
    await d.setting("finterminal.look.v1", look);
    await d.open("/home");
    await d.shot(`look-${look}`, () => d.hold(4800));
  }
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

  /** Waits until the page has nothing left loading, and notes any error on it. */
  async function settle() {
    await page.waitForTimeout(300);
    await page.waitForFunction(
      () => {
        const main = document.querySelector("main");
        return main?.innerText.trim() && ![...main.querySelectorAll("p, span, div, [role=status]")].some((el) => /^(Loading|Checking)\b[^.]*…$/.test(el.textContent.trim()));
      },
      undefined,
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
    /** Opens the page at `path`. */
    async open(path) {
      await page.goto(APP + path);
      await settle();
      await pause(700);
    },
    /** Sets one of the app's settings, for the pages opened after. */
    setting: (key, value) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, value]),
    /** Types `text` in the search and opens its first result. */
    async search(text) {
      await page.keyboard.press("Control+k");
      await page.locator("[data-search-input]").pressSequentially(text, { delay: fast ? 0 : 70 });
      await pause(700);
      await page.keyboard.press("Enter");
      await settle();
    },
    /** Types `text` in the field labelled `field`. */
    async type(field, text) {
      const input = page.getByLabel(field);
      await click(input);
      await input.pressSequentially(text, { delay: fast ? 0 : 110 });
      await settle();
    },
    /** Clicks the first thing reading `text` in the tile called `tile`, and waits for what it changes. */
    async clickText(tile, text) {
      await click(page.locator(`main section[aria-label="${tile}"]`).getByText(text, { exact: true }).first());
      await settle();
    },
    /** Sweeps the pointer across the page's chart, so its crosshair and readouts show. */
    async hoverChart(ms) {
      const box = await page.locator("main [role=figure]").first().boundingBox();
      if (!box) return;
      await glide(box.x + box.width * 0.15, box.y + box.height * 0.45, 500);
      await glide(box.x + box.width * 0.8, box.y + box.height * 0.35, ms - 500);
    },
    /** Scrolls the page down by `dy` pixels over `ms`, with the pointer over it. */
    async scroll(dy, ms) {
      const box = await page.locator("main").boundingBox();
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
  const page = await context.newPage();
  await page.goto(APP);
  await page.locator("[data-search]").waitFor();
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
 * Builds FinTerminal and serves it from a temporary data folder holding the demo's watchlist, its made-up portfolio and
 * the sample brief, so the shots never read the data folder of the FinTerminal you use. `stop` stops it and deletes the folder.
 */
async function serve() {
  for (const port of [3000, 3001]) {
    if (await answers(`http://localhost:${port}`)) {
      throw new Error(`FinTerminal is running at port ${port}. Its Finnhub stream and the demo's would share one key, and one would drop. Stop it first: npm run service stop, or stop npm run dev.`);
    }
  }
  const data = mkdtempSync(join(tmpdir(), "finterminal-demo-data-"));
  writeFileSync(join(data, "watchlist.json"), JSON.stringify(WATCHLIST));
  // Saved 15 weeks ago, so its return has something to draw.
  mkdirSync(join(data, "portfolio"));
  writeFileSync(join(data, "portfolio", `${new Date(Date.now() - 105 * 86_400_000).toISOString().slice(0, 10)}.json`), JSON.stringify(PORTFOLIO));
  // The brief's page shows the sample brief, without the note above it.
  const sample = readFileSync("docs/sample-brief.md", "utf8");
  const brief = sample.slice(sample.indexOf("# Brief for"));
  const date = brief.match(/^# Brief for (\d{4}-\d{2}-\d{2})/)[1];
  mkdirSync(join(data, "briefs"));
  writeFileSync(join(data, "briefs", `${date}.md`), brief);
  // That day's table, whose symbols the page makes into links. Its halves read as failed, so the report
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
    if (d.problems.size > 0) throw new Error(`A page showed an error while shooting, so shoot again:\n${[...d.problems].join("\n")}`);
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
    // The wall draws nine clips at once: on a busy PC a frame can take longer than Remotion's 30 seconds.
    run(process.execPath, ["node_modules/@remotion/cli/remotion-cli.js", "render", "demo/index.ts", "Demo", master, "--public-dir=demo/public", `--browser-executable=${CHROME}`, "--crf=16", "--log=warn", "--timeout=120000"]);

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
