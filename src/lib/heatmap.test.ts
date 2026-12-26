import { describe, expect, it } from "vitest";
import { bySector, type MapStock, placeTiles, sectorName, STRONGEST, textSizes, tileColor, treemap } from "./heatmap";
import { SECTORS } from "./monitors";

const stock = (symbol: string, sector: string, value: number, changePercent?: number): MapStock => ({ symbol, name: symbol, sector, value, changePercent });
const BOX = { x: 0, y: 0, width: 600, height: 400 };

describe("sectorName", () => {
  it("calls S&P's and Yahoo's sectors what the Sectors page does", () => {
    const sp = ["Communication Services", "Consumer Discretionary", "Consumer Staples", "Energy", "Financials", "Health Care", "Industrials", "Information Technology", "Materials", "Real Estate", "Utilities"];
    const yahoo = ["Communication Services", "Consumer Cyclical", "Consumer Defensive", "Energy", "Financial Services", "Healthcare", "Industrials", "Technology", "Basic Materials", "Real Estate", "Utilities"];
    const ours = SECTORS.map(({ name }) => name).sort();
    expect(sp.map(sectorName).sort()).toEqual(ours);
    expect(yahoo.map(sectorName).sort()).toEqual(ours);
  });

  it("says when a sector isn't known", () => {
    expect(sectorName(undefined)).toBe("Not known");
  });
});

describe("bySector", () => {
  it("puts the largest first, with each sector's share", () => {
    const sectors = bySector([stock("KO", "Staples", 10), stock("MSFT", "Technology", 50), stock("ORCL", "Technology", 20), stock("PEP", "Staples", 20)]);

    expect(sectors.map(({ name, share }) => [name, share])).toEqual([["Technology", 0.7], ["Staples", 0.3]]);
    expect(sectors[1].stocks.map(({ symbol }) => symbol)).toEqual(["PEP", "KO"]);
  });

  it("moves a sector by what its stocks were worth before", () => {
    // 100 became 110, and 100 became 95: 200 became 205.
    const [sector] = bySector([stock("A", "Energy", 110, 10), stock("B", "Energy", 95, -5), stock("C", "Energy", 50)]);

    expect(sector.changePercent).toBeCloseTo(2.5, 9);
    expect([sector.up, sector.down]).toEqual([1, 1]);
  });

  it("gives a sector without any moves none, and leaves out what's worth nothing", () => {
    const sectors = bySector([stock("A", "Funds", 5), stock("B", "Energy", 0, 1)]);

    expect(sectors).toHaveLength(1);
    expect(sectors[0]).not.toHaveProperty("changePercent");
  });
});

describe("tileColor", () => {
  it("is stronger for a larger move, up to a limit, and grey for none", () => {
    expect(tileColor(0)).toBe("color-mix(in srgb, var(--up) 0%, var(--selected))");
    expect(tileColor(1.5)).toContain(`var(--up) ${STRONGEST / 2}%`);
    expect(tileColor(-3)).toContain(`var(--down) ${STRONGEST}%`);
    expect(tileColor(-40)).toBe(tileColor(-3));
    expect(tileColor(undefined)).toBe(tileColor(0));
  });
});

describe("treemap", () => {
  it("gives each value its part of the box, inside it", () => {
    const values = [60, 60, 40, 30, 20, 20, 10];
    const boxes = treemap(values, BOX);

    boxes.forEach(({ x, y, width, height }, i) => {
      expect(width * height).toBeCloseTo((values[i] / 240) * 600 * 400, 6);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(600 + 1e-6);
      expect(y + height).toBeLessThanOrEqual(400 + 1e-6);
    });
  });

  it("lays out the paper's own example as the paper does", () => {
    // Bruls, Huizing and van Wijk's figure 5: 6 by 4, with areas 6, 6, 4, 3, 2, 2 and 1.
    const boxes = treemap([6, 6, 4, 3, 2, 2, 1], { x: 0, y: 0, width: 6, height: 4 });

    expect(boxes[0]).toEqual({ x: 0, y: 0, width: 3, height: 2 });
    expect(boxes[1]).toEqual({ x: 0, y: 2, width: 3, height: 2 });
    expect(boxes[2].width).toBeCloseTo(12 / 7, 9);
    expect(boxes[2].height).toBeCloseTo(7 / 3, 9);
  });

  it("keeps tiles from getting thin, even when one is far larger than the rest", () => {
    const boxes = treemap([500, ...Array.from({ length: 60 }, (_, i) => 60 - i / 2)], BOX);

    expect(Math.max(...boxes.map(({ width, height }) => Math.max(width / height, height / width)))).toBeLessThan(4);
  });
});

describe("placeTiles", () => {
  const sectors = bySector(
    ["Technology", "Energy", "Utilities"].flatMap((sector, s) => Array.from({ length: 12 }, (_, i) => stock(`${sector}${i}`, sector, 100 / (s + 1) / (i + 1)))),
  );

  it("puts no tile over another, and none outside the map or over a sector's name", () => {
    const placed = placeTiles(sectors, 701, 463);
    const tiles = placed.flatMap(({ box, titled, tiles }) => tiles.map((tile) => ({ ...tile.box, floor: box.y + (titled ? 20 : 0) })));

    expect(placed.every(({ titled }) => titled)).toBe(true);
    for (const [i, a] of tiles.entries()) {
      expect(a.y).toBeGreaterThanOrEqual(a.floor);
      expect(a.x + a.width).toBeLessThanOrEqual(701);
      expect(a.y + a.height).toBeLessThanOrEqual(463);
      for (const b of tiles.slice(i + 1)) expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false);
    }
  });

  it("fills the map with one sector, without its name", () => {
    const [only] = placeTiles(sectors.slice(0, 1), 700, 460);

    expect(only.titled).toBe(false);
    expect(only.box).toEqual({ x: 0, y: 0, width: 700, height: 460 });
  });
});

describe("textSizes", () => {
  const sizes = (width: number, height: number) => textSizes("MSFT", "+1.23%", { x: 0, y: 0, width, height });

  it("shows the ticker and its move where both fit, the ticker alone where only that does, and nothing in a sliver", () => {
    expect(sizes(300, 200)).toEqual({ label: 30, move: 22 });
    expect(sizes(60, 40)).toEqual({ label: 16, move: 12 });
    // Smaller than its height allows, so that the move fits too.
    expect(sizes(66, 66)).toEqual({ label: 20, move: 15 });
    expect(sizes(40, 18)).toEqual({ label: 13 });
    expect(sizes(20, 60)).toBeUndefined();
    expect(sizes(60, 9)).toBeUndefined();
  });
});
