"use client";

import { type Command, tickerCommand } from "@/lib/commands";
import { formatPercent } from "@/lib/format";
import { marketsInShort } from "@/lib/marketsToday";
import { WORLD_INDICES } from "@/lib/monitors";
import type { MoverType, Quote } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { toneOf } from "./Move";
import { Part } from "./Part";
import { QuoteMonitor } from "./QuoteMonitor";
import { QuotesError, useQuotes } from "./quotes";
import { SECTOR_SYMBOLS, Sectors } from "./Sectors";
import { NAME, Table } from "./Table";
import { useMovers } from "./TopMovers";

type OnOpen = (command: Command) => void;

/** This page's own code, for a part that crashes to clear with. */
const PAGE = "WEI";
const INDEX_SYMBOLS = WORLD_INDICES.flatMap(({ items }) => items.map(({ symbol }) => symbol));
/** How many of the biggest gains and falls. The Movers tab has them all. */
const MOVES = 5;

/** How markets are doing: a sentence, the world's indices, the US sectors and the biggest moves. */
export function MarketsToday({ onOpen }: { onOpen: OnOpen }) {
  return (
    <div className="@container flex flex-col gap-3">
      <InShort />
      <div className="grid gap-x-8 gap-y-5 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Part title="Indices" command={PAGE}>
          <QuoteMonitor groups={WORLD_INDICES} onOpen={onOpen} />
        </Part>
        <div className="flex min-w-0 flex-col gap-5">
          <Part title="US sectors" command={PAGE}>
            <Sectors onOpen={onOpen} />
          </Part>
          <Part
            title="Biggest moves in the US"
            command={PAGE}
            more={
              <CommandLink command={{ fn: "MOST", args: [] }} onOpen={onOpen} className="text-xs text-link hover:underline">
                All movers
              </CommandLink>
            }
          >
            <div className="grid grid-cols-2 gap-x-6">
              <Moves type="gainers" title="Up" onOpen={onOpen} />
              <Moves type="losers" title="Down" onOpen={onOpen} />
            </div>
          </Part>
        </div>
      </div>
    </div>
  );
}

function InShort() {
  const indices = useQuotes(INDEX_SYMBOLS);
  const sectors = useQuotes(SECTOR_SYMBOLS);
  if (indices.loading || sectors.loading) {
    return (
      <p role="status" className="text-muted">
        Loading prices…
      </p>
    );
  }
  return <p className="text-base">{marketsInShort(new Map([...indices.quotes, ...sectors.quotes]), new Date(indices.updatedAt))}</p>;
}

function Moves({ type, title, onOpen }: { type: MoverType; title: string; onOpen: OnOpen }) {
  const { data, error } = useMovers(type);
  if (!data) {
    return error ? (
      <QuotesError error={error} hasData={false} />
    ) : (
      <p role="status" className="text-muted">
        Loading…
      </p>
    );
  }
  return (
    <Table<Quote>
      label={title}
      rows={data.slice(0, MOVES)}
      id={({ symbol }) => symbol}
      open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
      columns={[
        {
          id: "name",
          title,
          left: true,
          className: NAME,
          value: ({ name }) => name,
          cell: ({ symbol, name }) => (
            <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} title={`${symbol}: ${name}`} className="block truncate font-semibold focus-visible:outline focus-visible:outline-accent">
              {name}
            </CommandLink>
          ),
        },
        { id: "percent", title: "Change %", value: ({ changePercent }) => changePercent, cell: ({ changePercent = 0 }) => <span className={toneOf(changePercent)}>{formatPercent(changePercent)}</span> },
      ]}
    />
  );
}
