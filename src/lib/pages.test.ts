import { describe, expect, it } from "vitest";
import { type Command, formatCommand, parseCommand } from "./commands";
import { FUNCTIONS } from "./functions";
import { commandAt, MENU, pageTitle, pathOf, placeOf } from "./pages";

const command = (input: string): Command => {
  const result = parseCommand(input);
  if (!result.ok) throw new Error(result.error);
  return result.command;
};
/** What opens at an address, as a command string. */
const at = (path: string) => {
  const found = commandAt(path);
  return found && formatCommand(found);
};

/** Every function, with a symbol where it takes one: "KO GP", "KO N", "N", "WEI". */
const EVERY = FUNCTIONS.flatMap(({ code, symbol }) => [...(symbol === "none" ? [] : [`KO ${code}`]), ...(symbol === "required" ? [] : [code])]);

describe("pathOf and commandAt", () => {
  const own = EVERY.filter((input) => input !== "KO DES");

  it.each(own)("gives %s an address that opens it", (input) => {
    expect(at(pathOf(command(input)))).toBe(input);
  });

  it("gives every function its own address", () => {
    expect(new Set(own.map((input) => pathOf(command(input)))).size).toBe(own.length);
  });

  it("opens a stock's page for what the company does, which is on it", () => {
    expect(pathOf(command("KO DES"))).toBe("/stock/KO");
  });

  it.each([
    ["KO GP", "/stock/KO"],
    ["KO DCA", "/stock/KO/buy-zone"],
    ["KO N", "/stock/KO/news"],
    ["^GSPC THS", "/stock/%5EGSPC/trend"],
    ["EURUSD=X GP", "/stock/EURUSD%3DX"],
    ["VOLV-B.ST GP", "/stock/VOLV-B.ST"],
    ["HOME", "/home"],
    ["PORT", "/portfolio"],
    ["PORT RISK", "/portfolio/risk"],
    ["PORT MONEY", "/portfolio/new-money"],
    ["WEI", "/markets"],
    ["SECT", "/markets/sectors"],
    ["ECO", "/economy"],
    ["ECO UNRATE", "/economy/series/UNRATE"],
    ["CURV", "/economy/yield-curve"],
    ["LAB", "/playground"],
    ["W SIGNALS", "/watchlist/signals"],
    ["LAB LUCK", "/playground/luck"],
    ["N", "/news"],
    ["BRIEF", "/news/brief"],
  ])("%s is at %s", (input, path) => {
    expect(pathOf(command(input))).toBe(path);
    expect(at(path)).toBe(input);
  });

  it("opens Home at the front page too", () => {
    expect(at("/")).toBe("HOME");
  });

  it("takes a symbol or series in any case, and a slash at the end", () => {
    expect(at("/stock/ko/trend")).toBe("KO THS");
    expect(at("/economy/series/unrate")).toBe("ECO UNRATE");
    expect(at("/markets/")).toBe("WEI");
  });

  it.each(["/nothing", "/stock", "/stock/KO/nothing", "/stock/KO/trend/more", "/stock/K%20O", "/stock/%E0%A4%A", "/markets/nothing", "/markets/sectors/more", "/economy/series", "/economy/series/a-b", "/economy/UNRATE"])(
    "finds nothing at %s",
    (path) => {
      expect(commandAt(path)).toBeNull();
    },
  );
});

describe("placeOf", () => {
  it("finds the page and tab to mark as open", () => {
    const place = placeOf(command("PORT RISK"));
    expect(place.page.title).toBe("Portfolio");
    expect(place.tab.title).toBe("Risk");
  });

  it("keeps a FRED series under Indicators", () => {
    expect(placeOf(command("ECO UNRATE")).tab.title).toBe("Indicators");
  });
});

describe("pageTitle", () => {
  it.each([
    ["KO GP", "KO"],
    ["KO DCA", "KO · Buy zone"],
    ["WEI", "Markets"],
    ["SECT", "Markets · Sectors"],
    ["PORT", "Portfolio"],
    ["ECO UNRATE", "Economy · UNRATE"],
  ])("%s is called %s", (input, title) => {
    expect(pageTitle(command(input))).toBe(title);
  });
});

describe("MENU", () => {
  it("holds no codes", () => {
    expect(MENU.map(({ title }) => title)).toEqual(["Home", "Portfolio", "Watchlist", "Markets", "Economy", "Find stocks", "Playground", "News"]);
  });
});
