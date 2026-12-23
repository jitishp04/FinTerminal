import { describe, expect, it } from "vitest";
import { labelCells, linkSymbols, readDates } from "./briefMarkup";

type Node = Parameters<ReturnType<ReturnType<typeof linkSymbols>>>[0];
const text = (value: string): Node => ({ type: "text", value });
const element = (tagName: string, ...children: Node[]): Node => ({ type: "element", tagName, children });

/** The text with its links as [KO](/stock/KO). */
const shown = (node: Node): string => {
  const inside = node.value ?? node.children?.map(shown).join("") ?? "";
  return node.tagName === "a" ? `[${inside}](${node.properties?.href})` : inside;
};
const linked = (symbols: string[], ...children: Node[]) => {
  const root = element("p", ...children);
  linkSymbols(symbols)()(root);
  return shown(root);
};

describe("readDates", () => {
  const read = (...children: Node[]) => {
    const root = element("p", ...children);
    readDates()(root);
    return shown(root);
  };

  it("writes dates as the app does", () => {
    expect(read(text("Changes since 2026-11-20"), element("strong", text("2026-01-05: up")))).toBe("Changes since 20 Nov 20265 Jan 2026: up");
  });

  it("leaves code, sources and other numbers as they are", () => {
    const source: Node = { type: "element", tagName: "a", properties: { href: "https://sec.gov" }, children: [text("8-K of 2026-11-20")] };
    expect(read(source, element("code", text("2026-11-20.md")), text(" 0001-26-000050, 2026-13-40"))).toBe("[8-K of 2026-11-20](https://sec.gov)2026-11-20.md 0001-26-000050, 2026-13-40");
  });
});

describe("linkSymbols", () => {
  it("links a symbol wherever it stands as a word of its own", () => {
    expect(linked(["KO", "VOLV-B.ST"], text("KO rose, and so did VOLV-B.ST. Coca-Cola (KO)."))).toBe("[KO](/stock/KO) rose, and so did [VOLV-B.ST](/stock/VOLV-B.ST). Coca-Cola ([KO](/stock/KO)).");
    expect(linked(["KO"], element("strong", text("KO")))).toBe("[KO](/stock/KO)");
  });

  it("leaves words that only have one in them, and other listings", () => {
    expect(linked(["KO", "BRK-B"], text("KOSPI, KO.L, TAKO, BRK-BX and AT&KO"))).toBe("KOSPI, KO.L, TAKO, BRK-BX and AT&KO");
  });

  it("links a single letter only where it's all there is", () => {
    expect(linked(["A", "T"], text("A report from T"))).toBe("A report from T");
    expect(linked(["A", "T"], element("td", text(" T ")))).toBe("[T](/stock/T)");
  });

  it("leaves links and code as they are", () => {
    const source: Node = { type: "element", tagName: "a", properties: { href: "https://sec.gov" }, children: [text("KO's 8-K")] };
    expect(linked(["KO"], source, element("code", text("KO")))).toBe("[KO's 8-K](https://sec.gov)KO");
  });

  it("does nothing without symbols", () => {
    expect(linked([], text("KO rose"))).toBe("KO rose");
  });
});

describe("labelCells", () => {
  it("gives each cell its column's heading, but not a row's first", () => {
    const row = (tag: string, ...cells: string[]) => element("tr", ...cells.map((cell) => element(tag, text(cell))));
    const body = element("tbody", row("td", "KO", "94.18", "Uptrend"));
    labelCells()(element("root", element("table", element("thead", row("th", "Symbol", "Close", "Trend")), body)));
    expect(body.children![0].children!.map((cell) => cell.properties?.["data-label"])).toEqual([undefined, "Close", "Trend"]);
  });
});
