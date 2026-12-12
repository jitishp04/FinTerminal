import { describe, expect, it } from "vitest";
import { symbolsFrom } from "./brief-cloud.mjs";

describe("symbolsFrom", () => {
  it("splits WATCHLIST at commas, spaces or lines, however they're mixed", () => {
    expect(symbolsFrom("AAPL, KO,VOLV-B.ST  EURUSD=X\n^OMX,\n")).toEqual(["AAPL", "KO", "VOLV-B.ST", "EURUSD=X", "^OMX"]);
  });

  it("finds none when it's empty or unset", () => {
    expect(symbolsFrom(undefined)).toEqual([]);
    expect(symbolsFrom(" , ")).toEqual([]);
  });
});
