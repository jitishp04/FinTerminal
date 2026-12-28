import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PUT } from "@/app/api/signals/route";
import { COST } from "./playground";
import { EMPTY_LIST, RULE_START } from "./ruleSignals";
import { checkSignalList, readSignalList } from "./signalList";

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
    const saved = { symbols: ["KO", "VOLV-B.ST"], rule, cost: 0.0025 };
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
    expect(checkSignalList({ symbols: [], rule: { days: 7, swings: 9, above: "yes" }, cost: -1 })).toEqual({ symbols: [], rule: RULE_START, cost: COST });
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
