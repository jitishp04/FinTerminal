import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataDir } from "./dataDir";
import { MAX_QUOTE_SYMBOLS } from "./types";
import { DEFAULT_WATCHLIST } from "./watchlist";
import { checkSymbols, readWatchlist, serveWatchlist } from "./watchlistFile";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "finterminal-data-"));
  vi.stubEnv("FINTERMINAL_DATA", folder);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const HOST = "localhost:3000";
const get = (origin?: string) => new Request(`http://${HOST}/api/watchlist`, { headers: { host: HOST, ...(origin && { origin }) } });
const put = (body: unknown, { origin = `http://${HOST}`, type = "application/json" } = {}) =>
  new Request(`http://${HOST}/api/watchlist`, {
    method: "PUT",
    headers: { host: HOST, origin, "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("dataDir", () => {
  it("is FINTERMINAL_DATA, or ~/.finterminal", () => {
    expect(dataDir()).toBe(folder);
    vi.stubEnv("FINTERMINAL_DATA", "");
    expect(dataDir()).toBe(join(homedir(), ".finterminal"));
  });
});

describe("the watchlist on the server", () => {
  it("gives the default, not yet saved, before a list is saved", async () => {
    expect(await readWatchlist()).toEqual({ symbols: DEFAULT_WATCHLIST, saved: false });
  });

  it("saves a whole list to watchlist.json, and gives it back", async () => {
    const saved = await serveWatchlist(put({ symbols: ["tsla", " NVDA ", "VOLV-B.ST", "TSLA"] }));
    expect(await saved.json()).toEqual({ symbols: ["TSLA", "NVDA", "VOLV-B.ST"], saved: true });
    expect(JSON.parse(await readFile(join(folder, "watchlist.json"), "utf8"))).toEqual(["TSLA", "NVDA", "VOLV-B.ST"]);
    expect(await (await serveWatchlist(get())).json()).toEqual({ symbols: ["TSLA", "NVDA", "VOLV-B.ST"], saved: true });
  });

  it("keeps an empty list as empty", async () => {
    await serveWatchlist(put({ symbols: [] }));
    expect(await readWatchlist()).toEqual({ symbols: [], saved: true });
  });

  it("makes the data folder if it isn't there", async () => {
    vi.stubEnv("FINTERMINAL_DATA", join(folder, "new", "deeper"));
    expect((await serveWatchlist(put({ symbols: ["KO"] }))).status).toBe(200);
    expect(await readFile(join(folder, "new", "deeper", "watchlist.json"), "utf8")).toBe('["KO"]\n');
  });

  it("reads a damaged file as the default, as the browser's list was read", async () => {
    await writeFile(join(folder, "watchlist.json"), "not json");
    expect(await readWatchlist()).toEqual({ symbols: DEFAULT_WATCHLIST, saved: true });
  });

  it("says where it couldn't save, and leaves the old list", async () => {
    await serveWatchlist(put({ symbols: ["KO"] }));
    // A folder where the temporary file would go makes the write fail.
    vi.stubEnv("FINTERMINAL_DATA", join(folder, "watchlist.json"));
    const failed = await serveWatchlist(put({ symbols: ["PEP"] }));
    expect(failed.status).toBe(500);
    // The error code differs by platform, e.g. EEXIST on Windows.
    expect((await failed.json()).error).toMatch(/^Can't write to .+watchlist\.json \(E[A-Z]+\)\.$/);
    vi.stubEnv("FINTERMINAL_DATA", folder);
    expect((await readWatchlist()).symbols).toEqual(["KO"]);
  });
});

describe("checkSymbols", () => {
  it("wants a list of valid symbols, at most 50", () => {
    expect(() => checkSymbols("AAPL")).toThrow('{ "symbols": ["AAPL", "MSFT"] }');
    expect(() => checkSymbols(["AAPL", "not a symbol"])).toThrow("Invalid symbol: not a symbol");
    expect(() => checkSymbols(["AAPL", 7])).toThrow("Invalid symbol: 7");
    expect(() => checkSymbols(Array.from({ length: MAX_QUOTE_SYMBOLS + 1 }, (_, i) => `S${i}`))).toThrow("at most 50");
    expect(checkSymbols(Array.from({ length: MAX_QUOTE_SYMBOLS }, (_, i) => `S${i}`))).toHaveLength(MAX_QUOTE_SYMBOLS);
  });
});

describe("GET and PUT /api/watchlist", () => {
  it("answers this PC: FinTerminal's own pages, and tools that send no Origin", async () => {
    expect((await serveWatchlist(get(`http://${HOST}`))).status).toBe(200);
    expect((await serveWatchlist(get())).status).toBe(200);
  });

  it("turns away other sites, and pages on another port of this PC", async () => {
    for (const origin of ["https://example.com", "http://localhost:3001"]) {
      expect((await serveWatchlist(get(origin))).status).toBe(403);
      expect((await serveWatchlist(put({ symbols: ["KO"] }, { origin }))).status).toBe(403);
    }
    expect(await readWatchlist()).toEqual({ symbols: DEFAULT_WATCHLIST, saved: false });
  });

  it("wants JSON with a list of symbols", async () => {
    expect((await serveWatchlist(put("symbols=KO", { type: "application/x-www-form-urlencoded" }))).status).toBe(415);
    const broken = await serveWatchlist(put("{"));
    expect(broken.status).toBe(400);
    const invalid = await serveWatchlist(put({ symbols: ["KO", "$$$"] }));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error).toBe("Invalid symbol: $$$");
    expect((await readWatchlist()).saved).toBe(false);
  });
});
