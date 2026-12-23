import { describe, expect, it } from "vitest";
import { marketsInShort } from "./marketsToday";
import { WORLD_INDICES } from "./monitors";
import type { Quote } from "./types";

const now = new Date(2026, 11, 23, 13);
const today = new Date(2026, 11, 23, 11).getTime() / 1000;
const yesterday = new Date(2026, 11, 22, 22).getTime() / 1000;

const [, europe, asia] = WORLD_INDICES.map(({ items }) => items.map(({ symbol }) => symbol));
/** Quotes with only what the sentence reads. */
const quotes = (moves: Record<string, number | undefined>, time = today) => Object.entries(moves).map(([symbol, changePercent]): [string, Quote] => [symbol, { symbol, name: symbol, price: 100, changePercent, time } as Quote]);
const all = (symbols: string[], move: number) => Object.fromEntries(symbols.map((symbol) => [symbol, move]));

describe("marketsInShort", () => {
  it("says how each region is doing, and which US sector moved furthest the same way", () => {
    const given = new Map([...quotes({ "^GSPC": -0.42, XLK: -1.6, XLE: 2.5, XLF: -0.3 }), ...quotes(all(europe, 1)), ...quotes({ ...all(asia, 1), [asia[0]]: -1, [asia[1]]: 0 })]);
    expect(marketsInShort(given, now)).toBe(`US shares are down 0.42%, led by Technology (-1.60%). Europe is up. Asia-Pacific is mixed, with ${asia.length - 2} of ${asia.length} indices up.`);
  });

  it("names the day of a market that hasn't opened yet today", () => {
    const given = new Map([...quotes({ "^GSPC": 0.5, XLE: 0.9, XLK: -2 }, yesterday), ...quotes(all(europe, -1))]);
    expect(marketsInShort(given, now)).toBe("US shares were up 0.50% on 22 Dec, led by Energy (+0.90%). Europe is down.");
  });

  it("calls no move flat, and names no sector that went the other way", () => {
    expect(marketsInShort(new Map(quotes({ "^GSPC": 0.001, XLK: 1 })), now)).toBe("US shares are flat.");
    expect(marketsInShort(new Map(quotes({ "^GSPC": 0.4, XLK: -1 })), now)).toBe("US shares are up 0.40%.");
  });

  it("leaves out what has no price", () => {
    expect(marketsInShort(new Map(), now)).toBe("");
    expect(marketsInShort(new Map(quotes({ "^GSPC": undefined, [europe[0]]: 1, [europe[1]]: undefined })), now)).toBe("Europe is up.");
  });
});
