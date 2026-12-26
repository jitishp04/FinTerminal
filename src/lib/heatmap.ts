// The heatmap: stocks as tiles, grouped by sector, sized by value and coloured by the day's move. Pure.
import { UNKNOWN } from "./exposure";
import type { Box } from "./rotationMap";

export interface MapStock {
  symbol: string;
  name: string;
  sector: string;
  price?: number;
  /** What it's quoted in, where that isn't the same for every stock on the map. */
  currency?: string;
  /** In percent. One without a move has no colour. */
  changePercent?: number;
  /** What the tile's size stands for. */
  value: number;
}

export interface MapSector {
  name: string;
  value: number;
  /** Its part of the whole map: 0.25 is a quarter. */
  share: number;
  /** Its stocks' move together, each counting by its value. */
  changePercent?: number;
  up: number;
  down: number;
  /** Largest first. */
  stocks: MapStock[];
}

/** What the Sectors page calls each sector that S&P or Yahoo has another name for. */
const NAMES: Record<string, string> = {
  "Information Technology": "Technology",
  "Financial Services": "Financials",
  Healthcare: "Health Care",
  "Consumer Discretionary": "Discretionary",
  "Consumer Cyclical": "Discretionary",
  "Consumer Staples": "Staples",
  "Consumer Defensive": "Staples",
  "Communication Services": "Communication",
  "Basic Materials": "Materials",
};

export const sectorName = (name: string | undefined) => (name ? (NAMES[name] ?? name) : UNKNOWN);

const sum = (values: number[]) => values.reduce((all, value) => all + value, 0);

/** The stocks by sector, largest first in both. One worth nothing has no tile, so it's left out. */
export function bySector(stocks: MapStock[]): MapSector[] {
  const sized = stocks.filter(({ value }) => value > 0).sort((a, b) => b.value - a.value);
  const whole = sum(sized.map(({ value }) => value));
  return [...Map.groupBy(sized, ({ sector }) => sector)]
    .map(([name, stocks]) => {
      const value = sum(stocks.map((stock) => stock.value));
      const moved = stocks.flatMap(({ value, changePercent }) => (changePercent === undefined ? [] : [{ value, changePercent }]));
      const before = sum(moved.map(({ value, changePercent }) => value / (1 + changePercent / 100)));
      return {
        name,
        value,
        share: value / whole,
        ...(before > 0 && { changePercent: 100 * (sum(moved.map(({ value }) => value)) / before - 1) }),
        up: moved.filter(({ changePercent }) => changePercent > 0).length,
        down: moved.filter(({ changePercent }) => changePercent < 0).length,
        stocks,
      };
    })
    .sort((a, b) => b.value - a.value);
}

/** The move, in percent, that has the strongest colour. Larger ones look the same. */
export const FULL = 3;
/** How much of the strongest colour is green or red. More, and the text on it can't be read. */
export const STRONGEST = 48;

/** A tile's colour, for CSS: the look's green or red, mixed into its grey by how large the move is. */
export function tileColor(changePercent = 0): string {
  const part = Math.round(STRONGEST * Math.min(Math.abs(changePercent) / FULL, 1));
  return `color-mix(in srgb, var(${changePercent < 0 ? "--down" : "--up"}) ${part}%, var(--selected))`;
}

/** How far from a square the worst of a row's boxes is, for a row `side` long whose areas are between `least` and `most` and add up to `all`. */
const worst = (least: number, most: number, all: number, side: number) => Math.max((side ** 2 * most) / all ** 2, all ** 2 / (side ** 2 * least));

/**
 * Splits a box into one for each value, sized by it and as near a square as they'll go. The values come largest first.
 * This is the squarified treemap of Bruls, Huizing and van Wijk: rows along the shorter side of what's left, each
 * taking boxes for as long as that makes them squarer.
 */
export function treemap(values: number[], box: Box): Box[] {
  const scale = (box.width * box.height) / sum(values);
  const areas = values.map((value) => value * scale);
  const boxes: Box[] = [];
  let { x, y, width, height } = box;
  while (boxes.length < areas.length) {
    const side = Math.min(width, height);
    const start = boxes.length;
    const most = areas[start];
    let all = most;
    let end = start + 1;
    while (end < areas.length && worst(areas[end], most, all + areas[end], side) <= worst(areas[end - 1], most, all, side)) all += areas[end++];

    const thick = all / side;
    let along = 0;
    for (const area of areas.slice(start, end)) {
      const long = area / thick;
      boxes.push(width > height ? { x, y: y + along, width: thick, height: long } : { x: x + along, y, width: long, height: thick });
      along += long;
    }
    if (width > height) {
      x += thick;
      width -= thick;
    } else {
      y += thick;
      height -= thick;
    }
  }
  return boxes;
}

/** A sector's name takes this much off the top of its area. */
const TITLE = 20;
/** Between the sectors. The tiles are 1 apart. */
const GAP = 3;

export interface PlacedSector {
  sector: MapSector;
  box: Box;
  /** Whether there's room for its name. */
  titled: boolean;
  tiles: { stock: MapStock; box: Box }[];
}

/** On whole pixels, with `gap` taken off the right and bottom. Boxes that touched still line up. */
function snap({ x, y, width, height }: Box, gap: number): Box {
  const [left, top] = [Math.round(x), Math.round(y)];
  return { x: left, y: top, width: Math.max(Math.round(x + width) - left - gap, 0), height: Math.max(Math.round(y + height) - top - gap, 0) };
}

/** Where every sector and tile goes on a map of this size. One sector by itself has no name on it. */
export function placeTiles(sectors: MapSector[], width: number, height: number): PlacedSector[] {
  const boxes = treemap(
    sectors.map(({ value }) => value),
    { x: 0, y: 0, width: width + GAP, height: height + GAP },
  );
  return sectors.map((sector, i) => {
    const box = snap(boxes[i], GAP);
    const titled = sectors.length > 1 && box.height >= 3 * TITLE && box.width >= 2 * TITLE;
    const top = titled ? TITLE : 0;
    const tiles = treemap(
      sector.stocks.map(({ value }) => value),
      { x: box.x, y: box.y + top, width: box.width + 1, height: box.height - top + 1 },
    );
    return { sector, box, titled, tiles: sector.stocks.map((stock, j) => ({ stock, box: snap(tiles[j], 1) })) };
  });
}

/** Room around a tile's text, and the smallest text there is. */
const PAD = 3;
const SMALLEST = 11;
const LARGEST = 30;
/** A character's width, and a line's height, by the size of the text. */
const WIDE = 0.64;
const LINE = 1.2;
/** The move's text beside the ticker's. */
const MOVE = 0.75;

/** The size of a tile's ticker, and of the move under it where there's room for both. Undefined where not even the ticker fits. */
export function textSizes(label: string, move: string, { width, height }: Box): { label: number; move?: number } | undefined {
  const [wide, high] = [width - 2 * PAD, height - 2 * PAD];
  const both = Math.floor(Math.min(LARGEST, wide / (WIDE * Math.max(label.length, MOVE * move.length)), high / (LINE * (1 + MOVE))));
  const small = Math.max(Math.floor(both * MOVE), SMALLEST);
  if (both >= SMALLEST && WIDE * move.length * small <= wide && LINE * (both + small) <= high) return { label: both, move: small };
  const alone = Math.min(LARGEST / 2, wide / (WIDE * label.length), height / LINE);
  return alone >= SMALLEST ? { label: Math.floor(alone) } : undefined;
}
