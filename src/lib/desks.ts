// The Desk layout: tiles of any size on named desks. Their maths, and reading saved ones. Pure.
import { type Command, formatCommand, parseCommand } from "./commands";

/** A tile's place on its desk, in columns and rows. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Tile extends Box {
  id: number;
  command: Command;
  /** Whether it changes to the stock you click in another tile, while it shows a stock. */
  follows: boolean;
  /** What it showed before, oldest first, for Back. */
  history: Command[];
}

export interface Desk {
  name: string;
  /** In the order they're read: by row, then by column. No two overlap, and none has room above it. */
  tiles: Tile[];
  /** The tile last used, where search opens. */
  used: number;
}

export interface Desks {
  desks: Desk[];
  /** Which desk is on screen. */
  open: number;
}

export type Direction = "left" | "right" | "up" | "down";

export const COLUMNS = 12;
/** Rows in the window's height. A desk with more scrolls. */
export const ROWS = 12;
/** The smallest tile. At the narrowest window that shows three columns, that's as wide as a phone. */
export const MIN_W = 3;
export const MIN_H = 3;
const MAX_H = 2 * ROWS;
/** A new tile, where there's room for all of it. */
const NEW = 6;
/** How many steps back each tile remembers. */
export const HISTORY_LIMIT = 20;

const right = ({ x, w }: Box) => x + w;
const bottom = ({ y, h }: Box) => y + h;
const shareColumns = (a: Box, b: Box) => a.x < right(b) && b.x < right(a);
const shareRows = (a: Box, b: Box) => a.y < bottom(b) && b.y < bottom(a);
const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(value, most));
const byPlace = (a: Box, b: Box) => a.y - b.y || a.x - b.x;
const byId = (tiles: Tile[], id: number) => tiles.find((tile) => tile.id === id)!;

/** Every tile as high up as it can go under the ones before it. One that overlaps another ends up below it. */
export function settle(tiles: Tile[]): Tile[] {
  const placed: Tile[] = [];
  for (const tile of tiles.toSorted(byPlace)) {
    const y = Math.max(0, ...placed.filter((other) => shareColumns(tile, other)).map(bottom));
    placed.push(y === tile.y ? tile : { ...tile, y });
  }
  return placed.sort(byPlace);
}

/** Two tiles in each other's place and size, so the desk keeps its shape. */
export function trade(tiles: Tile[], a: number, b: number): Tile[] {
  const boxOf = ({ x, y, w, h }: Tile): Box => ({ x, y, w, h });
  const [first, second] = [boxOf(byId(tiles, a)), boxOf(byId(tiles, b))];
  return tiles.map((tile) => (tile.id === a ? { ...tile, ...second } : tile.id === b ? { ...tile, ...first } : tile)).sort(byPlace);
}

/** The free box around an empty cell: all of its row, then as far up and down as those columns are free. Its bottom is open under the last tile. */
function spaceAt(tiles: Tile[], x: number, y: number): Box {
  const row = tiles.filter((tile) => tile.y <= y && y < bottom(tile));
  const from = Math.max(0, ...row.filter((tile) => tile.x <= x).map(right));
  const to = Math.min(COLUMNS, ...row.filter((tile) => tile.x > x).map((tile) => tile.x));
  const columns = tiles.filter((tile) => shareColumns(tile, { x: from, w: to - from, y, h: 1 }));
  const top = Math.max(0, ...columns.filter((tile) => tile.y <= y).map(bottom));
  const end = Math.min(Infinity, ...columns.filter((tile) => tile.y > y).map((tile) => tile.y));
  return { x: from, y: top, w: to - from, h: end - top };
}

/**
 * A tile dropped on a cell: on another tile they trade places, and on an empty cell it goes there, no larger than there's
 * room for. `grabbed` is how many columns into the tile it's held.
 */
export function drop(tiles: Tile[], id: number, x: number, y: number, grabbed = 0): Tile[] {
  const under = tiles.find((tile) => tile.x <= x && x < right(tile) && tile.y <= y && y < bottom(tile));
  if (under) return under.id === id ? tiles : trade(tiles, id, under.id);
  const tile = byId(tiles, id);
  const others = tiles.filter((other) => other !== tile);
  const space = spaceAt(others, x, y);
  if (space.w < MIN_W) return tiles;
  const w = Math.min(tile.w, space.w);
  const h = space.h < MIN_H ? tile.h : Math.min(tile.h, space.h);
  return settle([...others, { ...tile, x: clamp(x - grabbed, space.x, right(space) - w), y: space.y, w, h }]);
}

/** A tile moved one way with the keyboard: it trades places with its neighbour there, or goes a column into empty space. */
export function move(tiles: Tile[], id: number, direction: Direction): Tile[] {
  const tile = byId(tiles, id);
  const across = direction === "left" || direction === "right";
  const gap = {
    left: (other: Tile) => tile.x - right(other),
    right: (other: Tile) => other.x - right(tile),
    up: (other: Tile) => tile.y - bottom(other),
    down: (other: Tile) => other.y - bottom(tile),
  }[direction];
  const [nearest] = tiles.filter((other) => other !== tile && gap(other) >= 0 && (across ? shareRows : shareColumns)(tile, other)).sort((a, b) => gap(a) - gap(b) || byPlace(a, b));
  if (nearest && (!across || gap(nearest) === 0)) return trade(tiles, id, nearest.id);
  const x = tile.x + { left: -1, right: 1, up: 0, down: 0 }[direction];
  return x === tile.x || x < 0 || x + tile.w > COLUMNS ? tiles : settle(tiles.map((other) => (other === tile ? { ...tile, x } : other)));
}

/**
 * A tile made `w` by `h`. The tiles beside and under it make room, and take up what it gives back. One beside it gets no
 * narrower than the smallest tile, which stops it there; one under it that would is moved down.
 */
export function resize(tiles: Tile[], id: number, w: number, h: number): Tile[] {
  const tile = byId(tiles, id);
  const wide = { ...tile, w: clamp(w, MIN_W, Math.min(COLUMNS, ...tiles.filter((o) => o.x >= right(tile) && shareRows(o, tile)).map((o) => right(o) - MIN_W)) - tile.x) };
  const sized = { ...wide, h: clamp(h, MIN_H, MAX_H) };
  const beside = (other: Tile): Tile => {
    if (other.x < right(tile) || !shareRows(other, tile)) return other;
    const freed = other.x === right(tile) && other.y >= tile.y && bottom(other) <= bottom(tile);
    return other.x < right(wide) || freed ? { ...other, x: right(wide), w: right(other) - right(wide) } : other;
  };
  const under = (other: Tile): Tile => {
    if (other.y < bottom(tile) || !shareColumns(other, sized)) return other;
    const freed = other.y === bottom(tile) && other.x >= sized.x && right(other) <= right(sized);
    const left = bottom(other) - bottom(sized);
    return (other.y < bottom(sized) || freed) && left >= MIN_H ? { ...other, y: bottom(sized), h: left } : other;
  };
  return settle(tiles.map((other) => (other === tile ? sized : under(beside(other)))));
}

export const remove = (tiles: Tile[], id: number) => settle(tiles.filter((tile) => tile.id !== id));

/** The desk with one more tile, in the first empty space that takes one, or else under the rest. It's the one in use. */
export function add(desk: Desk, command: Command): Desk {
  const { tiles } = desk;
  const id = Math.max(0, ...tiles.map((tile) => tile.id)) + 1;
  const end = Math.max(0, ...tiles.map(bottom));
  const cells = Array.from({ length: end * COLUMNS }, (_, i) => ({ x: i % COLUMNS, y: Math.floor(i / COLUMNS) }));
  const empty = cells.filter(({ x, y }) => !tiles.some((tile) => tile.x <= x && x < right(tile) && tile.y <= y && y < bottom(tile)));
  const space = empty
    .map(({ x, y }) => spaceAt(tiles, x, y))
    .map((each) => ({ ...each, h: Math.min(bottom(each), Math.max(end, each.y + MIN_H)) - each.y }))
    .find(({ w, h }) => w >= MIN_W && h >= MIN_H);
  const { x, y, w, h } = space ?? { x: 0, y: end, w: NEW, h: NEW };
  return { ...desk, tiles: settle([...tiles, { id, command, follows: false, history: [], x, y, w: Math.min(w, NEW), h: Math.min(h, NEW) }]), used: id };
}

/** Whether a tile changes with the stock you click. One that shows no stock has nothing to change. */
export const isFollowing = ({ follows, command }: Tile) => follows && command.symbol !== undefined;

const same = (a: Command, b: Command) => formatCommand(a) === formatCommand(b);
const change = (desk: Desk, id: number, to: (tile: Tile) => Tile): Desk => ({ ...desk, used: id, tiles: desk.tiles.map((tile) => (tile.id === id ? to(tile) : tile)) });

/** Shows `command` in a tile, remembering what it showed for Back. Showing the same thing again adds no step. */
export const openIn = (desk: Desk, id: number, command: Command): Desk =>
  change(desk, id, (tile) => (same(tile.command, command) ? tile : { ...tile, command, history: [...tile.history, tile.command].slice(-HISTORY_LIMIT) }));

/** A tile back to what it showed before. Unchanged with nothing to go back to. */
export const goBack = (desk: Desk, id: number): Desk => change(desk, id, (tile) => (tile.history.length === 0 ? tile : { ...tile, command: tile.history.at(-1)!, history: tile.history.slice(0, -1) }));

/**
 * What a click on `command` in a tile does. The tiles that follow change to its stock. If none of them shows what was
 * asked for, say its insiders, that opens in the tile itself. A stock alone asks for no more than that they change to it;
 * where nothing follows, the tile shows its trend, which says more than its chart.
 */
export function pick(desk: Desk, id: number, command: Command): Desk {
  const { symbol, fn } = command;
  // In the list of every function, the chart means the chart.
  if (symbol === undefined || byId(desk.tiles, id).command.fn === "HELP") return openIn(desk, id, command);
  const following = desk.tiles.filter(isFollowing);
  const next = { ...desk, used: id, tiles: desk.tiles.map((tile) => (isFollowing(tile) ? { ...tile, command: { ...tile.command, symbol } } : tile)) };
  if (fn === "GP" ? following.length > 0 : following.some((tile) => tile.command.fn === fn)) return next;
  return openIn(next, id, fn === "GP" ? { ...command, fn: "THS" } : command);
}

const show = (input: string): Command => {
  const result = parseCommand(input);
  if (!result.ok) throw new Error(`Bad command on a desk: ${input}`);
  return result.command;
};
const tile = (id: number, input: string, [x, y, w, h]: [number, number, number, number], follows = false): Tile => ({ id, command: show(input), x, y, w, h, follows, history: [] });

const MORNING: Desk = {
  name: "Morning",
  tiles: [tile(1, "PORT", [0, 0, 5, 12]), tile(2, "SPY GP", [5, 0, 7, 6], true), tile(3, "WEI", [5, 6, 4, 6]), tile(4, "N", [9, 6, 3, 6])],
  used: 1,
};
const BUYING_DAY: Desk = {
  name: "Buying day",
  tiles: [tile(1, "PORT MONEY", [0, 0, 5, 12]), tile(2, "SPY DCA", [5, 0, 7, 6], true), tile(3, "SPY THS", [5, 6, 7, 6], true)],
  used: 1,
};
export const STARTING: Desks = { desks: [MORNING, BUYING_DAY], open: 0 };

/** Stored with commands as text, so loading checks them again with the parser. */
export const serializeDesks = ({ desks, open }: Desks): string =>
  JSON.stringify({ desks: desks.map((desk) => ({ ...desk, tiles: desk.tiles.map(({ command, history, ...rest }) => ({ ...rest, command: formatCommand(command), history: history.map(formatCommand) })) })), open });

/**
 * Functions FinTerminal no longer has, as a desk saved before stored them. Without this, "ASK" would read as a ticker
 * and open its chart. A ticker of that name is stored with its function, e.g. "ASK GP", so it isn't caught.
 */
const RETIRED = new Set(["ASK"]);

/** What a tile was saved showing, or null if it doesn't parse or names a retired function. */
function restore(stored: unknown): Command | null {
  if (typeof stored !== "string" || RETIRED.has(stored.trim().toUpperCase())) return null;
  const result = parseCommand(stored);
  return result.ok ? result.command : null;
}

const restoreAll = (stored: unknown): Command[] => (Array.isArray(stored) ? stored.flatMap((each) => restore(each) ?? []).slice(-HISTORY_LIMIT) : []);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const whole = (value: unknown, least: number, most: number, otherwise: number) => (typeof value === "number" && Number.isInteger(value) ? clamp(value, least, most) : otherwise);

function parse(raw: string | null): Record<string, unknown> | null {
  try {
    const data: unknown = raw === null ? null : JSON.parse(raw);
    return isRecord(data) ? data : null;
  } catch {
    return null;
  }
}

/** A saved desk. A tile that shows nothing FinTerminal has is dropped, and places that don't fit are put right. */
function readDesk(data: unknown): Desk[] {
  if (!isRecord(data) || !Array.isArray(data.tiles)) return [];
  const ids = new Set<number>();
  const tiles = data.tiles.flatMap((stored: unknown): Tile[] => {
    const command = isRecord(stored) ? restore(stored.command) : null;
    if (!isRecord(stored) || !command) return [];
    const w = whole(stored.w, MIN_W, COLUMNS, NEW);
    const wanted = whole(stored.id, 1, Number.MAX_SAFE_INTEGER, 1);
    const id = ids.has(wanted) ? Math.max(...ids) + 1 : wanted;
    ids.add(id);
    return [{ id, command, w, h: whole(stored.h, MIN_H, MAX_H, NEW), x: whole(stored.x, 0, COLUMNS - w, 0), y: whole(stored.y, 0, 1000, 1000), follows: stored.follows === true, history: restoreAll(stored.history) }];
  });
  const name = typeof data.name === "string" && data.name.trim() ? data.name : "Desk";
  return [{ name, tiles: settle(tiles), used: tiles.find(({ id }) => id === data.used)?.id ?? tiles[0]?.id ?? 0 }];
}

/** The four panels this layout used to be, as a desk. A panel that showed something FinTerminal no longer has is dropped. */
function readPanels(raw: string | null): Desk[] {
  const data = parse(raw);
  if (!data || !Array.isArray(data.panels) || data.panels.length !== 4) return [];
  const pasts: unknown[] = Array.isArray(data.history) ? data.history : [];
  const tiles = data.panels.map((command, i) => ({ id: i + 1, command, history: pasts[i], x: (i % 2) * 6, y: Math.floor(i / 2) * 6, w: 6, h: 6 }));
  return readDesk({ name: "Four panels", tiles, used: whole(data.focused, 0, 3, 0) + 1 }).filter((desk) => desk.tiles.length > 0);
}

/** The saved desks. With none, the two it starts with, after the four panels if you had them. */
export function parseDesks(raw: string | null, panels: string | null): Desks {
  const data = parse(raw);
  const desks = Array.isArray(data?.desks) ? data.desks.flatMap(readDesk) : [];
  return desks.length > 0 ? { desks, open: whole(data?.open, 0, desks.length - 1, 0) } : { ...STARTING, desks: [...readPanels(panels), ...STARTING.desks] };
}
