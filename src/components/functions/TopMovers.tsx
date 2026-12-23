"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatCompact } from "@/lib/format";
import type { MoverType, Quote } from "@/lib/types";
import { quoteColumns, QuotesError } from "./quotes";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";
import { Toggle } from "./Toggle";

const REFRESH = 60_000;
const LISTS: { type: MoverType; label: string }[] = [
  { type: "gainers", label: "Gainers" },
  { type: "losers", label: "Losers" },
  { type: "actives", label: "Most active" },
];

/** One of the day's lists of US stocks. */
export const useMovers = (type: MoverType) =>
  useQuery({
    queryKey: ["movers", type],
    queryFn: async () => (await fetchApi<{ quotes: Quote[] }>(`/api/movers?type=${type}`)).quotes,
    refetchInterval: REFRESH,
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });

/** The day's top US stocks, one list at a time. */
export function TopMovers({ onOpen }: { onOpen: (command: Command) => void }) {
  const [type, setType] = useState<MoverType>("gainers");
  const { data, error } = useMovers(type);

  return (
    <div className="@container flex flex-col gap-2">
      <div role="group" aria-label="List" className="flex items-center gap-0.5">
        {LISTS.map(({ type: list, label }) => (
          <Toggle key={list} pressed={list === type} onClick={() => setType(list)}>
            {label}
          </Toggle>
        ))}
      </div>

      <QuotesError error={error} hasData={data !== undefined} />

      {data === undefined && !error && (
        <p role="status" className="text-muted">
          Loading…
        </p>
      )}
      {data?.length === 0 && (
        <p role="status" className="text-muted">
          Yahoo has no stocks on this list right now.
        </p>
      )}
      {data && data.length > 0 && (
        // Keyed, as each list has its own order until you choose one.
        <Table
          key={type}
          label={LISTS.find((list) => list.type === type)!.label}
          rows={data}
          id={({ symbol }) => symbol}
          open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
          columns={[
            { id: "name", title: "Name", left: true, className: NAME, value: ({ name }) => name, cell: ({ symbol, name }) => <StockName symbol={symbol} name={name} onOpen={onOpen} /> },
            ...quoteColumns<Quote>((quote) => quote, { loading: false, show: { change: "hidden @sm:table-cell" } }),
            { id: "volume", title: "Volume", show: "hidden @md:table-cell", value: ({ volume }) => volume || undefined, cell: ({ volume }) => (volume ? formatCompact(volume) : "—") },
          ]}
        />
      )}
    </div>
  );
}
