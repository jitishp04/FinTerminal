import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { searchFilings, updateIndex } from "./filingIndex";
import type { Filing } from "./types";

vi.mock("./providers/sec", () => ({ filings: vi.fn(), document: vi.fn() }));
const sec = await import("./providers/sec");

const NOW = new Date("2026-12-12T11:00:00Z");
const filing = (form: string, filed: string): Filing => ({ form, filed, reportDate: null, url: `https://www.sec.gov/Archives/edgar/data/1/${filed}/${form.replace("/", "")}.htm` });
/** What EDGAR lists for each symbol, newest first. */
let listed: Record<string, Filing[]>;
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "finterminal-index-"));
  vi.stubEnv("FINTERMINAL_DATA", folder);
  listed = { KO: [filing("10-Q", "2026-10-28"), filing("10-K", "2026-02-20")] };
  vi.mocked(sec.filings).mockReset().mockImplementation(async (symbol) => {
    if (!listed[symbol]) throw new ApiError(404, `No SEC filings for ${symbol}.`);
    return { symbol, name: `${symbol} Inc.`, filesAsHolder: false, filings: listed[symbol] };
  });
  vi.mocked(sec.document).mockReset().mockImplementation(async (url) => `<p>Item 7. Discussion</p><p>Water scarcity, as told in ${url.split("/").at(-2)?.replaceAll("-", "x")}.</p>`);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const fetched = () => vi.mocked(sec.document).mock.calls.map(([url]) => url.split("/").at(-2));

describe("updateIndex", () => {
  it("indexes a company's filings from the last thirteen months, newest first, and then only fetches new ones", async () => {
    listed.KO.push(filing("10-Q", "2025-10-30"));
    await updateIndex(["KO"], NOW);
    expect(fetched()).toEqual(["2026-10-28", "2026-02-20"]);
    const saved = JSON.parse(await readFile(join(folder, "filings", "sec-KO.json"), "utf8"));
    expect(saved).toMatchObject({ symbol: "KO", name: "KO Inc.", filings: [{ form: "10-Q", filed: "2026-10-28" }, { form: "10-K", filed: "2026-02-20" }] });
    expect(saved.filings[1].passages).toEqual([{ section: "Part II, Item 7: Discussion", text: "Water scarcity, as told in 2026x02x20.", url: listed.KO[1].url }]);

    vi.mocked(sec.document).mockClear();
    listed.KO.unshift(filing("8-K", "2026-12-11"));
    await updateIndex(["KO"], NOW);
    expect(fetched()).toEqual(["2026-12-11"]);
    vi.mocked(sec.document).mockClear();
    await updateIndex(["KO"], NOW);
    expect(fetched()).toEqual([]);
  });

  it("drops a filing once it's over thirteen months old", async () => {
    await updateIndex(["KO"], NOW);
    await updateIndex(["KO"], new Date("2027-04-12T11:00:00Z"));
    const saved = JSON.parse(await readFile(join(folder, "filings", "sec-KO.json"), "utf8"));
    expect(saved.filings.map(({ filed }: Filing) => filed)).toEqual(["2026-10-28"]);
  });

  it("passes over a symbol EDGAR doesn't cover, and one that fails doesn't stop the rest", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sec.filings).mockImplementationOnce(async () => Promise.reject(new Error("EDGAR is down")));
    await updateIndex(["PEP", "VOLV-B.ST", "KO"], NOW);
    expect(await readdir(join(folder, "filings"))).toEqual(["sec-KO.json"]);
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("keeps what it has when a filing can't be fetched, and tries that one again next time", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sec.document).mockRejectedValueOnce(new Error("The SEC answered 503"));
    await updateIndex(["KO"], NOW);
    expect((await searchFilings("water scarcity", ["KO"])).searched).toBe(1);
    logged.mockRestore();
    vi.mocked(sec.document).mockClear();
    await updateIndex(["KO"], NOW);
    expect(fetched()).toEqual(["2026-10-28"]);
    expect((await searchFilings("water scarcity", ["KO"])).searched).toBe(2);
  });

  it("reads a company again when its file is damaged, or older code split it", async () => {
    await mkdir(join(folder, "filings"));
    for (const text of ["{", JSON.stringify({ version: 0, symbol: "KO", name: "KO Inc.", filings: listed.KO.map((each) => ({ ...each, passages: [] })) })]) {
      await writeFile(join(folder, "filings", "sec-KO.json"), text);
      expect((await searchFilings("water", ["KO"])).notIndexed).toEqual(["KO"]);
      await updateIndex(["KO"], NOW);
      expect((await searchFilings("water", ["KO"])).searched).toBe(2);
    }
  });
});

describe("searchFilings", () => {
  it("searches the symbols and forms asked for, and says which symbols aren't indexed", async () => {
    listed.PEP = [filing("8-K/A", "2026-11-02")];
    await updateIndex(["KO", "PEP"], NOW);
    const all = await searchFilings("water scarcity", ["KO", "PEP", "SPY"]);
    expect(all).toMatchObject({ searched: 3, notIndexed: ["SPY"] });
    expect(all.passages.map(({ symbol }) => symbol)).toContain("PEP");
    const events = await searchFilings("water scarcity", ["KO", "PEP"], { forms: ["8-K"] });
    expect(events.searched).toBe(1);
    expect(events.passages).toEqual([expect.objectContaining({ symbol: "PEP", name: "PEP Inc.", form: "8-K/A", filed: "2026-11-02", url: listed.PEP[0].url })]);
    expect((await searchFilings("dividend", ["KO"])).passages).toEqual([]);
  });

  it("searches one filing by its link, and without a query gives how it begins", async () => {
    vi.mocked(sec.document).mockImplementation(async () => `${"<p>Item 7. Discussion</p>"}${Array.from({ length: 8 }, (_, i) => `<p>${`Part ${i} of the story. `.repeat(120)}</p>`).join("")}<p>Water scarcity.</p>`);
    await updateIndex(["KO"], NOW);
    const [{ url }] = listed.KO;
    const opening = await searchFilings(undefined, ["KO"], { filing: url });
    expect(opening.searched).toBe(1);
    expect(opening.passages).toHaveLength(5);
    expect(opening.passages[0].text).toMatch(/^Part 0 of the story\./);
    expect(opening.passages.every((passage) => passage.url === url && passage.filed === "2026-10-28")).toBe(true);
    expect((await searchFilings("water scarcity", ["KO"], { filing: url })).passages[0].text).toContain("Water scarcity.");
    expect(await searchFilings("water", ["KO"], { filing: "https://www.sec.gov/other.htm" })).toEqual({ searched: 0, notIndexed: [], passages: [] });
  });

  it("waits for an update that's running, so it has the filing the report just listed", async () => {
    void updateIndex(["KO"], NOW);
    expect((await searchFilings("water scarcity", ["KO"])).searched).toBe(2);
  });
});
