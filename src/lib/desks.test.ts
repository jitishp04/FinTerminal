import { describe, expect, it } from "vitest";
import { formatCommand, parseCommand } from "./commands";
import { add, COLUMNS, type Desk, drop, goBack, HISTORY_LIMIT, isFollowing, MIN_H, MIN_W, move, openIn, parseDesks, pick, remove, resize, serializeDesks, settle, STARTING, type Tile, trade } from "./desks";

const command = (input: string) => {
  const result = parseCommand(input);
  if (!result.ok) throw new Error(result.error);
  return result.command;
};
const tile = (id: number, x: number, y: number, w: number, h: number, show = "W", follows = false): Tile => ({ id, x, y, w, h, command: command(show), follows, history: [] });
/** Each tile as "id x,y wxh". */
const boxes = (tiles: Tile[]) => tiles.map(({ id, x, y, w, h }) => `${id} ${x},${y} ${w}x${h}`);
const shows = (desk: Desk) => desk.tiles.map((each) => formatCommand(each.command));

/** Four of a quarter each: 1 2 over 3 4. */
const FOUR = [tile(1, 0, 0, 6, 6), tile(2, 6, 0, 6, 6), tile(3, 0, 6, 6, 6), tile(4, 6, 6, 6, 6)];
/** One down the left, and two beside it. */
const TALL = [tile(1, 0, 0, 5, 12), tile(2, 5, 0, 7, 6), tile(3, 5, 6, 7, 6)];

describe("settle", () => {
  it("closes the room above a tile, and moves one that overlaps another below it", () => {
    expect(boxes(settle([tile(1, 0, 3, 6, 4), tile(2, 3, 4, 6, 3), tile(3, 9, 9, 3, 3)]))).toEqual(["1 0,0 6x4", "3 9,0 3x3", "2 3,4 6x3"]);
  });
});

describe("moving a tile", () => {
  it("trades places with the one it's dropped on, and the desk keeps its shape", () => {
    expect(boxes(trade(TALL, 1, 3))).toEqual(["3 0,0 5x12", "2 5,0 7x6", "1 5,6 7x6"]);
    expect(boxes(drop(FOUR, 1, 8, 9))).toEqual(["4 0,0 6x6", "2 6,0 6x6", "3 0,6 6x6", "1 6,6 6x6"]);
  });

  it("stays where it is when dropped on itself", () => {
    expect(drop(FOUR, 1, 2, 2)).toBe(FOUR);
  });

  it("goes into an empty space, no larger than it", () => {
    const gap = [tile(1, 0, 0, 8, 12), tile(2, 8, 6, 4, 6), tile(3, 0, 12, 12, 8)];
    expect(boxes(drop(gap, 3, 9, 2, 5))).toEqual(["1 0,0 8x12", "3 8,0 4x6", "2 8,6 4x6"]);
  });

  it("goes under the rest when dropped there, and what was under it closes up", () => {
    expect(boxes(drop(FOUR, 1, 4, 20, 2))).toEqual(["3 0,0 6x6", "2 6,0 6x6", "4 6,6 6x6", "1 2,12 6x6"]);
  });

  it("doesn't go where the smallest tile wouldn't fit", () => {
    const narrow = [tile(1, 0, 0, 10, 6), tile(2, 0, 6, 12, 6)];
    expect(drop(narrow, 2, 11, 1)).toBe(narrow);
  });

  it("by keyboard, trades places with its neighbour that way", () => {
    expect(boxes(move(FOUR, 1, "right"))).toEqual(["2 0,0 6x6", "1 6,0 6x6", "3 0,6 6x6", "4 6,6 6x6"]);
    expect(boxes(move(FOUR, 1, "down"))).toEqual(["3 0,0 6x6", "2 6,0 6x6", "1 0,6 6x6", "4 6,6 6x6"]);
    expect(boxes(move(TALL, 3, "left"))).toEqual(["3 0,0 5x12", "2 5,0 7x6", "1 5,6 7x6"]);
    expect(move(FOUR, 1, "left")).toBe(FOUR);
    expect(move(FOUR, 1, "up")).toBe(FOUR);
    expect(move(FOUR, 4, "down")).toBe(FOUR);
  });

  it("by keyboard, goes a column at a time into empty space", () => {
    const room = [tile(1, 0, 0, 4, 6), tile(2, 6, 0, 6, 6)];
    expect(boxes(move(room, 1, "right"))).toEqual(["1 1,0 4x6", "2 6,0 6x6"]);
    expect(boxes(move(room, 2, "left"))).toEqual(["1 0,0 4x6", "2 5,0 6x6"]);
  });
});

describe("resize", () => {
  it("takes room from the tiles beside it and under it", () => {
    expect(boxes(resize(FOUR, 1, 8, 6))).toEqual(["1 0,0 8x6", "2 8,0 4x6", "3 0,6 6x6", "4 6,6 6x6"]);
    expect(boxes(resize(FOUR, 1, 6, 8))).toEqual(["1 0,0 6x8", "2 6,0 6x6", "4 6,6 6x6", "3 0,8 6x4"]);
    expect(boxes(resize(TALL, 1, 7, 12))).toEqual(["1 0,0 7x12", "2 7,0 5x6", "3 7,6 5x6"]);
  });

  it("gives them what it gives up", () => {
    expect(boxes(resize(TALL, 1, 3, 12))).toEqual(["1 0,0 3x12", "2 3,0 9x6", "3 3,6 9x6"]);
    expect(boxes(resize(FOUR, 1, 6, 4))).toEqual(["1 0,0 6x4", "2 6,0 6x6", "3 0,4 6x8", "4 6,6 6x6"]);
  });

  it("stops where a tile beside it would get too narrow, and moves one under it that would get too short", () => {
    expect(boxes(resize(FOUR, 1, 12, 6))[0]).toBe(`1 0,0 ${COLUMNS - MIN_W}x6`);
    expect(boxes(resize(FOUR, 1, 6, 10))).toEqual(["1 0,0 6x10", "2 6,0 6x6", "4 6,6 6x6", "3 0,10 6x6"]);
  });

  it("goes no smaller than the smallest tile, and not over the desk's edge", () => {
    expect(boxes(resize([tile(1, 4, 0, 6, 6)], 1, 0, 0))).toEqual([`1 4,0 ${MIN_W}x${MIN_H}`]);
    expect(boxes(resize([tile(1, 4, 0, 6, 6)], 1, 30, 6))).toEqual(["1 4,0 8x6"]);
  });
});

describe("add and remove", () => {
  const desk = (tiles: Tile[]): Desk => ({ name: "A", tiles, used: 1 });

  it("puts a new tile in the first empty space, and it's the one in use", () => {
    const next = add(desk([tile(1, 0, 0, 5, 12), tile(2, 5, 0, 7, 6)]), command("WEI"));
    expect(boxes(next.tiles)).toEqual(["1 0,0 5x12", "2 5,0 7x6", "3 5,6 6x6"]);
    expect(next.used).toBe(3);
  });

  it("puts it under the rest when they're full, and first on an empty desk", () => {
    expect(boxes(add(desk(FOUR), command("WEI")).tiles).at(-1)).toBe("5 0,12 6x6");
    expect(boxes(add(desk([]), command("WEI")).tiles)).toEqual(["1 0,0 6x6"]);
  });

  it("closes up after a tile that's removed", () => {
    expect(boxes(remove(FOUR, 1))).toEqual(["3 0,0 6x6", "2 6,0 6x6", "4 6,6 6x6"]);
  });
});

it("keeps every tile on the desk, large enough and clear of the others, whatever is done to it", () => {
  let seed = 7;
  const random = (below: number) => (seed = (seed * 16807) % 2147483647) % below;
  let desk: Desk = { name: "A", tiles: FOUR, used: 1 };
  for (let step = 0; step < 4000; step++) {
    const { tiles } = desk;
    const id = tiles[random(tiles.length)].id;
    const what = random(tiles.length < 3 ? 1 : 10);
    if (what === 0 && tiles.length < 9) desk = add(desk, command("W"));
    else if (what === 1 && tiles.length > 1) desk = { ...desk, tiles: remove(tiles, id) };
    else if (what < 4) desk = { ...desk, tiles: drop(tiles, id, random(COLUMNS), random(20), random(4)) };
    else if (what < 6) desk = { ...desk, tiles: move(tiles, id, (["left", "right", "up", "down"] as const)[random(4)]) };
    else desk = { ...desk, tiles: resize(tiles, id, random(14), random(16)) };
    const cells = desk.tiles.flatMap(({ x, y, w, h }) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`));
    expect(new Set(cells).size, `step ${step}`).toBe(cells.length);
    expect(desk.tiles.every(({ x, w, h }) => x >= 0 && x + w <= COLUMNS && w >= MIN_W && h >= MIN_H), `step ${step}`).toBe(true);
    expect(settle(desk.tiles)).toEqual(desk.tiles);
    expect(new Set(desk.tiles.map((each) => each.id)).size).toBe(desk.tiles.length);
  }
});

describe("pick", () => {
  const desk: Desk = { name: "A", used: 4, tiles: [tile(1, 0, 0, 6, 6, "PORT"), tile(2, 6, 0, 6, 6, "SPY GP", true), tile(3, 0, 6, 6, 6, "SPY DCA", true), tile(4, 6, 6, 6, 6, "KO N")] };

  it("shows the stock you click in every tile that follows, each as it was, and leaves the rest", () => {
    const next = pick(desk, 1, command("NKE GP"));
    expect(shows(next)).toEqual(["PORT", "NKE GP", "NKE DCA", "KO N"]);
    expect(next.used).toBe(1);
    expect(next.tiles[1].history).toEqual([]);
  });

  it("opens what no following tile shows where it was clicked", () => {
    expect(shows(pick(desk, 1, command("NKE INS")))).toEqual(["NKE INS", "NKE GP", "NKE DCA", "KO N"]);
    expect(shows(pick(desk, 1, command("NKE DCA")))).toEqual(["PORT", "NKE GP", "NKE DCA", "KO N"]);
    expect(shows(pick(desk, 1, command("PORT RISK")))).toEqual(["PORT RISK", "SPY GP", "SPY DCA", "KO N"]);
  });

  it("shows a stock's trend where it was clicked when nothing follows", () => {
    const alone = { ...desk, tiles: desk.tiles.map((each) => ({ ...each, follows: false })) };
    expect(shows(pick(alone, 1, command("NKE GP")))).toEqual(["NKE THS", "SPY GP", "SPY DCA", "KO N"]);
  });

  it("opens a function from the list of them all as it is", () => {
    const list = { ...desk, tiles: [tile(1, 0, 0, 6, 6, "HELP"), ...desk.tiles.slice(1)] };
    expect(shows(pick(list, 1, command("AAPL GP")))).toEqual(["AAPL GP", "SPY GP", "SPY DCA", "KO N"]);
  });

  it("follows only while it shows a stock", () => {
    const away = openIn(desk, 2, command("WEI"));
    expect(isFollowing(away.tiles[1])).toBe(false);
    expect(shows(pick(away, 1, command("NKE GP")))).toEqual(["PORT", "WEI", "NKE DCA", "KO N"]);
    expect(isFollowing(goBack(away, 2).tiles[1])).toBe(true);
  });
});

describe("Back in a tile", () => {
  const desk: Desk = { name: "A", used: 1, tiles: FOUR };

  it("returns to what it showed, one step at a time", () => {
    const there = openIn(openIn(desk, 2, command("KO GP")), 2, command("KO DCA"));
    expect(there.used).toBe(2);
    expect(shows(goBack(there, 2))[1]).toBe("KO GP");
    expect(shows(goBack(goBack(goBack(there, 2), 2), 2))[1]).toBe("W");
  });

  it("adds no step for the same thing again, and keeps the last twenty", () => {
    expect(openIn(desk, 1, command("W")).tiles[0].history).toEqual([]);
    const far = Array.from({ length: 30 }, (_, i) => command(`S${i} GP`)).reduce((each, next) => openIn(each, 1, next), desk);
    expect(far.tiles[0].history).toHaveLength(HISTORY_LIMIT);
    expect(far.tiles[0].history.at(-1)).toEqual(command("S28 GP"));
  });
});

describe("saved desks", () => {
  const four = (panels: unknown, rest: object = {}) => JSON.stringify({ panels, focused: 0, history: [[], [], [], []], ...rest });
  const saved = (tiles: unknown, rest: object = {}) => JSON.stringify({ desks: [{ name: "Mine", tiles, used: 1, ...rest }], open: 0 });

  it("starts with Morning and Buying day, where tiles follow what you click", () => {
    expect(parseDesks(null, null)).toEqual(STARTING);
    expect(STARTING.desks.map(({ name }) => name)).toEqual(["Morning", "Buying day"]);
    for (const { tiles } of STARTING.desks) {
      expect(settle(tiles)).toEqual(tiles);
      expect(tiles.some(isFollowing)).toBe(true);
    }
  });

  it("round-trips, history and all", () => {
    const desks = { desks: [...STARTING.desks, openIn({ name: "Mine", tiles: TALL, used: 2 }, 3, command("^GSPC GP"))], open: 2 };
    expect(parseDesks(serializeDesks(desks), four(["HELP", "WEI", "W", "FX"]))).toEqual(desks);
  });

  it("keeps the four panels you had as the first desk, with what each showed before", () => {
    const raw = four(["HELP", "AAPL GP", "WEI", "PORT RISK"], { focused: 2, history: [["W", "BOGUS", 7, "KO THS"], [], [], []] });
    const { desks, open } = parseDesks(null, raw);
    expect(desks.map(({ name }) => name)).toEqual(["Four panels", "Morning", "Buying day"]);
    expect(open).toBe(0);
    expect(shows(desks[0])).toEqual(["HELP", "AAPL GP", "WEI", "PORT RISK"]);
    expect(boxes(desks[0].tiles)).toEqual(boxes(FOUR));
    expect(desks[0].used).toBe(3);
    expect(desks[0].tiles[0].history).toEqual([command("W"), command("KO THS")]);
  });

  it("reads four panels saved before they had a history", () => {
    expect(shows(parseDesks(null, JSON.stringify({ panels: ["HELP", "WEI", "W", "FX"], focused: 9 })).desks[0])).toEqual(["HELP", "WEI", "W", "FX"]);
  });

  it("drops what FinTerminal no longer has, but not a ticker of that name", () => {
    expect(shows(parseDesks(null, four(["ASK", "ASK GP", "BOGUS", "W"])).desks[0])).toEqual(["ASK GP", "W"]);
    expect(parseDesks(null, four(["ASK", "", 3, null])).desks).toEqual(STARTING.desks);
    expect(parseDesks(null, four(["W"])).desks).toEqual(STARTING.desks);
  });

  it("starts over from damaged data", () => {
    for (const raw of ["not json", "{}", "null", "[]", JSON.stringify({ desks: [] }), JSON.stringify({ desks: [1, { name: "A" }] })]) expect(parseDesks(raw, "not json"), raw).toEqual(STARTING);
  });

  it("puts right places that don't fit, and the same number twice", () => {
    const { desks } = parseDesks(saved([{ id: 1, command: "W", x: 0, y: 0, w: 6, h: 6 }, { id: 1, command: "FX", x: 3, y: 2, w: 40, h: 1 }, { command: "WEI", x: -4, y: "a", w: 2.5 }], { name: " ", used: 9 }), null);
    expect(desks[0].name).toBe("Desk");
    expect(boxes(desks[0].tiles)).toEqual(["1 0,0 6x6", "2 0,6 12x3", "3 0,9 6x6"]);
    expect(desks[0].used).toBe(1);
  });

  it("keeps an empty desk, and opens the last when the saved one is gone", () => {
    expect(parseDesks(saved([]), null).desks[0].tiles).toEqual([]);
    expect(parseDesks(JSON.stringify({ desks: [{ name: "A", tiles: [] }], open: 5 }), null).open).toBe(0);
  });
});
