import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localDate } from "./changes";
import type { Portfolio } from "./portfolio";
import { checkPortfolio, readPortfolio, readSavedDays, servePortfolio, writePortfolio } from "./portfolioFile";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "finterminal-data-"));
  vi.stubEnv("FINTERMINAL_DATA", folder);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

// Made-up holdings.
const MINE: Portfolio = { base: "SEK", holdings: [{ symbol: "KO", shares: 10, cost: 60.5, paid: { currency: "SEK", cost: 550 } }, { symbol: "VOLV-B.ST", shares: 2.5, isin: "SE0000115446" }, { symbol: "MYFUND", shares: 1, own: { name: "My Fund", price: 100, currency: "SEK", date: "2026-12-01" } }], cash: [{ currency: "SEK", amount: 1000 }] };
const EMPTY: Portfolio = { base: "SEK", holdings: [], cash: [] };

const HOST = "localhost:3000";
const get = (origin?: string) => new Request(`http://${HOST}/api/portfolio`, { headers: { host: HOST, ...(origin && { origin }) } });
const put = (body: unknown, { origin = `http://${HOST}`, type = "application/json" } = {}) =>
  new Request(`http://${HOST}/api/portfolio`, {
    method: "PUT",
    headers: { host: HOST, origin, "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const saved = () => readdir(join(folder, "portfolio")).catch(() => []);

describe("the portfolio on the server", () => {
  it("is empty before one is saved", async () => {
    expect(await readPortfolio()).toEqual(EMPTY);
    await mkdir(join(folder, "portfolio"));
    expect(await readPortfolio()).toEqual(EMPTY);
  });

  it("gives every day it changed, oldest first, and says which one it can't read", async () => {
    expect(await readSavedDays()).toEqual([]);
    await writePortfolio(MINE, new Date(2026, 11, 21));
    await writePortfolio(EMPTY, new Date(2026, 8, 30));
    await writeFile(join(folder, "portfolio", "notes.txt"), "mine");
    expect(await readSavedDays()).toEqual([{ date: "2026-09-30", portfolio: EMPTY }, { date: "2026-12-21", portfolio: MINE }]);

    await writeFile(join(folder, "portfolio", "2026-12-01.json"), "{");
    await expect(readSavedDays()).rejects.toThrow("2026-12-01.json");
  });

  it("saves to the day's file, and gives it back", async () => {
    const response = await servePortfolio(put(MINE));
    expect(await response.json()).toEqual(MINE);
    expect(await saved()).toEqual([`${localDate(new Date())}.json`]);
    expect(await (await servePortfolio(get())).json()).toEqual(MINE);
  });

  it("keeps a file for each day it changed, the last change of the day, and reads the newest", async () => {
    await writePortfolio(MINE, new Date(2026, 11, 21, 9));
    await writePortfolio({ ...MINE, holdings: [] }, new Date(2026, 11, 22, 9));
    await writePortfolio({ ...MINE, cash: [] }, new Date(2026, 11, 22, 17));
    expect(await saved()).toEqual(["2026-12-21.json", "2026-12-22.json"]);
    expect(await readPortfolio()).toEqual({ ...MINE, cash: [] });
    expect(JSON.parse(await readFile(join(folder, "portfolio", "2026-12-21.json"), "utf8"))).toEqual(MINE);
  });

  it("says so when the newest file is damaged, rather than showing an older day's or none", async () => {
    await writePortfolio(MINE, new Date(2026, 11, 21));
    await writeFile(join(folder, "portfolio", "2026-12-22.json"), "not json");
    const response = await servePortfolio(get());
    expect(response.status).toBe(500);
    expect((await response.json()).error).toMatch(/^Can't read .+2026-12-22\.json/);
  });
});

describe("checkPortfolio", () => {
  const holding = (value: unknown) => ({ ...EMPTY, holdings: [value] });
  const cash = (value: unknown) => ({ ...EMPTY, cash: [value] });

  it("names what's wrong", () => {
    const wrong: [unknown, string][] = [
      [undefined, "Send the portfolio as"],
      [{ base: "SEK", holdings: {}, cash: [] }, "Send the portfolio as"],
      [{ ...EMPTY, base: "kr" }, "The base currency must be three letters"],
      [holding("KO"), "Each holding needs a symbol"],
      [holding({ symbol: "$$$", shares: 1 }), "Invalid symbol: $$$"],
      [holding({ symbol: "KO" }), "KO's shares must be a number above 0."],
      [holding({ symbol: "KO", shares: "10" }), "KO's shares must be a number above 0."],
      [holding({ symbol: "KO", shares: -1 }), "KO's shares must be a number above 0."],
      [holding({ symbol: "KO", shares: 1, cost: 0 }), "KO's cost must be a number above 0, or left out."],
      [holding({ symbol: "KO", shares: 1, paid: 550 }), "KO's paid must be a currency and a cost above 0"],
      [holding({ symbol: "KO", shares: 1, paid: { currency: "SEK", cost: 0 } }), "KO's paid must be a currency and a cost above 0"],
      [holding({ symbol: "KO", shares: 1, isin: "x" }), "KO's isin must be 12 letters and digits"],
      [holding({ symbol: "KO", shares: 1, own: { price: 5, currency: "SEK" } }), "KO's own price must be a price above 0, a currency and a date"],
      [cash({ currency: "kronor", amount: 1 }), "Cash needs a currency's three letters"],
      [cash({ currency: "SEK", amount: 0 }), "The amount of SEK must be a number above 0."],
      [{ ...EMPTY, holdings: [{ symbol: "KO", shares: 1 }, { symbol: "ko", shares: 2 }] }, "KO is in the portfolio twice."],
      [{ ...EMPTY, cash: [{ currency: "SEK", amount: 1 }, { currency: "SEK", amount: 2 }] }, "SEK is in the portfolio twice."],
      [{ ...EMPTY, holdings: Array.from({ length: 51 }, (_, i) => ({ symbol: `S${i}`, shares: 1 })) }, "at most 50 symbols"],
    ];
    for (const [value, message] of wrong) expect(() => checkPortfolio(value), message).toThrow(message);
  });

  it("keeps targets and limits, and refuses ones that can't be", () => {
    const aim = (...targets: unknown[]) => ({ ...EMPTY, holdings: targets.map((target, i) => ({ symbol: `A${i}`, shares: 1, target })) });
    const rules = { margin: 0.02, sectors: { Technology: 0.35 }, currencies: { USD: 0.6 } };
    expect(checkPortfolio({ ...aim(0.7, 0.3, 0), rules })).toEqual({ ...aim(0.7, 0.3, 0), rules });
    expect(() => checkPortfolio(aim(0.7, 0.31))).toThrow("Your targets add up to 101%. They can be at most 100%.");
    for (const target of [-0.1, 1.1, "10%", null]) expect(() => checkPortfolio(aim(target))).toThrow("A0's target must be from 0 to 1");
    for (const wrong of [{}, { ...rules, margin: 2 }, { ...rules, sectors: { Technology: 35 } }, { ...rules, sectors: { "<b>": 0.1 } }, { ...rules, currencies: { dollars: 0.1 } }, { margin: 0.02, sectors: {} }]) {
      expect(() => checkPortfolio({ ...EMPTY, rules: wrong })).toThrow(/^(The rules|Limits) must be/);
    }
  });

  it("keeps only what a portfolio has", () => {
    expect(checkPortfolio({ ...EMPTY, note: "x", holdings: [{ symbol: "ko", shares: 1, account: "123" }] })).toEqual({ ...EMPTY, holdings: [{ symbol: "KO", shares: 1 }] });
  });
});

describe("GET and PUT /api/portfolio", () => {
  it("turns away other sites, and pages on another port of this PC", async () => {
    await writePortfolio(MINE);
    for (const origin of ["https://example.com", "http://localhost:3001"]) {
      const read = await servePortfolio(get(origin));
      expect(read.status).toBe(403);
      expect(await read.text()).not.toContain("KO");
      expect((await servePortfolio(put(EMPTY, { origin }))).status).toBe(403);
    }
    expect(await readPortfolio()).toEqual(MINE);
  });

  it("saves nothing that isn't a whole portfolio in JSON", async () => {
    expect((await servePortfolio(put("holdings=KO", { type: "application/x-www-form-urlencoded" }))).status).toBe(415);
    expect((await servePortfolio(put("{"))).status).toBe(400);
    const invalid = await servePortfolio(put({ ...MINE, holdings: [...MINE.holdings, { symbol: "PEP", shares: 0 }] }));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error).toBe("PEP's shares must be a number above 0.");
    expect(await saved()).toEqual([]);
  });
});
