"use client";

import { useMemo } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatUpdated } from "@/lib/format";
import type { MonitorGroup, MonitorItem } from "@/lib/monitors";
import { quoteColumns, QuotesError, useQuotes } from "./quotes";
import { halfYearColumn, useLines } from "./SmallLine";
import { ListedName } from "./StockName";
import { NAME, Table } from "./Table";

interface QuoteMonitorProps {
  groups: MonitorGroup[];
  onOpen: (command: Command) => void;
}

/** A fixed list of instruments, a table for each of its groups, side by side where there's room. */
export function QuoteMonitor({ groups, onOpen }: QuoteMonitorProps) {
  const symbols = useMemo(() => groups.flatMap((group) => group.items.map((item) => item.symbol)), [groups]);
  const { quotes, error, hasData, loading, updatedAt } = useQuotes(symbols);
  const lines = useLines(symbols);
  const quoteOf = ({ symbol }: MonitorItem) => quotes.get(symbol);
  const several = groups.length > 1;

  return (
    <div className="flex flex-col gap-2">
      <QuotesError error={error} hasData={hasData} />
      <div className={several ? "columns-[34rem] gap-x-10" : ""}>
        {groups.map(({ title, items }) => (
          <div key={title} className="@container mb-6 break-inside-avoid last:mb-0">
            <Table
              label={title}
              titled={several}
              rows={items}
              id={({ symbol }) => symbol}
              open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
              columns={[
                { id: "name", title, left: true, className: NAME, value: ({ name }) => name, cell: ({ symbol, name, unit }) => <ListedName symbol={symbol} name={name} note={unit} onOpen={onOpen} /> },
                halfYearColumn(lines, (item: MonitorItem) => quoteOf(item)?.price, "hidden @xl:table-cell"),
                ...quoteColumns(quoteOf, { loading, decimals: ({ decimals }) => decimals, show: { change: "hidden @sm:table-cell" } }),
                {
                  id: "time",
                  title: "Time",
                  show: "hidden @md:table-cell",
                  className: "min-w-14 text-muted",
                  value: (item) => quoteOf(item)?.time,
                  cell: (item) => {
                    const time = quoteOf(item)?.time;
                    return time === undefined ? "—" : formatUpdated(time, new Date(updatedAt));
                  },
                },
              ]}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
