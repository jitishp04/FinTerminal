"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { localDate } from "@/lib/changes";
import { fetchApi } from "@/lib/fetchApi";
import { formatInteger, formatPrice } from "@/lib/format";
import type { Portfolio } from "@/lib/portfolio";
import { type Choice, doubt, type ImportChange, type ImportFile, type ImportRow, type Listing, planImport, readExport } from "@/lib/portfolioImport";
import type { Match, MatchRow } from "@/lib/portfolioMatch";
import { BUTTON, EDGED, FIELD, formatShares, PRIMARY } from "./portfolioLook";
import { NAME, Table } from "./Table";

export interface PickedFile extends ImportFile {
  name: string;
  /** The day the file was made, e.g. "2026-12-22". */
  date: string;
}

/** Picks a file and reads it, here in the browser. */
export function ImportButton({ onRead, onError }: { onRead: (file: PickedFile) => void; onError: (error: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  async function read(file: File) {
    const result = readExport(await file.arrayBuffer());
    if (result.ok) onRead({ currency: result.currency, rows: result.rows, name: file.name, date: localDate(new Date(file.lastModified)) });
    else onError(result.error);
  }
  return (
    <>
      <button type="button" onClick={() => input.current?.click()} className={EDGED}>
        Import a file
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        aria-label="Your broker's file"
        className="hidden"
        onChange={(e) => {
          const [file] = e.target.files ?? [];
          if (file) void read(file);
          // So the same file can be picked again.
          e.target.value = "";
        }}
      />
    </>
  );
}

const match = (currency: string, rows: MatchRow[]) =>
  fetchApi<{ matches: Match[] }>("/api/portfolio/match", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currency, rows }) }).then(({ matches }) => matches);

/** Only what matching takes: not how many shares, or what they cost. */
const toMatch = ({ isin, ticker, market, currency, price }: ImportRow, symbol?: string): MatchRow => ({ isin, ticker, market, currency, price, ...(symbol && { symbol }) });

interface PortfolioImportProps {
  portfolio: Portfolio;
  file: PickedFile;
  busy: boolean;
  onSave: (portfolio: Portfolio, count: number) => void;
  onCancel: () => void;
}

/** What saving the file would change. Nothing is saved until you say so. */
export function PortfolioImport({ portfolio, file, busy, onSave, onCancel }: PortfolioImportProps) {
  const saved = new Map(portfolio.holdings.flatMap((each) => (each.isin ? [[each.isin, each] as const] : [])));
  const { data: matches, error } = useQuery({
    // A picked file is matched once: picking it again is a new one.
    queryKey: ["portfolio-match", file],
    queryFn: () => match(file.currency, file.rows.map((row) => toMatch(row, saved.get(row.isin)?.own ? undefined : saved.get(row.isin)?.symbol))),
    staleTime: Infinity,
    gcTime: 0,
  });
  // What you chose, over what was matched.
  const [chosen, setChosen] = useState<ReadonlyMap<string, Choice>>(new Map());
  const [changing, setChanging] = useState<string | null>(null);
  const [keepGone, setKeepGone] = useState(false);

  if (!matches) {
    return (
      <div className="flex flex-col items-start gap-2">
        {error ? (
          <p role="alert" className="text-warn">
            Couldn&apos;t match the holdings: {error.message}
          </p>
        ) : (
          <p role="status" className="text-muted">
            Finding {file.rows.length} holdings on Yahoo…
          </p>
        )}
        <button type="button" onClick={onCancel} className={BUTTON}>
          Cancel
        </button>
      </div>
    );
  }

  const matched = new Map(matches.map((each) => [each.isin, each]));
  const choices = new Map(
    file.rows.flatMap(({ isin }) => {
      const choice = chosen.get(isin) ?? matched.get(isin)?.listing ?? (saved.get(isin)?.own ? "own" : undefined);
      return choice ? [[isin, choice] as const] : [];
    }),
  );
  const open = file.rows.filter(({ isin }) => !choices.has(isin));
  const result = planImport(portfolio, file, choices, keepGone, file.date);
  const changes = result.ok ? result.plan.changes : [];
  const changeOf = (isin: string) => changes.find(({ row }) => row.isin === isin);
  const count = (kind: ImportChange["kind"]) => changes.filter((each) => each.kind === kind).length;
  const gone = result.ok ? result.plan.gone : [];
  const inFile = file.rows.reduce((sum, { shares, price }) => sum + shares * price, 0);
  const onYahoo = file.rows.reduce((sum, { isin, shares, price }) => {
    const choice = choices.get(isin);
    return sum + shares * ((typeof choice === "object" ? choice.price : undefined) ?? price);
  }, 0);

  return (
    <div className="@container flex flex-col gap-2">
      <p>
        <span className="font-semibold">{file.name}</span>
        <span className="text-muted">
          : {file.rows.length} holdings. {count("new")} new, {count("changed")} changed, {count("same")} the same, {gone.length} saved but not in the file.
        </span>
      </p>
      <p className="text-muted">
        The file values them at {formatInteger(inFile)} {file.currency}. At Yahoo&apos;s prices now they&apos;re {formatInteger(onYahoo)}.
      </p>
      {open.length > 0 && (
        <p role="status" className="text-warn">
          Yahoo has no clear match for {open.map(({ name }) => name).join(", ")}. Choose one below.
        </p>
      )}
      {!result.ok && (
        <p role="alert" className="text-warn">
          {result.error}
        </p>
      )}

      {/* What still needs a ticker comes first. */}
      <Table
        label="Holdings in the file"
        rows={[...open, ...file.rows.filter((row) => !open.includes(row))]}
        id={({ isin }) => isin}
        columns={[
          { id: "name", title: "In the file", left: true, className: `${NAME} min-w-28 truncate`, value: ({ name }) => name, cell: ({ name, isin }) => <span title={`${name}, ${isin}`}>{name}</span> },
          {
            id: "ticker",
            title: "Ticker",
            left: true,
            value: ({ isin }) => {
              const choice = choices.get(isin);
              return typeof choice === "object" ? choice.symbol : undefined;
            },
            cell: ({ isin, name }) => (
              <>
                <TickerCell choice={choices.get(isin)} />
                {choices.has(isin) && changing !== isin && (
                  <button type="button" aria-label={`Change ${name}'s ticker`} onClick={() => setChanging(isin)} className={`${BUTTON} py-0! text-xs`}>
                    Change
                  </button>
                )}
              </>
            ),
          },
          {
            id: "shares",
            title: "Shares",
            value: ({ shares }) => shares,
            cell: ({ isin, shares }) => {
              const before = changeOf(isin)?.before?.shares;
              return (
                <>
                  {before !== undefined && before !== shares && <span className="text-muted">{formatShares(before)} → </span>}
                  {formatShares(shares)}
                </>
              );
            },
          },
          {
            id: "cost",
            title: "Avg cost",
            show: "hidden @3xl:table-cell",
            value: ({ cost }) => cost,
            cell: ({ cost, currency }) => (
              <>
                {cost === undefined ? "—" : formatPrice(cost)} <span className="text-xs text-muted">{currency}</span>
              </>
            ),
          },
          { id: "paid", title: `Avg cost, ${file.currency}`, show: "hidden @2xl:table-cell", value: ({ paid }) => paid, cell: ({ paid }) => (paid === undefined ? "—" : formatPrice(paid)) },
          {
            id: "status",
            title: "Status",
            left: true,
            show: "hidden @sm:table-cell",
            value: ({ isin }) => changeOf(isin)?.kind,
            cell: ({ isin }) => {
              const kind = changeOf(isin)?.kind;
              return kind ? <span className={kind === "same" ? "text-muted" : "text-warn"}>{{ new: "New", changed: "Changed", same: "Same" }[kind]}</span> : "—";
            },
          },
        ]}
        under={(row) => {
          const choice = choices.get(row.isin);
          const problem = typeof choice === "object" ? doubt(row, choice) : undefined;
          const choosing = !choice || changing === row.isin;
          return (
            (problem || choosing) && (
              <>
                {problem && (
                  <p className="text-warn">
                    Check {row.name}: {problem}
                  </p>
                )}
                {choosing && (
                  <Chooser
                    row={row}
                    currency={file.currency}
                    others={matched.get(row.isin)?.others ?? []}
                    onKeep={choice && (() => setChanging(null))}
                    onChoose={(next) => {
                      setChosen(new Map(chosen).set(row.isin, next));
                      setChanging(null);
                    }}
                  />
                )}
              </>
            )
          );
        }}
      />

      {gone.length > 0 && (
        <label className="flex items-baseline gap-1.5">
          <input type="checkbox" checked={!keepGone} onChange={(e) => setKeepGone(!e.target.checked)} className="accent-accent" />
          <span>
            Remove what isn&apos;t in the file: {gone.map(({ symbol }) => symbol).join(", ")}
          </span>
        </label>
      )}
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!result.ok || open.length > 0 || busy}
          onClick={() => result.ok && onSave(result.plan.portfolio, file.rows.length)}
          className={PRIMARY}
        >
          Save {file.rows.length} holdings
        </button>
        <button type="button" onClick={onCancel} className={BUTTON}>
          Cancel
        </button>
      </div>
      <p className="text-xs text-muted">Nothing is saved until you press Save. The file has no cash in it, so cash you&apos;ve added stays as it is.</p>
    </div>
  );
}

function TickerCell({ choice }: { choice?: Choice }) {
  if (!choice) return <span className="text-warn">Choose</span>;
  if (choice === "own") return <span className="text-muted">The file&apos;s price</span>;
  return (
    <span title={choice.name}>
      <span className="font-semibold">{choice.symbol}</span> <span className="hidden text-xs text-muted @2xl:inline">{[choice.exchange, choice.currency].filter(Boolean).join(", ")}</span>
    </span>
  );
}

interface ChooserProps {
  row: ImportRow;
  currency: string;
  others: Listing[];
  onChoose: (choice: Choice) => void;
  /** Leaves the row as it is. Undefined while it has no match. */
  onKeep?: () => void;
}

/** Picks a row's ticker: one Yahoo offered, one you type, or none, for a price of your own. */
function Chooser({ row, currency, others, onChoose, onKeep }: ChooserProps) {
  const [typed, setTyped] = useState("");
  const look = useMutation({
    mutationFn: async (symbol: string) => {
      const [{ listing }] = await match(currency, [toMatch(row, symbol)]);
      if (!listing) throw new Error(`Yahoo has no ${symbol}.`);
      return listing;
    },
    onSuccess: onChoose,
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const symbol = typed.trim().toUpperCase();
    if (symbol) look.mutate(symbol);
  }
  return (
    <form onSubmit={submit} className="mb-1 flex flex-wrap items-center gap-1.5 rounded-sm bg-panel px-1.5 py-1">
      {others.map((each) => (
        <button key={each.symbol} type="button" title={doubt(row, each)} onClick={() => onChoose(each)} className={EDGED}>
          {each.symbol} <span className="text-xs">{[each.exchange, each.currency].filter(Boolean).join(", ")}</span>
        </button>
      ))}
      <input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        aria-label={`${row.name}'s ticker on Yahoo`}
        placeholder="Yahoo's ticker"
        autoComplete="off"
        spellCheck={false}
        className={`${FIELD} w-32`}
      />
      <button type="submit" disabled={look.isPending} className={BUTTON}>
        {look.isPending ? "Looking…" : "Use it"}
      </button>
      <button type="button" onClick={() => onChoose("own")} className={BUTTON}>
        Keep the file&apos;s price, {formatPrice(row.price)} {currency}
      </button>
      {onKeep && (
        <button type="button" onClick={onKeep} className={BUTTON}>
          Cancel
        </button>
      )}
      {look.error && (
        <span role="alert" className="text-warn">
          {look.error.message}
        </span>
      )}
    </form>
  );
}
