import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lastDayBefore, saveDay } from "./briefStore";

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
