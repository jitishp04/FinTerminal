"use client";

import { useQuery } from "@tanstack/react-query";
import type { Command } from "@/lib/commands";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatIndicator, MACRO_REFRESH, sparkPoints } from "@/lib/macro";
import type { MacroIndicator } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { MacroError } from "./MacroError";
import { NAME, Table } from "./Table";

const [TREND_WIDTH, TREND_HEIGHT] = [96, 20];

/** ECO: the main US indicators. Clicking a row charts its FRED series here. */
export function MacroDashboard({ onOpen }: { onOpen: (command: Command) => void }) {
  const dashboard = useQuery({
    queryKey: ["macro"],
    queryFn: async () => (await fetchApi<{ indicators: MacroIndicator[] }>("/api/macro")).indicators,
    refetchInterval: pollEvery(MACRO_REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: MACRO_REFRESH,
  });

  if (dashboard.isPending) {
    return (
      <p role="status" className="text-muted">
        Loading indicators…
      </p>
    );
  }
  if (dashboard.isLoadingError) return <MacroError error={dashboard.error} />;

  return (
    <div className="@container flex flex-col gap-3">
      {/* Each is in its own units, so its figures aren't something to sort by. */}
      <Table
        label="Indicators"
        rows={dashboard.data}
        id={({ id }) => id}
        open={({ id }) => () => onOpen({ fn: "ECO", args: [id] })}
        columns={[
          {
            id: "name",
            title: "Indicator",
            left: true,
            className: NAME,
            value: ({ label }) => label,
            cell: ({ id, label }) => (
              <CommandLink command={{ fn: "ECO", args: [id] }} onOpen={onOpen} title={id} className="block truncate font-semibold focus-visible:outline focus-visible:outline-accent">
                {label}
              </CommandLink>
            ),
          },
          { id: "trend", title: "2 years", show: "hidden @2xl:table-cell", className: "text-muted", cell: ({ trend }) => <Trend values={trend} /> },
          { id: "latest", title: "Latest", className: "@2xl:min-w-24", cell: (indicator) => <span className="font-semibold">{formatIndicator(indicator.latest, indicator)}</span> },
          { id: "prior", title: "Prior", className: "text-muted @2xl:min-w-24", cell: (indicator) => formatIndicator(indicator.prior, indicator) },
          { id: "period", title: "Period", className: "text-muted @2xl:min-w-24", cell: ({ period }) => period },
        ]}
      />
      <p className="text-xs text-muted">
        CPI is seasonally adjusted, so it can differ a little from the headline rate. Charts show each series as FRED
        publishes it.
        {dashboard.isError && " Couldn't refresh."}
      </p>
    </div>
  );
}

/** Up isn't good or bad here, so the line stays neutral. */
function Trend({ values }: { values: number[] }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${TREND_WIDTH} ${TREND_HEIGHT}`} preserveAspectRatio="none" className="ml-auto block h-5 w-24 overflow-visible @3xl:w-64 @5xl:w-120">
      <polyline points={sparkPoints(values, TREND_WIDTH, TREND_HEIGHT)} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
