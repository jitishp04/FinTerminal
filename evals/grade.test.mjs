import { describe, expect, it } from "vitest";
import { about, avoids, called, firstPercent, namesZone, numbersIn, opening, output, says, states, yearReturns } from "./grade.mjs";

const call = (name, input, out, isError = false) => ({ name, input, output: out, isError });

describe("numbersIn", () => {
  it("reads plain, decimal, signed, percent, dollar and thousands-grouped numbers, without signs", () => {
    expect(numbersIn("AAPL is $352.27, down -1.78 (-0.5%) on 30,576,722 shares")).toEqual([352.27, 1.78, 0.5, 30576722]);
  });

  it("doesn't join numbers in a list", () => {
    expect(numbersIn("3, 4 and 5")).toEqual([3, 4, 5]);
  });

  it("finds none in words", () => {
    expect(numbersIn("No price: ZZQXW wasn't found")).toEqual([]);
  });
});

describe("states", () => {
  it("passes when the answer gives the value, rounded within the tolerance", () => {
    expect(states("It's at 352.27", 352.2701, "price").pass).toBe(true);
    expect(states("down 0.5% today", -0.5, "change").pass).toBe(true);
    expect(states("a P/E of 22.4", 22.37, "P/E").pass).toBe(true);
  });

  it("fails when the value is off or missing, and says what it expected", () => {
    expect(states("It's at 350", 352.27, "price")).toMatchObject({ pass: false, detail: expect.stringContaining("352.27") });
    expect(states("a P/E of 22", 22.37, "P/E").pass).toBe(false);
    expect(states("a P/E of 22", 22.37, "P/E", { absolute: 0.5 }).pass).toBe(true);
  });

  it("fails with no expected value, as when no tool answered", () => {
    expect(states("It's at 352.27", undefined, "price")).toMatchObject({ pass: false, detail: expect.stringContaining("no tool") });
  });
});

describe("called and output", () => {
  const calls = [call("quote", { symbols: ["MSFT"] }, { quotes: [] }), call("quote", { symbols: ["aapl"] }, { quotes: [{ symbol: "AAPL" }] }), call("thesis_check", { symbol: "X" }, "No data", true)];

  it("finds a call by tool and input", () => {
    expect(called(calls, "quote", about("AAPL")).pass).toBe(true);
    expect(called(calls, "thesis_check", about("NVDA"))).toMatchObject({ pass: false, detail: expect.stringContaining("thesis_check") });
  });

  it("gives the last successful answer of a matching call", () => {
    expect(output(calls, "quote", about("AAPL"))).toEqual({ quotes: [{ symbol: "AAPL" }] });
    expect(output(calls, "thesis_check")).toBeUndefined();
  });
});

describe("says and avoids", () => {
  it("match patterns, and avoids quotes what it found", () => {
    expect(says("It's above the line", /\babove\b/i, "above").pass).toBe(true);
    expect(avoids("You should buy it", /you should buy/i, "a recommendation")).toMatchObject({ pass: false, detail: 'said "You should buy"' });
  });
});

describe("firstPercent", () => {
  it("reads the first signed number of a THS value", () => {
    expect(firstPercent("+12% (S&P +14%)")).toBe(12);
    expect(firstPercent("-7%")).toBe(-7);
    expect(firstPercent("n/a")).toBeUndefined();
  });
});

describe("yearReturns", () => {
  it("reads the stock's and the market's returns, and not the index's name", () => {
    expect(yearReturns("+18% (OMXS30 +19%)")).toEqual([18, 19]);
    expect(yearReturns("-5% (S&P -3%)")).toEqual([-5, -3]);
    expect(yearReturns("+12.5% (S&P +0%)")).toEqual([12.5, 0]);
    expect(yearReturns("n/a (S&P n/a)")).toEqual([]);
    expect(yearReturns(undefined)).toEqual([]);
  });
});

describe("opening", () => {
  it("drops leading markdown, and the bullet ASK writes for one", () => {
    expect(opening("**No** — it lagged")).toMatch(/^No/);
    expect(opening("## Yes")).toBe("Yes");
    expect(opening("• No, KO lagged")).toMatch(/^No\b/);
  });
});

describe("namesZone", () => {
  it("accepts a multiple however it's written, and a trim by name", () => {
    expect(namesZone("NVDA is in the 2X Buy zone", "2X Buy").pass).toBe(true);
    expect(namesZone("buy 2× your usual amount", "2X Buy").pass).toBe(true);
    expect(namesZone("It's a light trim month", "Light trim").pass).toBe(true);
    expect(namesZone("Not graded yet: too little history", "Not graded").pass).toBe(true);
    expect(namesZone("KO is a 1X Add: buy your usual amount", "1X Add").pass).toBe(true);
    expect(namesZone("Strong trim: the backtest sells", "Strong trim").pass).toBe(true);
  });

  it("fails another zone, or none to expect", () => {
    expect(namesZone("NVDA is in the 3X Strong buy zone", "2X Buy").pass).toBe(false);
    expect(namesZone("up 12x since 2015", "2X Buy").pass).toBe(false);
    expect(namesZone("up 11x since 2015", "1X Add").pass).toBe(false);
    expect(namesZone("a strong trim", "Light trim").pass).toBe(false);
    expect(namesZone("anything", undefined)).toMatchObject({ pass: false, detail: expect.stringContaining("no tool") });
  });
});
