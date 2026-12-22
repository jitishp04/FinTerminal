import { describe, expect, it } from "vitest";
import { peLine, reportLine } from "./inShort";

describe("peLine", () => {
  it("goes by next year's expected profit, and gives the last 12 months' beside it", () => {
    expect(peLine({ forwardPE: 21.44, peRatio: 27.06 })).toEqual({
      label: "P/E, next year",
      value: "21.4",
      why: "The price against next year's expected profit. On the last 12 months' profit: 27.1.",
    });
    expect(peLine({ forwardPE: 21.44 }).why).toBe("The price against next year's expected profit.");
  });

  it("says when a loss is expected, rather than give a negative one", () => {
    expect(peLine({ forwardPE: -12, peRatio: 30 })).toMatchObject({ value: "None", why: "Analysts expect a loss." });
  });

  it("falls back to the last 12 months', which is all a fund has", () => {
    expect(peLine({ peRatio: 25.9 })).toMatchObject({ label: "P/E", value: "25.9" });
  });

  it("says when there's neither", () => {
    expect(peLine({})).toMatchObject({ value: "n/a" });
  });
});

describe("reportLine", () => {
  const now = new Date(2026, 11, 22, 23, 30);
  const at = (day: number, estimate = false) => ({ symbol: "KO", time: new Date(2026, 11, day, 14).getTime() / 1000, estimate });

  it("counts calendar days, whatever the time of day", () => {
    expect(reportLine(at(22), now).why).toMatch(/^Today\./);
    expect(reportLine(at(23), now).why).toMatch(/^Tomorrow\./);
    expect(reportLine(at(31), now)).toEqual({ label: "Next report", value: "Dec 31", why: "In 9 days. The company has set the date." });
  });

  it("says when it's Yahoo's estimate", () => {
    expect(reportLine(at(31, true), now).why).toBe("In 9 days. It's Yahoo's estimate, and can move.");
  });

  it("has no date when Yahoo has none, or still has the last one", () => {
    expect(reportLine(undefined, now)).toMatchObject({ value: "n/a" });
    expect(reportLine(at(21), now)).toMatchObject({ value: "n/a" });
  });
});
