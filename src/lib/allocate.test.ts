import { describe, expect, it } from "vitest";
import { type Grade, splitMoney } from "./allocate";
import { exposure } from "./exposure";
import { type Portfolio, type Rules, valuePortfolio } from "./portfolio";
import type { Makeup, Quote } from "./types";

// A made-up portfolio worth 100,000 kr: KO 20%, a technology fund 50%, VOLV-B.ST 25%, cash 5%.
const quote = (symbol: string, currency: string, price: number): [string, Quote] => [symbol, { symbol, name: symbol, type: "EQUITY", currency, price }];
const QUOTES = new Map([quote("KO", "USD", 50), quote("TECH.ST", "SEK", 100), quote("VOLV-B.ST", "SEK", 250), quote("WORLD.ST", "SEK", 10)]);
const RATES = new Map([quote("USDSEK=X", "SEK", 10)]);
const MAKEUPS = new Map<string, Makeup>([
  ["KO", { symbol: "KO", fund: false, parts: { "Consumer Defensive": 1 } }],
  ["TECH.ST", { symbol: "TECH.ST", fund: true, parts: { Technology: 0.8, Industrials: 0.2 } }],
  ["VOLV-B.ST", { symbol: "VOLV-B.ST", fund: false, parts: { Industrials: 1 } }],
  ["WORLD.ST", { symbol: "WORLD.ST", fund: true, parts: { Technology: 0.25, Industrials: 0.75 } }],
]);
const HOLDINGS = [{ symbol: "KO", shares: 40 }, { symbol: "TECH.ST", shares: 500 }, { symbol: "VOLV-B.ST", shares: 100 }, { symbol: "WORLD.ST", shares: 0.000001 }];
const portfolio = (targets: Record<string, number>): Portfolio => ({
  base: "SEK",
  holdings: HOLDINGS.map((each) => ({ ...each, ...(each.symbol in targets && { target: targets[each.symbol] }) })),
  cash: [{ currency: "SEK", amount: 5000 }],
});
const grade = (zone: Grade["zone"]): Grade => ({ zone, graded: true });
const split = (money: number, targets: Record<string, number>, { limits, zones = {} }: { limits?: Partial<Rules>; zones?: Record<string, Grade["zone"]> } = {}) => {
  const valued = valuePortfolio(portfolio(targets), QUOTES, RATES, new Date());
  const grades = new Map(Object.keys(targets).map((symbol) => [symbol, grade(zones[symbol] ?? "1X")]));
  return splitMoney(money, valued, MAKEUPS, { margin: 0.02, sectors: {}, currencies: {}, ...limits }, grades);
};
const amounts = ({ lines, left }: ReturnType<typeof split>) => ({ ...Object.fromEntries(lines.map(({ symbol, amount }) => [symbol, amount])), left });

describe("splitMoney", () => {
  it("gives money by the gap to target, counted with the money in", () => {
    // Of 110,000: KO should be 33,000 and is 20,000. The fund should be 55,000 and is 50,000. 13 to 5.
    const result = split(10_000, { KO: 0.3, "TECH.ST": 0.5 });
    expect(amounts(result)).toEqual({ KO: 7222, "TECH.ST": 2777, left: 1 });
    expect(result.lines[0]).toEqual({ symbol: "KO", target: 0.3, zone: "1X", graded: true, short: expect.closeTo(13_000), amount: 7222, shares: expect.closeTo(14.444), after: expect.closeTo(27_222 / 110_000) });
  });

  it("multiplies the gap by the DCA zone, and gives nothing in a trim zone", () => {
    // 13,000 at 1X and 5,000 at 2X: 13 to 10.
    expect(amounts(split(10_000, { KO: 0.3, "TECH.ST": 0.5 }, { zones: { "TECH.ST": "2X" } }))).toEqual({ KO: 5652, "TECH.ST": 4347, left: 1 });
    expect(amounts(split(10_000, { KO: 0.3, "TECH.ST": 0.5 }, { zones: { KO: "LIGHT_TRIM" } }))).toEqual({ KO: 0, "TECH.ST": 5000, left: 5000 });
  });

  it("stops a holding at its target, and gives the rest to the others", () => {
    // Of 120,000: KO is short 16,000 and the fund 10,000 at 2X, so the fund is full when KO has 8,000. KO gets the last 2,000.
    const result = split(20_000, { KO: 0.3, "TECH.ST": 0.5, "VOLV-B.ST": 0.2 }, { zones: { "TECH.ST": "2X" } });
    expect(amounts(result)).toEqual({ KO: 10_000, "TECH.ST": 10_000, "VOLV-B.ST": 0, left: 0 });
    expect(result.lines.map(({ symbol, stop, short }) => [symbol, stop, Math.round(short)])).toEqual([["KO", undefined, 16_000], ["TECH.ST", { by: "target" }, 10_000], ["VOLV-B.ST", undefined, 0]]);
  });

  it("stops at a currency's limit, and at a sector's, counting a fund by what it holds", () => {
    // Dollars may be 22,000 of 110,000, and are 20,000.
    const dollars = split(10_000, { KO: 0.3, "TECH.ST": 0.5 }, { limits: { currencies: { USD: 0.2 } } });
    expect(amounts(dollars)).toEqual({ KO: 2000, "TECH.ST": 5000, left: 3000 });
    expect(dollars.lines.find(({ symbol }) => symbol === "KO")?.stop).toEqual({ by: "limit", name: "USD" });
    // Technology may be 41,800 and is 40,000: 1,800 more, which is 2,250 of a fund that's 80% technology.
    const technology = split(10_000, { KO: 0.3, "TECH.ST": 0.5 }, { limits: { sectors: { Technology: 0.38 } } });
    expect(amounts(technology)).toEqual({ KO: 7750, "TECH.ST": 2250, left: 0 });
  });

  it("puts nothing in a sector over its limit, but lets in a fund with less of it than the limit", () => {
    const result = split(10_000, { "TECH.ST": 0.6, "WORLD.ST": 0.04 }, { limits: { sectors: { Technology: 0.3 } } });
    expect(amounts(result)).toEqual({ "WORLD.ST": 4400, "TECH.ST": 0, left: 5600 });
    expect(result.lines[1].stop).toEqual({ by: "limit", name: "Technology" });
  });

  it("leaves it all as cash when every holding is at its target or in a trim zone", () => {
    expect(amounts(split(1000, { KO: 0.1, "TECH.ST": 0.5 }, { zones: { "TECH.ST": "STRONG_TRIM" } }))).toEqual({ KO: 0, "TECH.ST": 0, left: 1000 });
    expect(split(1000, {})).toEqual({ lines: [], left: 1000 });
  });

  it("counts a holding DCA can't grade as 1X, and says so", () => {
    const valued = valuePortfolio(portfolio({ KO: 0.3 }), QUOTES, RATES, new Date());
    expect(splitMoney(1000, valued, MAKEUPS, undefined, new Map()).lines[0]).toMatchObject({ zone: "1X", graded: false, amount: 1000 });
  });

  it("keeps to the rules whatever the numbers", () => {
    // A small generator with a fixed seed, so a failure can be run again.
    let seed = 7;
    const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
    const zones: Grade["zone"][] = ["4X", "3X", "2X", "1X", "LIGHT_TRIM", "STRONG_TRIM"];
    for (let i = 0; i < 500; i++) {
      const shares = HOLDINGS.map(() => 0.1 + random());
      const whole = shares.reduce((a, b) => a + b);
      const mine: Portfolio = { ...portfolio({}), holdings: HOLDINGS.map(({ symbol }, k) => ({ symbol, shares: 1 + 1000 * random(), target: shares[k] / whole })) };
      const rules: Rules = { margin: 0.02, sectors: { Technology: random(), Industrials: random() }, currencies: { USD: random() } };
      const valued = valuePortfolio(mine, QUOTES, RATES, new Date());
      const money = 1 + 1e6 * random() ** 3;
      const { lines, left } = splitMoney(money, valued, MAKEUPS, rules, new Map(HOLDINGS.map(({ symbol }) => [symbol, grade(zones[Math.floor(6 * random())])])));

      expect(lines.reduce((sum, { amount }) => sum + amount, 0) + left).toBeCloseTo(money, 6);
      expect(left).toBeGreaterThanOrEqual(-1e-6);
      for (const { short, amount, zone } of lines) {
        expect(amount).toBeLessThanOrEqual(short + 0.01);
        if (zone.endsWith("TRIM")) expect(amount).toBe(0);
      }
      const bought = new Map(lines.map(({ symbol, shares: more }) => [symbol, more]));
      const after = valuePortfolio({ ...mine, holdings: mine.holdings.map((each) => ({ ...each, shares: each.shares + bought.get(each.symbol)! })), cash: [{ currency: "SEK", amount: 5000 + left }] }, QUOTES, RATES, new Date());
      const [was, is] = [exposure(valued, MAKEUPS), exposure(after, MAKEUPS)];
      const share = (slices: typeof is.sectors, name: string) => slices.find((each) => each.name === name)?.weight ?? 0;
      for (const [kind, limits] of [["sectors", rules.sectors], ["currencies", rules.currencies]] as const) {
        for (const [name, limit] of Object.entries(limits)) expect(share(is[kind], name)).toBeLessThanOrEqual(Math.max(limit, share(was[kind], name)) + 1e-6);
      }
    }
  });
});
