import { beforeEach, expect, it, vi } from "vitest";
import { myCompanies } from "./myCompanies";

const read = vi.hoisted(() => ({ portfolio: vi.fn(), watchlist: vi.fn(), quotes: vi.fn() }));
vi.mock("./portfolioFile", () => ({ readPortfolio: read.portfolio }));
vi.mock("./watchlistFile", () => ({ readWatchlist: read.watchlist }));
vi.mock("./providers/quotes", () => ({ quotes: read.quotes }));

const holding = (symbol: string, own?: object) => ({ symbol, shares: 1, ...(own && { own }) });

beforeEach(() => {
  read.portfolio.mockReset().mockResolvedValue({ holdings: [holding("KO"), holding("PEP")] });
  read.watchlist.mockReset().mockResolvedValue({ symbols: ["MCD", "KO"], saved: true });
  read.quotes.mockReset().mockImplementation(async (symbols: string[]) => symbols.map((symbol) => ({ symbol, name: `${symbol} Inc.`, exchange: "NYSE", price: 1, type: "EQUITY" })));
});

it("lists what you own, then what you watch, once each", async () => {
  expect(await myCompanies()).toEqual(["KO", "PEP", "MCD"].map((symbol) => ({ symbol, name: `${symbol} Inc.`, exchange: "NYSE" })));
});

it("leaves out a holding Yahoo doesn't have", async () => {
  read.portfolio.mockResolvedValue({ holdings: [holding("MADE-UP", { name: "Made-up Fund", price: 1, currency: "SEK", date: "2026-12-01" })] });
  expect((await myCompanies()).map(({ symbol }) => symbol)).toEqual(["MCD", "KO"]);
});

it("still has the symbols while Yahoo is down", async () => {
  read.quotes.mockRejectedValue(new Error("down"));
  expect(await myCompanies()).toEqual([{ symbol: "KO" }, { symbol: "PEP" }, { symbol: "MCD" }]);
});

it("asks for a long list in batches", async () => {
  read.watchlist.mockResolvedValue({ symbols: Array.from({ length: 50 }, (_, i) => `W${i}`), saved: true });
  expect(await myCompanies()).toHaveLength(52);
  expect(read.quotes.mock.calls.map(([symbols]) => symbols.length)).toEqual([50, 2]);
});
