// Records the README's demo: drives the running app in headless Chrome, keeps every frame Chrome paints,
// and encodes docs/demo.mp4 and docs/demo.gif with ffmpeg. Start the app first: `npm run build`, then `npm start`.
// It runs the storyboard twice: once quickly to fill the server's caches, then once for the camera.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const APP = process.env.DEMO_URL ?? "http://localhost:3000";
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const OUT = "docs";
// The page is laid out at 1440×810 and drawn at 4/3 scale: 1080p frames, with text big enough to read in a small player.
const VIEWPORT = { width: 1440, height: 810 };
const SCALE = 4 / 3;
const FPS = 30;

/** What the video shows, beat by beat. The app opens with HELP, AAPL GP, WEI and W in panels 1 to 4. */
async function storyboard(d) {
  // The first frame is the poster a player shows before it plays, so it opens on the terminal, not a title card.
  await d.caption("FinTerminal: a Bloomberg-style market terminal that runs on your own PC, on free data only.");
  await d.hold(4000);

  await d.caption("Type a ticker and a function code. It opens in the highlighted panel.");
  await d.run("NVDA GP");
  await d.hoverChart(2500);

  d.mark("gif");
  await d.caption("THS, the thesis check: weekly trend, Bollinger Bands, relative strength and RSI, with buy signals.");
  await d.run("THS");
  await d.maximize();
  await d.hoverChart(3500);
  await d.scrollPanel(2500);
  await d.restore();

  await d.caption("DCA: this month's buy zone, 1X to 4X, backtested against plain monthly DCA with the same money.");
  await d.run("DCA");
  await d.maximize();
  await d.hoverChart(3000);
  await d.scrollPanel(3000);
  await d.restore();
  d.mark("gif");

  await d.focus(2);
  await d.caption("VAL: trailing and forward P/E for the S&P 500 and Nasdaq-100, built up from every member.");
  await d.run("VAL");
  await d.hold(5000);

  await d.focus(3);
  await d.caption("FA: income statement, balance sheet and cash flow, straight from SEC EDGAR filings.");
  await d.run("AAPL FA");
  await d.hold(4000);

  await d.focus(4);
  await d.caption("Prices stream in live: Coinbase for crypto, Finnhub for US stocks.");
  await d.run("CRYPTO");
  await d.hold(5000);

  await d.focus(1);
  await d.caption("Backspace steps back through each panel's history.");
  await d.back();
  await d.hold(3500);
  await d.caption();
  await d.hold(1500);

  await d.card(
    ["FINTERMINAL", "Free data from Yahoo Finance, SEC EDGAR, FRED, Finnhub, Coinbase and Cboe", "github.com/jitishp04/FinTerminal"],
    4500,
  );
}

/** The pointer, captions and title cards, drawn in the page so they're in every frame. */
function overlay() {
  addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = `
      .demo-pointer { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; opacity: 0; transition: opacity .3s; }
      .demo-pointer svg { transition: transform .1s; }
      .demo-pointer.down svg { transform: scale(.85); }
      .demo-caption { position: fixed; left: 50%; bottom: 40px; z-index: 2147483646; max-width: 70%; transform: translateX(-50%);
        padding: 10px 18px; border: 1px solid var(--amber); border-radius: 4px; background: rgb(10 10 10 / .92);
        color: var(--foreground); font-size: 17px; line-height: 1.4; text-align: center; pointer-events: none;
        opacity: 0; transition: opacity .25s; }
      .demo-card { position: fixed; inset: 0; z-index: 2147483646; display: flex; flex-direction: column; align-items: center;
        justify-content: center; gap: 18px; background: var(--background); pointer-events: none; opacity: 0; transition: opacity .6s; }
      .demo-card h1 { color: var(--amber); font-size: 64px; font-weight: 600; letter-spacing: .1em; }
      .demo-card p { color: var(--foreground); font-size: 22px; }
      .demo-card p + p { color: var(--muted); font-size: 17px; }
      .on { opacity: 1; }
    `;
    document.head.append(style);

    const pointer = document.createElement("div");
    pointer.className = "demo-pointer";
    pointer.innerHTML = `<svg width="22" height="22" viewBox="0 0 22 22"><path d="M2 2 L2 18 L6.5 13.5 L9.5 20 L12.5 18.7 L9.6 12.3 L16 12.3 Z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
    const caption = document.createElement("div");
    caption.className = "demo-caption";
    const card = document.createElement("div");
    card.className = "demo-card";
    document.body.append(pointer, caption, card);

    addEventListener("mousemove", (e) => {
      pointer.style.transform = `translate(${e.clientX - 2}px, ${e.clientY - 2}px)`;
      pointer.classList.add("on");
    }, true);
    addEventListener("mousedown", () => pointer.classList.add("down"), true);
    addEventListener("mouseup", () => pointer.classList.remove("down"), true);

    let pending;
    window.demo = {
      caption(text) {
        caption.classList.remove("on");
        clearTimeout(pending);
        if (text) pending = setTimeout(() => {
          caption.textContent = text;
          caption.classList.add("on");
        }, 250);
      },
      card(lines) {
        const [heading, ...rest] = lines;
        const h1 = document.createElement("h1");
        h1.textContent = heading;
        card.replaceChildren(h1, ...rest.map((line) => Object.assign(document.createElement("p"), { textContent: line })));
        card.classList.add("on");
        pointer.classList.remove("on");
      },
    };
  });
}

/** The actions a storyboard is written in. Fast mode skips the cards and shortens every pause, to warm the caches. */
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
    mark: () => marks.push(Date.now() / 1000),
    /** Fades to a card of `lines`, the first one a heading, and holds it. The video ends on it. */
    async card(lines, ms) {
      if (fast) return;
      await page.evaluate((l) => window.demo.card(l), lines);
      await page.waitForTimeout(ms);
    },
    caption: (text) => page.evaluate((t) => window.demo.caption(t), text),
    async run(command) {
      const bar = page.locator("[data-command-bar]");
      await bar.focus();
      await bar.pressSequentially(command, { delay: fast ? 0 : 110 });
      await pause(600);
      await page.keyboard.press("Enter");
      await settle();
      await pause(400);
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
    async back() {
      await page.keyboard.press("Backspace");
      await settle();
    },
    /** Sweeps the pointer across the focused panel's chart, so its crosshair and readouts show. */
    async hoverChart(ms) {
      const box = await page.locator(`${focused} [role=figure]`).first().boundingBox();
      if (!box) return;
      await glide(box.x + box.width * 0.15, box.y + box.height * 0.45, 600);
      await glide(box.x + box.width * 0.8, box.y + box.height * 0.35, ms);
      await pause(500);
    },
    /** Scrolls the focused panel to its end and back over `ms`. */
    async scrollPanel(ms) {
      const scroll = (top) => page.locator(`${focused} > div`).last().evaluate((el, t) => el.scrollTo({ top: t === "end" ? el.scrollHeight : 0, behavior: "smooth" }), top);
      await scroll("end");
      await pause(ms);
      await scroll(0);
      await pause(800);
    },
  };
}

async function newPage(browser) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE, colorScheme: "dark" });
  await context.addInitScript(overlay);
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
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080 });
  await act();
  const end = Date.now() / 1000;
  rolling = false;
  await cdp.send("Page.stopScreencast");
  await cdp.detach();
  return { dir, frames, end };
}

function ffmpeg(args) {
  const result = spawnSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
  if (result.error || result.status !== 0) throw new Error(`ffmpeg failed: ${result.error?.message ?? `exit ${result.status}`}`);
}

/** Each frame shown until the next was painted: Chrome only paints when something changes. */
function encode({ dir, frames, end }, [gifFrom, gifTo]) {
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

  mkdirSync(OUT, { recursive: true });
  const mp4 = join(OUT, "demo.mp4");
  ffmpeg(["-f", "concat", "-safe", "0", "-i", join(dir, "frames.txt"), "-vf", `fps=${FPS},scale=1920:-2,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-movflags", "+faststart", mp4]);

  const start = frames[0].at;
  const palette = "split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle";
  ffmpeg(["-ss", (gifFrom - start).toFixed(2), "-t", (gifTo - gifFrom).toFixed(2), "-i", mp4, "-vf", `fps=10,scale=960:-1:flags=lanczos,${palette}`, join(OUT, "demo.gif")]);
  return { mp4, gif: join(OUT, "demo.gif"), seconds: end - start };
}

async function main() {
  if (spawnSync(FFMPEG, ["-version"]).error) throw new Error(`ffmpeg isn't on PATH. Install it (winget install Gyan.FFmpeg) or set FFMPEG to its path.`);
  try {
    await fetch(APP);
  } catch {
    throw new Error(`Nothing is answering at ${APP}. Start the app first: npm run build, then npm start.`);
  }

  // The screencast keeps the page's scale only when Chrome itself draws at that scale, not just the page.
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: [`--force-device-scale-factor=${SCALE}`] });
  try {
    console.log("Warming the server's caches…");
    await storyboard(director(await newPage(browser), true));

    console.log("Recording…");
    const page = await newPage(browser);
    await page.waitForTimeout(1500);
    const d = director(page, false);
    const take = await film(page, () => storyboard(d));
    const [gifFrom, gifTo] = d.marks.length >= 2 ? d.marks : [take.frames[0].at, take.end];

    console.log(`Encoding ${take.frames.length} frames…`);
    const { mp4, gif, seconds } = encode(take, [gifFrom, gifTo]);
    rmSync(take.dir, { recursive: true, force: true });
    console.log(`Wrote ${mp4} (${seconds.toFixed(0)} s) and ${gif}.`);
    if (d.problems.size > 0) {
      console.error(`A panel showed an error while recording, so record again:\n${[...d.problems].join("\n")}`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
