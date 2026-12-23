"use client";

import { useQuery } from "@tanstack/react-query";
import { bpChange, invertedSegments } from "@/lib/curve";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatChange, formatDay, formatPrice } from "@/lib/format";
import { MACRO_REFRESH } from "@/lib/macro";
import type { YieldCurve as Curve } from "@/lib/types";
import { MacroError } from "./MacroError";
import { Redrawn } from "./Redrawn";
import { Table } from "./Table";
import { YieldCurveChart } from "./YieldCurveChart";

const percent = (value: number) => formatPrice(value, 2);
const bp = (yieldNow: number, yieldThen: number) => formatChange(bpChange(yieldNow, yieldThen), 0);

/** CURV: the Treasury curve against a month and a year ago, with each tenor's yields and changes. */
export function YieldCurve() {
  const curve = useQuery({
    queryKey: ["curve"],
    queryFn: () => fetchApi<Curve>("/api/curve"),
    refetchInterval: pollEvery(MACRO_REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: MACRO_REFRESH,
  });

  if (curve.isPending) {
    return (
      <p role="status" className="text-muted">
        Loading yield curve…
      </p>
    );
  }
  if (curve.isLoadingError) return <MacroError error={curve.error} />;

  const { dates, points } = curve.data;
  const inverted = invertedSegments(points);
  return (
    <div className="@container h-full">
      <div className="flex h-full flex-col gap-3">
        <ul aria-label="Curves" className="flex flex-wrap gap-x-6 gap-y-1">
          <Key line="border-solid border-foreground" name="Latest" note={formatDay(dates.latest)} />
          <Key line="border-solid border-muted" name="A month ago" note={formatDay(dates.monthAgo)} />
          <Key line="border-dashed border-muted" name="A year ago" note={formatDay(dates.yearAgo)} />
          {inverted.length > 0 ? <Key line="border-solid border-warn" name="Inverted" note={inverted.join(", ")} /> : <li className="text-muted">No inversions</li>}
        </ul>
        <div className="flex flex-1 flex-col gap-x-10 gap-y-3 @2xl:flex-row">
          {/* Keeps a usable height in a short panel, which then scrolls to it. */}
          <div className="relative min-h-64 min-w-0 flex-1">
            <Redrawn>
              <YieldCurveChart curve={curve.data} />
            </Redrawn>
          </div>
          <div className="shrink-0 @2xl:w-72 @4xl:w-120">
            <Table
              label="Yields"
              rows={points}
              id={({ tenor }) => tenor}
              columns={[
                { id: "tenor", title: "Tenor", left: true, cell: ({ tenor }) => <span className="font-semibold">{tenor}</span> },
                { id: "latest", title: "Latest", value: ({ latest }) => latest, cell: ({ latest, inverted: down }) => <span className={down ? "text-warn" : "font-semibold"}>{percent(latest)}</span> },
                { id: "month", title: "Month ago", show: "hidden @4xl:table-cell", className: "text-muted", value: ({ monthAgo }) => monthAgo, cell: ({ monthAgo }) => percent(monthAgo) },
                { id: "year", title: "Year ago", show: "hidden @4xl:table-cell", className: "text-muted", value: ({ yearAgo }) => yearAgo, cell: ({ yearAgo }) => percent(yearAgo) },
                { id: "month-change", title: "1 month, bp", about: "Change in a month, in hundredths of a point", value: ({ latest, monthAgo }) => latest - monthAgo, cell: ({ latest, monthAgo }) => bp(latest, monthAgo) },
                { id: "year-change", title: "1 year, bp", about: "Change in a year, in hundredths of a point", value: ({ latest, yearAgo }) => latest - yearAgo, cell: ({ latest, yearAgo }) => bp(latest, yearAgo) },
              ]}
            />
          </div>
        </div>
        <p className="text-xs text-muted">
          FRED runs a day behind treasury.gov. Tenors aren&apos;t to scale.
          {curve.isError && " Couldn't refresh."}
        </p>
      </div>
    </div>
  );
}

function Key({ line, name, note }: { line: string; name: string; note: string }) {
  return (
    <li className="flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className={`inline-block w-4 border-t-2 ${line}`} />
      {name} <span className="text-muted">{note}</span>
    </li>
  );
}
