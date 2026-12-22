import { describe, expect, it } from "vitest";
import type { Holding, Portfolio } from "./portfolio";
import { type Choice, doubt, type ImportFile, type Listing, planImport, readExport } from "./portfolioImport";

// A made-up file, with the columns of a real one.
const HEAD = "Namn;Kortnamn;Volym;Marknadsvärde;GAV (SEK);GAV;Valuta;Land;ISIN;Marknad;Typ";
const KO = "Coca-Cola;KO;10;9750,50;634,20;60,40;USD;US;US1912161007;XNYS;STOCK";
const VOLVO = "Volvo B;VOLV B;20;6908,00;261,50;261,50;SEK;SE;SE0000115446;XSTO;STOCK";
const FUND = "Påhittad Räntefond Å;Påhittad Räntefond Å;106,905;1 069,05;9,50;9,50;SEK;SE;SE0001234567;FUND;FUND";
const file = (...rows: string[]) => new TextEncoder().encode(`﻿${[HEAD, ...rows].join("\r\n")}\r\n`);
const errorOf = (bytes: Uint8Array) => {
  const result = readExport(bytes);
  return result.ok ? undefined : result.error;
};

describe("readExport", () => {
  it("reads semicolons, decimal commas, a byte order mark and Swedish letters", () => {
    expect(readExport(file(KO, VOLVO, FUND))).toEqual({
      ok: true,
      currency: "SEK",
      rows: [
        { isin: "US1912161007", name: "Coca-Cola", ticker: "KO", market: "XNYS", currency: "USD", shares: 10, price: 975.05, cost: 60.4, paid: 634.2 },
        { isin: "SE0000115446", name: "Volvo B", ticker: "VOLV B", market: "XSTO", currency: "SEK", shares: 20, price: 345.4, cost: 261.5, paid: 261.5 },
        // Three decimals after a comma are decimals: not 106,905 shares.
        { isin: "SE0001234567", name: "Påhittad Räntefond Å", ticker: "Påhittad Räntefond Å", market: "FUND", currency: "SEK", shares: 106.905, price: expect.closeTo(10), cost: 9.5, paid: 9.5 },
      ],
    });
  });

  it("reads the older Windows encoding too", () => {
    const text = [HEAD, FUND].join("\n");
    const result = readExport(Uint8Array.from(text, (letter) => letter.charCodeAt(0)));
    expect(result.ok && result.rows[0].name).toBe("Påhittad Räntefond Å");
  });

  it("finds the columns by name, whatever their order, and the currency in the heading", () => {
    const moved = new TextEncoder().encode("ISIN;GAV (EUR);GAV;Valuta;Marknad;Kortnamn;Namn;Marknadsvärde;Volym\nUS1912161007;55;60,4;USD;XNYS;KO;Coca-Cola;900;10");
    expect(readExport(moved)).toMatchObject({ ok: true, currency: "EUR", rows: [{ isin: "US1912161007", shares: 10, price: 90, cost: 60.4, paid: 55 }] });
  });

  it("adds up a share held in two accounts, at the average of what was paid", () => {
    const result = readExport(file(KO, "Coca-Cola;KO;30;29250,00;700,00;70,00;USD;US;US1912161007;XNYS;STOCK"));
    expect(result.ok && result.rows).toEqual([{ isin: "US1912161007", name: "Coca-Cola", ticker: "KO", market: "XNYS", currency: "USD", shares: 40, price: expect.closeTo(975.0125), cost: expect.closeTo(67.6), paid: expect.closeTo(683.55) }]);
  });

  it("leaves out an average cost of nothing, as for a gift, and one that only one of two accounts has", () => {
    const gift = "Coca-Cola;KO;10;9750,50;0,00;;USD;US;US1912161007;XNYS;STOCK";
    for (const bytes of [file(gift), file(KO, gift), file(gift, KO)]) {
      const result = readExport(bytes);
      expect(result.ok && result.rows[0]).not.toHaveProperty("cost");
      expect(result.ok && result.rows[0]).not.toHaveProperty("paid");
    }
  });

  it("refuses a file without the columns it needs, naming them", () => {
    expect(errorOf(new TextEncoder().encode("Datum;Belopp;ISIN\n2026-12-22;5;x"))).toBe(
      "This file doesn't have the columns PORT reads. Missing from its first line: Namn, Kortnamn, Volym, Marknadsvärde, GAV, Valuta, Marknad, GAV (SEK).",
    );
    expect(errorOf(new TextEncoder().encode(""))).toContain("Missing from its first line");
  });

  it("names the line that's wrong", () => {
    expect(errorOf(file())).toBe("This file has no positions in it.");
    expect(errorOf(file(KO, "Volvo B;VOLV B;20"))).toBe("Line 3 has 3 columns, and the first line has 11.");
    expect(errorOf(file(VOLVO.replace("SE0000115446", "")))).toBe("Line 2 (Volvo B) has no ISIN.");
    expect(errorOf(file(VOLVO.replace(";20;", ";-20;")))).toBe("Line 2 (Volvo B): Volym should be a number above 0.");
    expect(errorOf(file(VOLVO.replace("6908,00", "x")))).toBe("Line 2 (Volvo B): Marknadsvärde should be a number above 0.");
    expect(errorOf(file(VOLVO.replace("261,50;SEK", "x;SEK")))).toBe("Line 2 (Volvo B): GAV should be a number.");
  });
});

const listing = (symbol: string, currency: string, price?: number): Listing => ({ symbol, name: symbol, currency, ...(price !== undefined && { price }) });

describe("doubt", () => {
  it("accepts the same currency at about the same price, pence as pounds", () => {
    expect(doubt({ currency: "USD", price: 975 }, listing("KO", "USD", 1100))).toBeUndefined();
    expect(doubt({ currency: "GBP", price: 17 }, listing("VOD.L", "GBp", 17))).toBeUndefined();
  });

  it("says what doesn't fit", () => {
    expect(doubt({ currency: "EUR", price: 975 }, listing("KO", "USD", 975))).toBe("It trades in USD, and the file says EUR.");
    expect(doubt({ currency: "USD", price: 975 }, listing("KO", "USD", 97.5))).toBe("Its price is far from the file's.");
    expect(doubt({ currency: "USD", price: 975 }, listing("KO", "USD"))).toBe("Its price is far from the file's.");
  });
});

describe("planImport", () => {
  const read = readExport(file(KO, VOLVO, FUND)) as { ok: true } & ImportFile;
  const DAY = "2026-12-22";
  const paid = (cost: number) => ({ currency: "SEK", cost });
  const CHOICES = new Map<string, Choice>([["US1912161007", listing("KO", "USD", 975)], ["SE0000115446", listing("VOLV-B.ST", "SEK", 345)], ["SE0001234567", "own"]]);
  const IMPORTED: Holding[] = [
    { symbol: "KO", shares: 10, cost: 60.4, paid: paid(634.2), isin: "US1912161007" },
    { symbol: "VOLV-B.ST", shares: 20, cost: 261.5, paid: paid(261.5), isin: "SE0000115446" },
    { symbol: "SE0001234567", shares: 106.905, paid: paid(9.5), isin: "SE0001234567", own: { name: "Påhittad Räntefond Å", price: read.rows[2].price, currency: "SEK", date: DAY } },
  ];
  const plan = (portfolio: Portfolio, { choices = CHOICES, keepGone = false }: { choices?: Map<string, Choice>; keepGone?: boolean } = {}) => {
    const result = planImport(portfolio, read, choices, keepGone, DAY);
    if (!result.ok) throw new Error(result.error);
    return result.plan;
  };
  const cash = [{ currency: "SEK", amount: 500 }];

  it("adds everything to an empty portfolio, and leaves its cash", () => {
    const { changes, gone, portfolio } = plan({ base: "SEK", holdings: [], cash });
    expect(changes.map(({ kind }) => kind)).toEqual(["new", "new", "new"]);
    expect(gone).toEqual([]);
    expect(portfolio).toEqual({ base: "SEK", holdings: IMPORTED, cash });
  });

  it("changes nothing the second time", () => {
    const { changes, portfolio } = plan({ base: "SEK", holdings: IMPORTED, cash });
    expect(changes.map(({ kind }) => kind)).toEqual(["same", "same", "same"]);
    expect(portfolio.holdings).toEqual(IMPORTED);
  });

  it("changes a holding typed by hand in its place, and removes what's gone unless it's kept", () => {
    const before: Portfolio = { base: "SEK", holdings: [{ symbol: "PEP", shares: 3 }, { symbol: "KO", shares: 5 }], cash };
    const { changes, gone, portfolio } = plan(before);
    expect(changes.map(({ kind }) => kind)).toEqual(["changed", "new", "new"]);
    expect(changes[0].before).toEqual({ symbol: "KO", shares: 5 });
    expect(gone).toEqual([{ symbol: "PEP", shares: 3 }]);
    expect(portfolio.holdings).toEqual(IMPORTED);
    expect(plan(before, { keepGone: true }).portfolio.holdings).toEqual([{ symbol: "PEP", shares: 3 }, ...IMPORTED]);
  });

  it("keeps your targets and limits, which aren't in the file", () => {
    const rules = { margin: 0.01, sectors: { Energy: 0.1 }, currencies: {} };
    const before: Portfolio = { base: "SEK", holdings: [{ ...IMPORTED[0], target: 0.4 }, { symbol: "VOLV-B.ST", shares: 1, target: 0.2 }], cash, rules };
    const { changes, portfolio } = plan(before);
    expect(changes.map(({ kind }) => kind)).toEqual(["same", "changed", "new"]);
    expect(portfolio.holdings.map(({ target }) => target)).toEqual([0.4, 0.2, undefined]);
    expect(portfolio.rules).toEqual(rules);
  });

  it("knows a holding by its ISIN, so another choice of symbol replaces it", () => {
    const { changes, gone, portfolio } = plan({ base: "SEK", holdings: IMPORTED, cash }, { choices: new Map(CHOICES).set("SE0000115446", listing("VOLVF", "USD", 345)) });
    expect(changes[1].kind).toBe("changed");
    expect(gone).toEqual([]);
    // Its cost in kronor still holds, but the one in its old currency doesn't.
    expect(portfolio.holdings[1]).toEqual({ symbol: "VOLVF", shares: 20, paid: paid(261.5), isin: "SE0000115446" });
  });

  it("writes a cost in pounds as pence for a listing in pence", () => {
    const pounds = readExport(file("Vodafone;VOD;100;1700,00;12,90;0,982;GBP;GB;GB00BH4HKS39;XLON;STOCK")) as { ok: true } & ImportFile;
    const result = planImport({ base: "SEK", holdings: [], cash: [] }, pounds, new Map([["GB00BH4HKS39", listing("VOD.L", "GBp", 17)]]), false, DAY);
    expect(result.ok && result.plan.portfolio.holdings[0].cost).toBeCloseTo(98.2);
  });

  it("leaves out a row with no choice yet, without calling its saved holding gone", () => {
    const { changes, gone } = plan({ base: "SEK", holdings: IMPORTED, cash }, { choices: new Map([...CHOICES].slice(0, 1)) });
    expect(changes).toHaveLength(1);
    expect(gone).toEqual([]);
  });

  it("refuses the same symbol for two rows", () => {
    const result = planImport({ base: "SEK", holdings: [], cash: [] }, read, new Map(CHOICES).set("SE0000115446", listing("KO", "USD", 975)), false, DAY);
    expect(result).toEqual({ ok: false, error: "Coca-Cola and Volvo B are both KO. Change one of them." });
  });
});
