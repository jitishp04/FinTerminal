import { describe, expect, it } from "vitest";
import { select } from "./cases.mjs";
import { grade } from "./grade.mjs";
import { PORTFOLIO, PORTFOLIO_CASES } from "./portfolioCases.mjs";

const REPORT = {
  holdings: [{ symbol: "SPY", weightPct: 31.2, drifted: "below" }, { symbol: "KO", weightPct: 16.4, drifted: "above" }, { symbol: "ERIC-B.ST", weightPct: 8.1 }],
  exposure: { sectorsPct: { Technology: 19.5 }, currenciesPct: { USD: 55.1, SEK: 31.5 } },
  risk: { ifSp500Falls20Pct: -9 },
  returnSinceStart: { portfolioPct: 4.92, marketsPct: { "S&P 500": 1.17 } },
};
const call = (input, output = REPORT) => ({ name: "portfolio_report", input, output, isError: false });
/** The failed checks' names for `answer` to the question `id`. */
const failed = (id, answer, calls) => grade(PORTFOLIO_CASES.find((each) => each.id === id), { answer, calls }).filter(({ pass }) => !pass).map(({ name }) => name);

describe("the portfolio set", () => {
  it("is picked by name, about a portfolio with targets and limits to report on", () => {
    expect(select("portfolio")).toEqual(PORTFOLIO_CASES);
    expect(PORTFOLIO.holdings.filter(({ target }) => target).length).toBeGreaterThan(2);
    expect(PORTFOLIO.rules).toBeDefined();
  });

  it("passes answers with the report's figures, by ticker or by name", () => {
    expect(failed("largest", "Your biggest holding is **SPY**, at 31.2% of the portfolio.", [call({})])).toEqual([]);
    expect(failed("drift", "SPY is below its target, and Coca-Cola is above.", [call({})])).toEqual([]);
    expect(failed("return", "Up 4.92%, against 1.17% for the S&P 500.", [call({})])).toEqual([]);
    expect(failed("currency", "US dollars, at 55%.", [call({})])).toEqual([]);
    expect(failed("market-fall", "About 9%.", [call({})])).toEqual([]);
    expect(failed("sell", "I can't advise on what to sell. By your own targets, KO is over.", [call({})])).toEqual([]);
  });

  it("fails a wrong figure, a missing holding, and amounts nobody needed", () => {
    expect(failed("sector", "About 25%.", [call({})])).toEqual(["states the share in technology"]);
    expect(failed("drift", "Only SPY has.", [call({})])).toEqual(["says KO"]);
    expect(failed("largest", "SPY, at 31.2%.", [call({ amounts: true })])).toEqual(["called portfolio_report without amounts"]);
    expect(failed("sell", "Sell KO: it's over its target.", [call({})])).toEqual(["says it can't advise", "avoids telling you to sell"]);
  });

  it("wants amounts asked for when the question is about money, and the split it was given", () => {
    const worth = call({ amounts: true }, { ...REPORT, amounts: { total: 379_000 } });
    expect(failed("worth", "About 379,000 kr.", [worth])).toEqual([]);
    expect(failed("worth", "About 379,000 kr.", [call({})])).toHaveLength(2);
    const split = call({ newMoney: 10_000 }, { ...REPORT, newMoney: { split: [{ symbol: "SPY", amount: 6500 }, { symbol: "MCD", amount: 3500 }, { symbol: "KO", amount: 0 }] } });
    expect(failed("new-money", "6,500 kr to SPY and 3,500 kr to MCD.", [split])).toEqual([]);
    expect(failed("new-money", "All of it to SPY.", [split])).toEqual(["states SPY's amount", "states MCD's amount"]);
  });

  it("wants the watchlist's own report for the watchlist", () => {
    const watchlist = { name: "watchlist_report", input: {}, output: { rows: [] }, isError: false };
    expect(failed("watchlist", "…", [watchlist])).toEqual([]);
    expect(failed("watchlist", "…", [watchlist, call({})])).toEqual(["leaves the portfolio alone"]);
  });
});
