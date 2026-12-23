"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { INSIDER_FILTERS } from "@/lib/filings";
import { formatCompact, formatDay, formatInteger, formatPrice } from "@/lib/format";
import { codeName } from "@/lib/form4";
import type { InsiderTrade, InsiderTrades } from "@/lib/types";
import { FilingsList } from "./FilingsList";
import { QuoteLine } from "./QuoteLine";
import { SourceError } from "./SourceError";
import { NAME, Table } from "./Table";
import { Toggle } from "./Toggle";

// The server keeps a company's list for an hour, and each filing for a day.
const STALE_AFTER = 60 * 60_000;

type View = "trades" | "filings";

/** INS: what insiders bought and sold, from their Form 4s, or the list of their filings. */
export function InsiderActivity({ symbol }: { symbol: string }) {
  const [view, setView] = useState<View>("trades");
  const controls = (
    <div role="group" aria-label="View" className="flex items-center gap-0.5">
      <Toggle pressed={view === "trades"} onClick={() => setView("trades")}>
        Trades
      </Toggle>
      <Toggle pressed={view === "filings"} onClick={() => setView("filings")}>
        Filings
      </Toggle>
    </div>
  );
  if (view === "filings") return <FilingsList symbol={symbol} filters={INSIDER_FILTERS} controls={controls} />;
  return (
    <div className="@container flex flex-col gap-3">
      <QuoteLine symbol={symbol} />
      {controls}
      <Trades symbol={symbol} />
    </div>
  );
}

function Trades({ symbol }: { symbol: string }) {
  const trades = useQuery({
    queryKey: ["insider-trades", symbol],
    queryFn: () => fetchApi<InsiderTrades>(`/api/insider-trades?symbol=${encodeURIComponent(symbol)}`),
    staleTime: STALE_AFTER,
  });

  if (trades.isPending) {
    return (
      <p role="status" className="text-muted">
        Reading Form 4 filings… The first time takes a few seconds: each filing is a request to the SEC.
      </p>
    );
  }
  if (trades.isError) return <SourceError error={trades.error} />;

  const { trades: rows, filings, skipped, aboutOthers, since } = trades.data;
  if (filings === 0 || rows.length === 0) {
    return (
      <p role="status" className="text-muted">
        {filings === 0
          ? `No Form 4 filings in ${symbol}'s recent SEC filings.`
          : `${symbol}'s latest ${filings} Form 4 filings have no common-stock trades of its own.`}
      </p>
    );
  }
  return (
    <>
      <p className="text-muted">
        {formatInteger(rows.length)} trades in the latest {filings} Form 4 filings{since && `, back to ${formatDay(since)}`}.
        {skipped > 0 && <span className="text-warn"> {skipped === 1 ? "1 filing" : `${skipped} filings`} couldn&apos;t be read.</span>}
      </p>
      <Table
        label="Insider trades"
        rows={rows.map((trade, i) => ({ ...trade, id: `${trade.url}-${i}`, value: trade.price ? trade.shares * trade.price : undefined }))}
        id={({ id }) => id}
        columns={[
          { id: "date", title: "Date", left: true, show: "hidden @xl:table-cell", value: ({ date }) => date, cell: (trade) => <FilingLink {...trade} /> },
          {
            id: "insider",
            title: "Insider",
            left: true,
            className: NAME,
            value: ({ insider }) => insider,
            cell: ({ insider, role, direct }) => (
              <span title={insider} className="flex flex-col @3xl:flex-row @3xl:items-baseline @3xl:gap-2">
                <span className="truncate font-semibold">{insider}</span>
                <span title={role} className="truncate text-xs text-muted">
                  {[role, direct ? undefined : "indirect"].filter(Boolean).join(", ")}
                </span>
              </span>
            ),
          },
          {
            id: "what",
            title: "What",
            left: true,
            // In a narrow panel it may wrap, and the date sits under it.
            className: "min-w-24 whitespace-normal @xl:whitespace-nowrap",
            value: ({ code }) => codeName(code),
            cell: (trade) => (
              <>
                {codeName(trade.code)}
                <span className="block text-xs @xl:hidden">
                  <FilingLink {...trade} />
                </span>
              </>
            ),
          },
          { id: "shares", title: "Shares", value: ({ acquired, shares }) => (acquired ? shares : -shares), cell: ({ code, acquired, shares }) => <span className={TONE[code]}>{`${acquired ? "+" : "-"}${formatInteger(shares)}`}</span> },
          { id: "price", title: "Price", show: "hidden @xl:table-cell", value: ({ price }) => price, cell: ({ price }) => (price === undefined ? "—" : formatPrice(price, 2)) },
          { id: "value", title: "Value", value: ({ value }) => value, cell: ({ value }) => (value === undefined ? "—" : `$${formatCompact(value)}`) },
          { id: "after", title: "Held after", show: "hidden @2xl:table-cell", className: "text-muted", value: ({ sharesAfter }) => sharesAfter, cell: ({ sharesAfter }) => (sharesAfter === undefined ? "—" : formatInteger(sharesAfter)) },
        ]}
      />
      <p className="max-w-[90ch] text-xs text-muted">
        Common stock only: options and other derivatives aren&apos;t shown, and neither are amended filings. Names are as
        filed, usually last name first. Value is shares × price, where the filing gives a price; grants and gifts are filed
        at $0.
        {aboutOthers > 0 &&
          ` ${aboutOthers} of the filings were about other companies' stock, which ${symbol} holds, and are left out.`}{" "}
        Dates link to the filing on sec.gov.
      </p>
    </>
  );
}

/** Only what's bought or sold in the market. A grant or an exercise says little about what they think of the price. */
const TONE: Record<string, string> = { P: "text-up", S: "text-down" };

const FilingLink = ({ date, url }: InsiderTrade) => (
  <a href={url} target="_blank" rel="noreferrer" aria-label={`${formatDay(date)}, filing on sec.gov`} className="text-link focus-visible:outline focus-visible:outline-accent">
    {formatDay(date)}
  </a>
);
