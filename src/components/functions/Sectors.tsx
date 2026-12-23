"use client";

import { type Command, tickerCommand } from "@/lib/commands";
import { SECTORS } from "@/lib/monitors";
import { MoveBar } from "./Move";
import { quoteColumns, QuotesError, useQuotes } from "./quotes";
import { halfYearColumn, useLines } from "./SmallLine";
import { ListedName } from "./StockName";
import { type Column, Table } from "./Table";

export const SECTOR_SYMBOLS = SECTORS.map((sector) => sector.symbol);

type Sector = (typeof SECTORS)[number];

/** The 11 US sectors by the day's move, as bars, with more about each where there's room. */
export function Sectors({ onOpen }: { onOpen: (command: Command) => void }) {
  const { quotes, error, hasData, loading } = useQuotes(SECTOR_SYMBOLS);
  const lines = useLines(SECTOR_SYMBOLS);
  const quoteOf = ({ symbol }: Sector) => quotes.get(symbol);
  const moveOf = (sector: Sector) => quoteOf(sector)?.changePercent;
  const moves = SECTORS.map((sector) => moveOf(sector) ?? 0);
  const range: [number, number] = [Math.min(0, ...moves), Math.max(0, ...moves)];
  const [last, change, percent] = quoteColumns(quoteOf, { loading, show: { change: "hidden @2xl:table-cell" } });
  const bar: Column<Sector> = { id: "bar", title: "Bar", untitled: true, className: "w-full min-w-16 @4xl:w-2/5", cell: (sector) => <MoveBar move={moveOf(sector) ?? 0} range={range} className="w-full" /> };

  return (
    <div className="@container flex flex-col gap-2">
      <QuotesError error={error} hasData={hasData} />
      <Table
        label="US sectors"
        rows={SECTORS}
        id={({ symbol }) => symbol}
        start={{ by: percent.id, descending: true }}
        open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
        columns={[
          { id: "name", title: "Sector", left: true, value: ({ name }) => name, cell: ({ symbol, name }) => <ListedName symbol={symbol} name={name} note={symbol} onOpen={onOpen} /> },
          bar,
          percent,
          change,
          { ...last, show: "hidden @md:table-cell" },
          halfYearColumn(lines, (sector: Sector) => quoteOf(sector)?.price, "hidden @2xl:table-cell"),
        ]}
      />
    </div>
  );
}
