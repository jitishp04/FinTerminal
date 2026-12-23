"use client";

import { type CSSProperties, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Command } from "@/lib/commands";
import { COLUMNS, type Desk, type Direction, drop, move, resize, ROWS, type Tile } from "@/lib/desks";
import { DeskTile, tileTitle } from "./DeskTile";

const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
const WIDER: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

interface Drag {
  id: number;
  sizing: boolean;
  /** Where the pointer went down, and the tiles then: each step is worked out from these. */
  x: number;
  y: number;
  start: Tile[];
  tiles: Tile[];
}

interface TilesProps {
  desk: Desk;
  arranging: boolean;
  onUse: (id: number) => void;
  onPick: (id: number, command: Command) => void;
  onBack: (id: number) => void;
  /** The tiles after one was moved, sized or set to follow, and which one. */
  onArrange: (tiles: Tile[], id: number) => void;
  onRemove: (id: number) => void;
}

/**
 * A desk's tiles on their grid, whose rows fill the window. Where a window is too narrow for the narrowest of them to be
 * read, they go in two columns instead, in the same order. While arranging they're always in their places.
 */
export function Tiles({ desk, arranging, onUse, onPick, onBack, onArrange, onRemove }: TilesProps) {
  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const tiles = drag?.tiles ?? desk.tiles;
  const narrowest = Math.min(...desk.tiles.map(({ w }) => w));
  const rows = Math.max(ROWS, ...tiles.map(({ y, h }) => y + h));
  const [cells, place] = arranging
    ? ["h-(--height) grid-cols-12 grid-rows-(--rows)", "[grid-area:var(--place)]"]
    : narrowest === 3
      ? ["grid-cols-2 @[90rem]:h-(--height) @[90rem]:grid-cols-12 @[90rem]:grid-rows-(--rows)", "[grid-area:var(--narrow)] @[90rem]:[grid-area:var(--place)]"]
      : ["grid-cols-2 @[68rem]:h-(--height) @[68rem]:grid-cols-12 @[68rem]:grid-rows-(--rows)", "[grid-area:var(--narrow)] @[68rem]:[grid-area:var(--place)]"];

  /** The pointer's cell. */
  function cellAt(x: number, y: number) {
    const { left, top, width } = grid.current!.getBoundingClientRect();
    const row = parseFloat(getComputedStyle(grid.current!).gridTemplateRows) + 1;
    return { x: ((x - left) / (width + 1)) * COLUMNS, y: (y - top) / row };
  }

  // On the window, so a tile can move in the page while it's dragged.
  const onMove = useEffectEvent((e: PointerEvent) => {
    if (!drag) return;
    const { id, sizing, start } = drag;
    const tile = start.find((each) => each.id === id)!;
    const from = cellAt(drag.x, drag.y);
    const to = cellAt(e.clientX, e.clientY);
    const next = sizing
      ? resize(start, id, tile.w + Math.round(to.x - from.x), tile.h + Math.round(to.y - from.y))
      : to.x < 0 || to.x >= COLUMNS || to.y < 0
        ? start
        : drop(start, id, Math.floor(to.x), Math.floor(to.y), Math.floor(from.x) - tile.x);
    if (JSON.stringify(next) !== JSON.stringify(drag.tiles)) setDrag({ ...drag, tiles: next });
  });
  const onEnd = useEffectEvent((e: PointerEvent) => {
    if (drag && e.type === "pointerup" && drag.tiles !== drag.start) onArrange(drag.tiles, drag.id);
    setDrag(null);
  });
  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    // Lets go of the tile, and goes on arranging.
    e.preventDefault();
    setDrag(null);
  });
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const stop = new AbortController();
    const { signal } = stop;
    window.addEventListener("pointermove", onMove, { signal });
    window.addEventListener("pointerup", onEnd, { signal });
    window.addEventListener("pointercancel", onEnd, { signal });
    window.addEventListener("keydown", onEscape, { signal, capture: true });
    return () => stop.abort();
  }, [dragging]);

  function onKeyDown(e: React.KeyboardEvent, { id, w, h }: Tile) {
    // Not from a button in it.
    if (!arranging || e.target !== e.currentTarget || e.ctrlKey || e.altKey || e.metaKey) return;
    const direction = ARROWS[e.key];
    if (direction) {
      e.preventDefault();
      const [wider, taller] = WIDER[direction];
      onArrange(e.shiftKey ? resize(desk.tiles, id, w + wider, h + taller) : move(desk.tiles, id, direction), id);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onRemove(id);
    }
  }

  const held = drag && tiles.find(({ id }) => id === drag.id);
  const told = held ?? desk.tiles.find(({ id }) => id === desk.used);
  return (
    <>
      <div
        ref={grid}
        style={{ "--height": `${(rows / ROWS) * 100}%`, "--rows": `repeat(${rows}, minmax(2.75rem, 1fr))` } as CSSProperties}
        className={`grid auto-rows-[3.25rem] gap-px [--row:2px] ${cells} ${dragging ? "select-none" : ""}`}
      >
        {tiles.map((tile) => (
          <DeskTile
            key={tile.id}
            tile={tile}
            used={tile.id === (drag?.id ?? desk.used)}
            arranging={arranging}
            held={drag?.id === tile.id}
            className={place}
            style={{ "--place": `${tile.y + 1} / ${tile.x + 1} / span ${tile.h} / span ${tile.w}`, "--narrow": `span ${tile.h} / span ${tile.w > (COLUMNS * 2) / 3 ? 2 : 1}` } as CSSProperties}
            onUse={() => onUse(tile.id)}
            onOpen={(command) => onPick(tile.id, command)}
            onBack={() => onBack(tile.id)}
            onKeyDown={(e) => onKeyDown(e, tile)}
            onGrab={(e, sizing) => setDrag({ id: tile.id, sizing, x: e.clientX, y: e.clientY, start: desk.tiles, tiles: desk.tiles })}
            onFollow={(follows) => onArrange(desk.tiles.map((each) => (each.id === tile.id ? { ...each, follows } : each)), tile.id)}
            onRemove={() => onRemove(tile.id)}
          />
        ))}
      </div>
      {/* For a screen reader, where a tile is after each step. */}
      <p role="status" className="sr-only">
        {arranging && told && `${tileTitle(told.command)}: column ${told.x + 1}, row ${told.y + 1}, ${told.w} wide, ${told.h} high`}
      </p>
    </>
  );
}
