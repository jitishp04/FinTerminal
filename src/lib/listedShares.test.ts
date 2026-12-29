import { describe, expect, it } from "vitest";
import { parseLargeUs, parseStockholm } from "./listedShares";

// Trimmed from live answers on 29 Dec 2026.
const us = (symbol: string, name: string, marketCap = "9000000000.00") => ({ symbol, name, lastsale: "$90.00", volume: "900000", marketCap });

describe("parseLargeUs", () => {
  const read = (...rows: object[]) => parseLargeUs({ data: { rows } });

  it("keeps the shares of companies worth over 5 billion dollars, as Yahoo writes them", () => {
    expect(read(us("GRMN", "Garmin Ltd. Common Stock (Switzerland)"), us("HEI/A", "Heico Corporation"), us("TINY", "Tiny Inc. Common Stock", "4999999999.00"), us("NONE", "None Inc. Common Stock", ""))).toEqual(["GRMN", "HEI-A"]);
  });

  it("leaves out what isn't a share of the company", () => {
    const names = ["Heico Corporation Warrant", "AGNC Investment Corp. Depositary Shares Each Representing a 1/1000th Interest", "Duke Energy Corporation 5.625% Junior Subordinated Debentures", "Cheniere Energy Partners LP Common Units", "Big Acquisition Corp. Class A Ordinary Shares"];
    expect(read(...names.map((name, i) => us(`X${i}`, name)), us("BAC^B", "Bank of America Corporation"))).toEqual([]);
  });

  it("keeps a foreign company's, whose name says what each stands for", () => {
    expect(read(us("BABA", "Alibaba Group Holding Limited American Depositary Shares each representing eight Ordinary share"))).toEqual(["BABA"]);
  });

  it("reads nothing from another shape", () => {
    expect([parseLargeUs(null), parseLargeUs({ data: null }), parseLargeUs({ data: { rows: [{}] } })]).toEqual([[], [], []]);
  });
});

describe("parseStockholm", () => {
  it("writes each share as Yahoo does", () => {
    const rows = ["ATCO A", "ABB", "ALIV SDB", " VOLV B"].map((symbol) => ({ symbol, fullName: symbol, currency: "SEK", turnover: "69,050,257" }));
    expect(parseStockholm({ data: { instrumentListing: { rows } } })).toEqual(["ATCO-A.ST", "ABB.ST", "ALIV-SDB.ST", "VOLV-B.ST"]);
    expect([parseStockholm(null), parseStockholm({ data: {} })]).toEqual([[], []]);
  });
});
