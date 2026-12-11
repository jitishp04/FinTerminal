import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lastDayBefore, readBrief, saveDay, serveBrief } from "./briefStore";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "finterminal-briefs-"));
  vi.stubEnv("FINTERMINAL_DATA", folder);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const row = (symbol: string, zone = "1X Add") => ({ symbol, thesis: { summary: { Trend: "Uptrend" }, latestSignal: null }, dca: { zone } });

describe("saveDay", () => {
  it("saves the day's rows as briefs/YYYY-MM-DD.json, and only them", async () => {
    await saveDay("2026-12-11", [row("KO")]);
    expect(await readdir(join(folder, "briefs"))).toEqual(["2026-12-11.json"]);
    expect(JSON.parse(await readFile(join(folder, "briefs", "2026-12-11.json"), "utf8"))).toEqual({ date: "2026-12-11", rows: [row("KO")] });
  });

  it("replaces a file saved earlier the same day", async () => {
    await saveDay("2026-12-11", [row("KO")]);
    await saveDay("2026-12-11", [row("KO", "2X Buy")]);
    expect(await readdir(join(folder, "briefs"))).toEqual(["2026-12-11.json"]);
    expect(JSON.parse(await readFile(join(folder, "briefs", "2026-12-11.json"), "utf8")).rows).toEqual([row("KO", "2X Buy")]);
  });
});

describe("lastDayBefore", () => {
  it("finds nothing before the first day", async () => {
    expect(await lastDayBefore("2026-12-11")).toBeUndefined();
    await saveDay("2026-12-11", [row("KO")]);
    expect(await lastDayBefore("2026-12-11")).toBeUndefined();
  });

  it("gives the last day before, over a weekend or a missed day, never the same day or a later one", async () => {
    for (const day of ["2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08"]) await saveDay(day, [row(`D${day.slice(-2)}`)]);
    // Monday after a weekend: Friday.
    expect(await lastDayBefore("2026-12-07")).toEqual({ date: "2026-12-04", rows: [row("D04")] });
    // A missed Wednesday: Tuesday's still compares on Thursday.
    expect((await lastDayBefore("2026-12-10"))?.date).toBe("2026-12-08");
    expect((await lastDayBefore("2026-12-08"))?.date).toBe("2026-12-07");
  });

  it("skips a damaged file, other files, and rows it can't read", async () => {
    await saveDay("2026-12-07", [row("KO"), { symbol: "BAD" }, null]);
    await mkdir(join(folder, "briefs"), { recursive: true });
    await writeFile(join(folder, "briefs", "2026-12-08.json"), "{ not json");
    await writeFile(join(folder, "briefs", "2026-12-09.md"), "# a brief");
    await writeFile(join(folder, "briefs", "notes.json"), "{}");
    expect(await lastDayBefore("2026-12-10")).toEqual({ date: "2026-12-07", rows: [row("KO")] });
  });
});

const writeBrief = async (date: string, text = `# Brief for ${date}`) => {
  await mkdir(join(folder, "briefs"), { recursive: true });
  await writeFile(join(folder, "briefs", `${date}.md`), text);
};

describe("readBrief", () => {
  it("has nothing to show before the first brief, even with a day's table saved", async () => {
    const none = { dates: [], date: null, text: null, symbols: [] };
    expect(await readBrief()).toEqual(none);
    await saveDay("2026-12-11", [row("KO")]);
    expect(await readBrief()).toEqual(none);
  });

  it("gives the latest brief, with every day that has one, newest first, and its table's symbols", async () => {
    await saveDay("2026-12-11", [row("KO"), row("SPY")]);
    for (const day of ["2026-12-09", "2026-12-11", "2026-12-10"]) await writeBrief(day);
    expect(await readBrief()).toEqual({ dates: ["2026-12-11", "2026-12-10", "2026-12-09"], date: "2026-12-11", text: "# Brief for 2026-12-11", symbols: ["KO", "SPY"] });
  });

  it("gives an earlier day's, with no symbols if its table is missing or damaged", async () => {
    for (const day of ["2026-12-09", "2026-12-10"]) await writeBrief(day);
    await writeFile(join(folder, "briefs", "2026-12-10.json"), "{ not json");
    expect(await readBrief("2026-12-09")).toMatchObject({ date: "2026-12-09", text: "# Brief for 2026-12-09", symbols: [] });
    expect((await readBrief("2026-12-10")).symbols).toEqual([]);
  });

  it("turns away a day with no brief, and anything that isn't a day, such as a path", async () => {
    await writeBrief("2026-12-10");
    await expect(readBrief("2026-12-08")).rejects.toMatchObject({ status: 404, message: "There's no brief for 2026-12-08." });
    for (const date of ["../watchlist", "2026-12-1", "2026-12-10.md", ""]) await expect(readBrief(date)).rejects.toMatchObject({ status: 400 });
  });
});

describe("serveBrief", () => {
  const HOST = "localhost:3000";
  const get = (query = "", headers: Record<string, string> = {}) => new Request(`http://${HOST}/api/brief${query}`, { headers: { host: HOST, ...headers } });

  it("answers FinTerminal's own pages with the latest brief, or the day asked for", async () => {
    for (const day of ["2026-12-10", "2026-12-11"]) await writeBrief(day);
    expect(await (await serveBrief(get())).json()).toMatchObject({ date: "2026-12-11" });
    expect(await (await serveBrief(get("?date=2026-12-10", { origin: `http://${HOST}` }))).json()).toMatchObject({ date: "2026-12-10" });
    expect((await serveBrief(get("?date=2026-12-01"))).status).toBe(404);
    expect((await serveBrief(get("?date=x"))).status).toBe(400);
  });

  it("turns away other sites, another port of this PC, and a page that pointed its own name at it", async () => {
    await writeBrief("2026-12-11");
    for (const origin of ["https://example.com", "http://localhost:3001"]) expect((await serveBrief(get("", { origin }))).status).toBe(403);
    const rebound = new Request("http://rebound.example:3000/api/brief", { headers: { host: "rebound.example:3000" } });
    expect(await (await serveBrief(rebound)).json()).toEqual({ error: "Only FinTerminal on this PC may read your briefs." });
  });
});
