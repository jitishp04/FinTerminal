import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PUT } from "@/app/api/signals/route";
import * as log from "@/app/api/signals/trades/route";
import { COST } from "./playground";
import { EMPTY_LIST, RULE_START } from "./ruleSignals";
import { checkSignalList, readSignalList, readTrades } from "./signalList";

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
const put = (body: unknown, origin = `http://${HOST}`) =>
  PUT(new Request(`http://${HOST}/api/signals`, { method: "PUT", headers: { host: HOST, origin, "content-type": "application/json" }, body: JSON.stringify(body) }));

describe("the signals' list on the server", () => {
  it("is empty, with the rule at its start, until one is saved", async () => {
    expect(await readSignalList()).toEqual(EMPTY_LIST);
  });

  it("saves the stocks and the rule to signals.json, and gives them back", async () => {
    const rule = { days: 20, swings: 1.5, above: 0, year: 45, limit: 10 };
    const saved = { symbols: ["KO", "VOLV-B.ST"], markets: ["stockholm", "us"], rule, cost: 0.005, swedishCost: 0.0025, places: 5 };
    expect(await (await put({ ...saved, symbols: ["ko", "VOLV-B.ST", "KO"] })).json()).toEqual(saved);
    expect(JSON.parse(await readFile(join(folder, "signals.json"), "utf8"))).toEqual(saved);
    expect(await (await GET(new Request(`http://${HOST}/api/signals`, { headers: { host: HOST } }))).json()).toEqual(saved);
  });

  it("only answers this PC", async () => {
    const answer = await put(EMPTY_LIST, "https://example.com");
    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ error: "Only FinTerminal on this PC may use your signals." });
  });

  it("puts the start in place of a setting the rule can't have, and refuses what isn't a list", async () => {
    expect(checkSignalList({ symbols: [], rule: { days: 7, swings: 9, above: "yes" }, cost: -1, places: 2.5 })).toEqual({ ...EMPTY_LIST, symbols: [], rule: RULE_START, cost: COST, places: 10 });
    // One saved before there were places.
    expect(checkSignalList({ symbols: ["KO"], rule: RULE_START, cost: COST }).places).toBe(10);
    // And one from before Stockholm.
    expect(checkSignalList({ symbols: [], rule: RULE_START, cost: 0.005 })).toMatchObject({ markets: ["sp500", "stockholm"], cost: 0.005, swedishCost: 0.005 });
    expect(checkSignalList({ symbols: [], markets: ["us", "mars", "us"] }).markets).toEqual(["us"]);
    expect(checkSignalList({ symbols: [], markets: [] }).markets).toEqual([]);
    expect((await put({ symbols: "KO" })).status).toBe(400);
    expect((await put({ symbols: ["not a symbol!"] })).status).toBe(400);
    expect((await put(null)).status).toBe(400);
  });

  it("says so when the file can't be read, and leaves it as it is", async () => {
    await writeFile(join(folder, "signals.json"), "{half");
    await expect(readSignalList()).rejects.toThrow("signals.json");
    expect(await readFile(join(folder, "signals.json"), "utf8")).toBe("{half");
  });
});

describe("the trades you've logged, on the server", () => {
  const OPEN = { symbol: "KO", name: "The Coca-Cola Company", bought: "2026-12-04", price: 80.5, cost: 0.005 };
  const DONE = { symbol: "VOLV-B.ST", bought: "2026-11-02", price: 300, cost: 0.001, sold: "2026-12-01", soldFor: 310 };
  const put = (body: unknown, origin = `http://${HOST}`) =>
    log.PUT(new Request(`http://${HOST}/api/signals/trades`, { method: "PUT", headers: { host: HOST, origin, "content-type": "application/json" }, body: JSON.stringify(body) }));

  it("are none until one is saved, and then in a file of their own", async () => {
    expect(await readTrades()).toEqual([]);
    expect(await (await put([DONE, OPEN])).json()).toEqual([DONE, OPEN]);
    expect(JSON.parse(await readFile(join(folder, "signal-trades.json"), "utf8"))).toEqual([DONE, OPEN]);
    expect(await (await log.GET(new Request(`http://${HOST}/api/signals/trades`, { headers: { host: HOST } }))).json()).toEqual([DONE, OPEN]);
  });

  it("only answer this PC", async () => {
    expect((await put([OPEN], "https://example.com")).status).toBe(403);
  });

  it("are refused where something's missing or can't be, and leave what's saved", async () => {
    await put([OPEN]);
    const wrong = [{}, null, [{ ...OPEN, price: 0 }], [{ ...OPEN, bought: "4 Dec" }], [{ ...OPEN, symbol: "not one!" }], [{ ...DONE, sold: "2026-11-01" }], [{ ...DONE, soldFor: undefined }], [{ ...OPEN, soldFor: 90 }], [{ ...OPEN, cost: 0.5 }], [{ ...OPEN, cost: undefined }], [OPEN, OPEN]];
    for (const body of wrong) expect((await put(body)).status).toBe(400);
    expect(await readTrades()).toEqual([OPEN]);
  });

  it("say so when the file can't be read, and leave it as it is", async () => {
    await writeFile(join(folder, "signal-trades.json"), "[half");
    await expect(readTrades()).rejects.toThrow("signal-trades.json");
    expect(await readFile(join(folder, "signal-trades.json"), "utf8")).toBe("[half");
  });
});
