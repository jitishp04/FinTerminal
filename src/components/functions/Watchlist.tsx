"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatCompact } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { addSymbol, browserWatchlist, parseWatchlist, removeSymbol } from "@/lib/watchlist";
import type { SavedWatchlist } from "@/lib/watchlistFile";
import { QUOTE_TABLE, QuoteCells, QuotesError, useQuotes } from "./quotes";

const WATCHLIST = ["watchlist"];

/**
 * The watchlist the server keeps, shared by every W panel. A change shows at once and is saved behind it; if saving
 * fails, the list goes back and says why. The first time the server has none, the list this browser kept moves over.
 */
function useWatchlist() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: WATCHLIST, queryFn: () => fetchApi<SavedWatchlist>("/api/watchlist") });
  const save = useMutation({
    mutationFn: (symbols: string[]) =>
      fetchApi<SavedWatchlist>("/api/watchlist", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbols }) }),
    onMutate: async (symbols) => {
      await queryClient.cancelQueries({ queryKey: WATCHLIST });
      const previous = queryClient.getQueryData<SavedWatchlist>(WATCHLIST);
      queryClient.setQueryData<SavedWatchlist>(WATCHLIST, { symbols, saved: true });
      return { previous };
    },
    onError: (_error, _symbols, context) => queryClient.setQueryData(WATCHLIST, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: WATCHLIST }),
  });
  const moved = useRef(false);
  useEffect(() => {
    if (data?.saved !== false || moved.current) return;
    moved.current = true;
    const kept = browserWatchlist.read();
    if (kept !== null) save.mutate(parseWatchlist(kept), { onSuccess: () => browserWatchlist.forget() });
  }, [data, save]);
  return { symbols: data?.symbols, error, save: save.mutate, saveError: save.error };
}

/** The functions each row has a button for, opened as if "<SYM> <fn>" were typed. */
const ROW_FUNCTIONS = [
  { fn: "THS", title: "Thesis check" },
  { fn: "DCA", title: "DCA optimizer" },
];

/** Your symbols, refreshed by one batched request. W panels share the list and the request. */
export function Watchlist({ onOpen }: { onOpen: (command: Command) => void }) {
  const { symbols: saved, error: listError, save, saveError } = useWatchlist();
  const symbols = saved ?? NONE;
  const [draft, setDraft] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const { quotes, error, hasData, loading } = useQuotes(symbols);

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
        className="flex items-center gap-1.5"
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
          className="w-52 min-w-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 placeholder:text-muted focus:border-amber focus:outline-none"
        />
        <button type="submit" className="rounded-sm px-1.5 py-0.5 text-muted hover:bg-border hover:text-foreground">
          Add
        </button>
        {(addError ?? saveError) && (
          <p role="alert" title={saveError?.message} className="min-w-0 truncate text-down">
            {addError ?? `Couldn't save: ${saveError?.message}`}
          </p>
        )}
      </form>

      <QuotesError error={error} hasData={hasData} />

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
        <table className={QUOTE_TABLE}>
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th scope="col" className="text-left">
                Symbol
              </th>
              <th scope="col">Last</th>
              <th scope="col">Change</th>
              <th scope="col">% Change</th>
              <th scope="col" className="hidden @md:table-cell">
                Volume
              </th>
              <th scope="col">
                <span className="sr-only">Open in</span>
              </th>
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {symbols.map((symbol) => (
              <Row
                key={symbol}
                symbol={symbol}
                quote={quotes.get(symbol)}
                loading={loading}
                missing={error ? "—" : "No data"}
                onOpen={onOpen}
                onRemove={() => save(removeSymbol(symbols, symbol))}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** No symbols yet, as one array, so the quotes query's key stays the same while the list loads. */
const NONE: string[] = [];

interface RowProps {
  symbol: string;
  quote?: Quote;
  loading: boolean;
  /** Shown as the last price when there's no quote. */
  missing: string;
  onOpen: (command: Command) => void;
  onRemove: () => void;
}

function Row({ symbol, quote, loading, missing, onOpen, onRemove }: RowProps) {
  return (
    <tr onClick={() => onOpen(tickerCommand(symbol))} className="cursor-pointer hover:bg-border">
      <td className="text-left">
        {/* Tells screen readers the row opens something; the click bubbles up to the row. */}
        <button
          type="button"
          title={quote?.name}
          className="font-semibold text-amber focus-visible:outline focus-visible:outline-amber"
        >
          {symbol}
        </button>
      </td>
      <QuoteCells quote={quote} loading={loading} missing={missing} />
      <td className="hidden @md:table-cell">{quote?.volume ? formatCompact(quote.volume) : "—"}</td>
      <td className="w-px">
        <div className="flex gap-0.5">
          {ROW_FUNCTIONS.map(({ fn, title }) => (
            <button
              key={fn}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen({ fn, symbol, args: [] });
              }}
              aria-label={`${title} for ${symbol}`}
              title={`${title} for ${symbol}`}
              className="rounded-sm border border-border px-1 text-xs text-muted hover:border-amber hover:text-amber focus-visible:outline focus-visible:outline-amber"
            >
              {fn}
            </button>
          ))}
        </div>
      </td>
      <td className="w-px">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${symbol}`}
          title={`Remove ${symbol}`}
          className="rounded-sm px-1 text-muted hover:bg-border hover:text-down"
        >
          ×
        </button>
      </td>
    </tr>
  );
}
