"use client";

import { memo, type PointerEvent, useMemo, useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatFraction, formatPercent, formatPrice } from "@/lib/format";
import { type MapSector, type MapStock, type PlacedSector, placeTiles, textSizes, tileColor } from "@/lib/heatmap";
import { shortName } from "@/lib/shortName";
import { CommandLink } from "../PageLink";
import { toneOf } from "./Move";
import { holdingLabel } from "./portfolioLook";
import { useSize } from "./useSize";

/** The box that says what's pointed at, and how far it stays from the pointer. */
const CARD = { width: 232, height: 104, away: 14 };

interface HeatmapTilesProps {
  /** What the map shows, for a screen reader. */
  label: string;
  /** What a share is of: "the S&P 500". */
  whole: string;
  /** What everything on the whole map is worth, which one sector is only part of. */
  total: number;
  sectors: MapSector[];
  onSector: (name: string) => void;
  onOpen: (command: Command) => void;
}

/** The map, at the size of its box. The table under it has the same figures, for the keyboard and a screen reader. */
export function HeatmapTiles({ label, whole, total, sectors, onSector, onOpen }: HeatmapTilesProps) {
  const [ref, { width, height }] = useSize();
  const [pointed, setPointed] = useState<{ symbol: string; x: number; y: number }>();
  const placed = useMemo(() => (width > 0 && height > 0 ? placeTiles(sectors, width, height) : []), [sectors, width, height]);
  const stock = pointed && sectors.flatMap(({ stocks }) => stocks).find(({ symbol }) => symbol === pointed.symbol);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const symbol = (e.target as HTMLElement).closest<HTMLElement>("[data-symbol]")?.dataset.symbol;
    const box = e.currentTarget.getBoundingClientRect();
    // A finger opens what it touches.
    setPointed(symbol && e.pointerType === "mouse" ? { symbol, x: e.clientX - box.left, y: e.clientY - box.top } : undefined);
  };

  return (
    <div ref={ref} role="img" aria-label={`${label}. The table lists the same.`} onPointerMove={point} onPointerLeave={() => setPointed(undefined)} className="absolute inset-0 overflow-hidden select-none">
      <Tiles placed={placed} onSector={onSector} onOpen={onOpen} />
      {stock && (
        <Card
          stock={stock}
          share={`${formatFraction(stock.value / total)} of ${whole}`}
          left={pointed.x + CARD.away + CARD.width > width ? Math.max(pointed.x - CARD.away - CARD.width, 0) : pointed.x + CARD.away}
          top={pointed.y + CARD.away + CARD.height > height ? Math.max(pointed.y - CARD.away - CARD.height, 0) : pointed.y + CARD.away}
        />
      )}
    </div>
  );
}

/** Hundreds of tiles, which moving the pointer leaves as they are. */
const Tiles = memo(function Tiles({ placed, onSector, onOpen }: { placed: PlacedSector[]; onSector: (name: string) => void; onOpen: (command: Command) => void }) {
  return placed.map(({ sector, box, titled, tiles }) => (
    <div key={sector.name}>
      {titled && (
        <button
          type="button"
          tabIndex={-1}
          title={`Only ${sector.name}`}
          onClick={() => onSector(sector.name)}
          style={{ left: box.x, top: box.y, width: box.width }}
          className="absolute flex h-5 items-center gap-1.5 text-left text-xs whitespace-nowrap hover:underline"
        >
          <span className="truncate font-semibold">{sector.name}</span>
          {sector.changePercent !== undefined && box.width > 150 && <span className={toneOf(sector.changePercent)}>{formatPercent(sector.changePercent)}</span>}
        </button>
      )}
      {tiles.map(({ stock, box }) => {
        if (box.width === 0 || box.height === 0) return null;
        const label = holdingLabel(stock.symbol, stock.name);
        const move = stock.changePercent === undefined ? "—" : formatPercent(stock.changePercent);
        const sizes = textSizes(label, move, box);
        return (
          <CommandLink
            key={stock.symbol}
            command={tickerCommand(stock.symbol)}
            onOpen={onOpen}
            tabIndex={-1}
            draggable={false}
            data-symbol={stock.symbol}
            style={{ left: box.x, top: box.y, width: box.width, height: box.height, background: tileColor(stock.changePercent) }}
            className="absolute flex flex-col items-center justify-center overflow-hidden leading-[1.2] outline-accent hover:z-1 hover:outline"
          >
            {sizes && (
              <span style={{ fontSize: sizes.label }} className="font-semibold">
                {label}
              </span>
            )}
            {sizes?.move && <span style={{ fontSize: sizes.move }}>{move}</span>}
          </CommandLink>
        );
      })}
    </div>
  ));
});

/** What's pointed at: the tile itself may be too small to say. */
function Card({ stock, share, left, top }: { stock: MapStock; share: string; left: number; top: number }) {
  const { symbol, name, sector, price, currency, changePercent } = stock;
  return (
    <div style={{ left, top, width: CARD.width }} className="pointer-events-none absolute z-2 flex flex-col gap-0.5 rounded-sm border border-border bg-panel px-2.5 py-2 text-xs shadow-lg shadow-black/25">
      <span className="truncate text-sm font-semibold">{shortName(name)}</span>
      <span className="truncate text-muted">
        {holdingLabel(symbol, name) === symbol && `${symbol} · `}
        {sector}
      </span>
      <span className="flex justify-between gap-2">
        {price !== undefined && (
          <span>
            {formatPrice(price)} {currency}
          </span>
        )}
        {changePercent !== undefined && <span className={toneOf(changePercent)}>{formatPercent(changePercent)}</span>}
      </span>
      <span className="text-muted">{share}</span>
    </div>
  );
}
