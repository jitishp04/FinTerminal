"use client";

import { formatDay, formatPercent, formatPrice } from "@/lib/format";
import type { Trial } from "@/lib/playground";
import { tradesInWords } from "@/lib/playgroundTrades";
import { toneOf } from "./Move";
import { Table } from "./Table";

/** Every trade the algorithm made, the newest first. */
export function PlaygroundTrades({ trial }: { trial: Trial }) {
  const { days, trades } = trial;
  const last = days.length - 1;
  const price = (day: number) => formatPrice(days[day].close);
  return (
    // The titles stay at the very top: under the page's own space there, rows would show over them.
    <div className="flex flex-col gap-3 [&_thead]:-top-(--pad)">
      <div className="flex flex-col gap-1">
        <p>{tradesInWords(trades, days)}</p>
        {trades.length > 0 && <p className="text-xs text-muted">At each day&apos;s closing price. A gain is after costs, with dividends counted, so it can differ from what the two prices say.</p>}
      </div>
      {trades.length > 0 && (
        <Table
          label="Every trade"
          rows={trades}
          id={({ bought }) => String(bought)}
          start={{ by: "bought", descending: true }}
          columns={[
            { id: "bought", title: "Bought", left: true, value: ({ bought }) => bought, cell: ({ bought }) => formatDay(days[bought].date) },
            { id: "boughtAt", title: "At", about: "The price it bought at", show: "hidden @lg:table-cell", value: ({ bought }) => days[bought].close, cell: ({ bought }) => price(bought) },
            { id: "sold", title: "Sold", value: ({ sold }) => sold, cell: ({ sold }) => (sold === undefined ? <span className="text-muted">still owned</span> : formatDay(days[sold].date)) },
            {
              id: "soldAt",
              title: "At",
              about: "The price it sold at",
              show: "hidden @lg:table-cell",
              value: ({ sold }) => (sold === undefined ? undefined : days[sold].close),
              cell: ({ sold }) => (sold === undefined ? "—" : price(sold)),
            },
            { id: "days", title: "Trading days", about: "How long it owned it, in days the market was open", show: "hidden @md:table-cell", value: ({ bought, sold = last }) => sold - bought, cell: ({ bought, sold = last }) => sold - bought },
            {
              id: "gain",
              title: "Gain",
              value: ({ gain }) => gain,
              cell: ({ gain, sold }) => (
                <>
                  {sold === undefined && <span className="text-muted">so far </span>}
                  <span className={toneOf(gain)}>{formatPercent(100 * gain)}</span>
                </>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
