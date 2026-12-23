"use client";

import { useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatCompact } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { addSymbol, removeSymbol } from "@/lib/watchlist";
import { EDGED, FIELD } from "./portfolioLook";
import { quoteColumns, QuotesError, useQuotes } from "./quotes";
import { signalColumns, useSignals } from "./signals";
import { SmallLine, useLines } from "./SmallLine";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";
import { useWatchlist } from "./useWatchlist";

/** Your symbols, refreshed by one batched request. Wherever it's shown, the list and the request are shared. */
export function Watchlist({ onOpen }: { onOpen: (command: Command) => void }) {
  const { symbols: saved, error: listError, save, saveError } = useWatchlist();
  const symbols = saved ?? NONE;
  const [draft, setDraft] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const { quotes, error, hasData, loading } = useQuotes(symbols);
  const lines = useLines(symbols);
  const signals = useSignals(symbols);

  function add() {
    if (!draft.trim() || !saved) return;
    const result = addSymbol(symbols, draft);
    if (!result.ok) {
      setAddError(result.error);
      return;
    }
    save(result.symbols);
    setDraft("");
  }

  return (
    <div className="@container flex flex-col gap-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="flex flex-wrap items-center gap-1.5"
      >
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setAddError(null);
          }}
          aria-label="Symbol to add"
          aria-invalid={addError !== null}
          placeholder="Add a symbol, e.g. TSLA"
          autoComplete="off"
          spellCheck={false}
          className={`${FIELD} w-52`}
        />
        <button type="submit" className={EDGED}>
          Add
        </button>
        {(addError ?? saveError) && (
          <p role="alert" title={saveError?.message} className="text-down">
            {addError ?? `Couldn't save: ${saveError?.message}`}
          </p>
        )}
      </form>

      <QuotesError error={error} hasData={hasData} />
      {signals.problems.map((problem) => (
        <p key={problem} role="status" className="text-warn">
          {problem}
        </p>
      ))}

      {!saved ? (
        listError ? (
          <p role="alert" className="text-down">
            Couldn&apos;t load your watchlist: {listError.message}
          </p>
        ) : (
          <p role="status" className="text-muted">
            Loading your watchlist…
          </p>
        )
      ) : symbols.length === 0 ? (
        <p role="status" className="text-muted">
          Your watchlist is empty. Add a symbol above.
        </p>
      ) : (
        <Table
          label="Watchlist"
          rows={symbols.map((symbol) => ({ symbol, quote: quotes.get(symbol) }))}
          id={({ symbol }) => symbol}
          open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
          columns={[
            { id: "name", title: "Name", left: true, className: NAME, value: ({ symbol, quote }) => quote?.name ?? symbol, cell: ({ symbol, quote }) => <StockName symbol={symbol} name={quote?.name} onOpen={onOpen} /> },
            { id: "line", title: "6 months", show: "hidden @2xl:table-cell", className: "w-px", cell: ({ symbol }) => <SmallLine closes={lines[symbol]} /> },
            ...quoteColumns<{ symbol: string; quote?: Quote }>(({ quote }) => quote, { loading, missing: error ? "—" : "No data", show: { change: "hidden @md:table-cell" } }),
            { id: "volume", title: "Volume", show: "hidden @3xl:table-cell", value: ({ quote }) => quote?.volume || undefined, cell: ({ quote }) => (quote?.volume ? formatCompact(quote.volume) : <span className="text-muted">—</span>) },
            ...signalColumns<{ symbol: string; quote?: Quote }>(signals, onOpen, { trend: "hidden @lg:table-cell", zone: "hidden @xl:table-cell" }),
            {
              id: "remove",
              title: "Remove",
              untitled: true,
              className: "w-px",
              cell: ({ symbol }) => (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    save(removeSymbol(symbols, symbol));
                  }}
                  aria-label={`Remove ${symbol}`}
                  title={`Remove ${symbol}`}
                  className="rounded-sm px-1 text-muted hover:bg-hover hover:text-down focus-visible:outline focus-visible:outline-accent"
                >
                  ×
                </button>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

/** No symbols yet, as one array, so the quotes query's key stays the same while the list loads. */
const NONE: string[] = [];
