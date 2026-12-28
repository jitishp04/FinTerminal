import { describe, expect, it } from "vitest";
import { ALGORITHMS } from "./algorithms";
import { COST } from "./playground";
import { algorithmOf, readSetup, stocksFor } from "./playgroundSetup";

const START = readSetup(null);

describe("readSetup", () => {
  it("starts on the S&P 500 fund, with every slider at its start", () => {
    expect(START).toMatchObject({ stock: { symbol: "SPY" }, algorithm: "reversion", cost: COST });
    expect(Object.keys(START.settings)).toEqual(ALGORITHMS.map(({ id }) => id));
    expect(START.settings.reversion).toEqual({ days: 20, swings: 2, above: 0, year: 0, limit: 0 });
  });

  it("gives back what was saved", () => {
    const setup = { ...START, stock: { symbol: "KO", name: "Coca-Cola" }, cost: 0, settings: { ...START.settings, reversion: { days: 50, swings: 1.5, above: 1, year: 30, limit: 10 } } };
    expect(readSetup(JSON.stringify(setup))).toEqual(setup);
  });

  it("keeps what was saved before a setting was new", () => {
    expect(readSetup('{"settings":{"reversion":{"days":50,"swings":1.5}}}').settings.reversion).toEqual({ days: 50, swings: 1.5, above: 0, year: 0, limit: 0 });
  });

  it.each(["nonsense", "[]", "7", '{"stock":"KO"}', '{"algorithm":"gone","cost":-1,"settings":{"reversion":{"days":9999,"swings":"2","above":0.5,"limit":3}}}', '{"settings":{"reversion":{"days":22.5,"above":true,"limit":-5}}}'])("puts the start in place of what it can't use in %s", (raw) => {
    expect(readSetup(raw)).toEqual(START);
  });
});

it("falls back to the first algorithm", () => {
  expect(algorithmOf("nothing")).toBe(ALGORITHMS[0]);
});

describe("stocksFor", () => {
  const mine = [{ symbol: "KO", name: "The Coca-Cola Company" }, { symbol: "NKE", name: "NIKE, Inc." }];

  it("offers yours before anything is typed", () => {
    expect(stocksFor(" ", { mine })).toEqual(mine);
  });

  it("finds a stock by name or symbol, once", () => {
    expect(stocksFor("coca", { mine })[0]).toEqual(mine[0]);
    expect(stocksFor("ko", { mine })[0]).toEqual(mine[0]);
    expect(stocksFor("ko", { mine }).filter(({ symbol }) => symbol === "KO")).toHaveLength(1);
  });

  it("lets a symbol nobody has named yet be tried, and offers no pages", () => {
    expect(stocksFor("mcd", { mine })).toEqual([{ symbol: "MCD" }]);
    expect(stocksFor("yield curve", { mine })).toEqual([]);
  });
});
