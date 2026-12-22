import { describe, expect, it } from "vitest";
import { briefStart, hasOwnReturn, homeMarkets, isRecentBrief, movedToday, reportsAhead } from "./home";
import { weekdays } from "./performance";
import { valuePortfolio } from "./portfolio";

describe("hasOwnReturn", () => {
  it("takes 20 weekdays after the first one saved", () => {
    expect(hasOwnReturn({ dates: weekdays("2026-11-02", "2026-11-27") })).toBe(false);
    expect(hasOwnReturn({ dates: weekdays("2026-11-02", "2026-11-30") })).toBe(true);
  });
});

describe("homeMarkets", () => {
  it("has the dollar in your own currency, or the euro when that's the dollar", () => {
    expect(homeMarkets("SEK")).toContainEqual({ symbol: "USDSEK=X", name: "Dollar in SEK" });
    expect(homeMarkets("USD")).toContainEqual({ symbol: "EURUSD=X", name: "Euro in USD" });
  });
});

describe("movedToday", () => {
  it("has the largest moves first, up or down, and leaves out what didn't move", () => {
    const now = new Date(2026, 11, 23, 17);
    const time = now.getTime() / 1000;
    const quote = (symbol: string, price: number, previousClose: number, at = time) => [symbol, { symbol, name: `${symbol} Inc.`, type: "EQUITY", currency: "SEK", price, previousClose, time: at }] as const;
    const quotes = new Map([quote("UP", 110, 100), quote("DOWN", 50, 80), quote("LITTLE", 101, 100), quote("STILL", 100, 100), quote("SHUT", 90, 100, time - 86_400)]);
    const holdings = ["UP", "DOWN", "LITTLE", "STILL", "SHUT", "GONE"].map((symbol) => ({ symbol, shares: 1 }));
    const valued = valuePortfolio({ base: "SEK", holdings, cash: [] }, quotes, new Map(), now);
    expect(movedToday(valued, 6)).toEqual([
      { symbol: "DOWN", name: "DOWN Inc.", today: -30 },
      { symbol: "UP", name: "UP Inc.", today: 10 },
      { symbol: "LITTLE", name: "LITTLE Inc.", today: 1 },
    ]);
    expect(movedToday(valued, 1)).toHaveLength(1);
  });
});

describe("reportsAhead", () => {
  const report = (symbol: string, month: number, day: number) => ({ symbol, time: new Date(2026, month - 1, day, 14).getTime() / 1000, estimate: true });

  it("has the soonest first, today's included and past ones left out", () => {
    const reports = [report("LATER", 12, 30), report("PAST", 12, 22), report("TODAY", 12, 23), report("SOON", 12, 28)];
    const ahead = (most: number) => reportsAhead(reports, new Date(2026, 11, 23, 18), most).map(({ symbol }) => symbol);
    expect(ahead(6)).toEqual(["TODAY", "SOON", "LATER"]);
    expect(ahead(2)).toEqual(["TODAY", "SOON"]);
  });
});

describe("isRecentBrief", () => {
  it.each([
    ["2026-12-23", 23, true],
    ["2026-12-22", 23, true],
    ["2026-12-21", 23, false],
    // Friday's, over the weekend and on Monday.
    ["2026-12-18", 20, true],
    ["2026-12-18", 21, true],
    ["2026-12-17", 21, false],
  ])("takes the brief of %s on the %ith: %s", (date, day, recent) => {
    expect(isRecentBrief(date, new Date(2026, 11, day, 9))).toBe(recent);
  });
});

describe("briefStart", () => {
  const changes = ["**KO**\n- DCA zone changed from Light trim to 1X Add.", "**JPM**\n- Trend changed from Uptrend to Mixed.\n- Close moved below its 40-week line.", "**WMT**\n- Earnings on 2026-12-29, an estimate."];
  const brief = (parts: string[], top = "") => `${top}# Brief for 2026-12-23\n\n| Symbol | Close |\n|---|---|\n| KO | 94.18 USD |\n\n## Changes since 2026-12-22\n\n${parts.join("\n\n")}\n\n---\n\n*Data: weekly closes.*\n`;

  it("has what changed for the first symbols, without the table and the last line", () => {
    expect(briefStart(brief(changes), 2)).toEqual({ text: `## Changes since 2026-12-22\n\n${changes[0]}\n\n${changes[1]}`, more: true });
    expect(briefStart(brief(changes), 3).more).toBe(false);
  });

  it("keeps the warning above a brief whose figures didn't check out", () => {
    expect(briefStart(brief(changes, "> **Check these.** They don't match:\n> - KO: 99\n\n"), 1).text).toBe(`> **Check these.** They don't match:\n> - KO: 99\n\n## Changes since 2026-12-22\n\n${changes[0]}`);
  });

  it("says when nothing changed", () => {
    expect(briefStart(brief(["No changes."]), 2)).toEqual({ text: "## Changes since 2026-12-22\n\nNo changes.", more: false });
  });

  it("has only the way to the rest of a text without that heading", () => {
    expect(briefStart("Something else", 2)).toEqual({ text: "", more: true });
  });
});
