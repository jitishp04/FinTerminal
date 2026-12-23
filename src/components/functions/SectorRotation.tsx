"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi, pollEvery, RETRY_EVERY } from "@/lib/fetchApi";
import { formatPercent, formatPrice } from "@/lib/format";
import { SECTORS } from "@/lib/monitors";
import { change, MOMENTUM_WEEKS, type Quadrant, quadrant, rotation, TREND_WEEKS } from "@/lib/rotation";
import type { Rotation } from "@/lib/types";
import { toneOf } from "./Move";
import { type MapSector, QUADRANT_COLORS, RotationMap } from "./RotationMap";
import { SourceError } from "./SourceError";
import { ListedName } from "./StockName";
import { NAME, Table } from "./Table";
import { Toggle } from "./Toggle";

// The chart cache holds weekly bars for 10 minutes.
const REFRESH = 10 * 60_000;
// Weeks of path behind each dot.
const TAILS = [4, 8, 12];

const weekOf = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** ROT: the 11 sectors by trend and momentum against SPY, on a map and in a table. Clicking one opens its page. */
export function SectorRotation({ onOpen }: { onOpen: (command: Command) => void }) {
  const [tail, setTail] = useState(4);
  const [active, setActive] = useState<string>();
  const query = useQuery({
    queryKey: ["rotation"],
    queryFn: () => fetchApi<Rotation>("/api/rotation"),
    // A sector that didn't come back is asked for again soon, as the panel says.
    refetchInterval: (q) => (q.state.data?.missing.length ? RETRY_EVERY : pollEvery(REFRESH)(q)),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });

  if (query.isPending) {
    return (
      <p role="status" className="text-muted">
        Loading sectors…
      </p>
    );
  }
  if (query.isLoadingError) return <SourceError error={query.error} />;

  const { benchmark, sectors, missing } = query.data;
  const rows = SECTORS.map(({ symbol, name }) => {
    const weeks = sectors.find((s) => s.symbol === symbol)?.weeks ?? [];
    const points = rotation(weeks, benchmark.weeks);
    const latest = points.at(-1);
    return { symbol, name, points, latest, quadrant: latest && quadrant(latest), week: change(weeks, 1), month: change(weeks, 4) };
  });
  const onMap: MapSector[] = rows.flatMap(({ symbol, name, points, quadrant }) =>
    quadrant ? [{ symbol, name, quadrant, points: points.slice(-1 - tail) }] : [],
  );
  const lastWeek = benchmark.weeks.at(-1)?.week;
  const open = (symbol: string) => onOpen(tickerCommand(symbol));
  const notSent = SECTORS.filter((s) => missing.includes(s.symbol)).map((s) => `${s.name} (${s.symbol})`);

  return (
    <div className="@container h-full">
      <div className="flex h-full flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-3 text-xs">
          <div role="group" aria-label="Tail" className="flex items-center gap-0.5">
            <span aria-hidden className="mr-1 text-muted">
              Tail
            </span>
            {TAILS.map((weeks) => (
              <Toggle key={weeks} pressed={weeks === tail} onClick={() => setTail(weeks)}>
                {weeks}W
              </Toggle>
            ))}
          </div>
          {lastWeek && <span className="ml-auto text-muted">Week of {weekOf.format(new Date(lastWeek))}</span>}
        </div>
        {notSent.length > 0 && (
          <p role="alert" className="text-down">
            Yahoo Finance didn&apos;t send {notSent.join(", ")}. Retrying…
          </p>
        )}
        <div className="flex flex-1 flex-col gap-3 @3xl:flex-row">
          {/* Keeps a usable size in a short panel, which then scrolls to the table. */}
          <div className="relative min-h-64 min-w-0 flex-1">
            <RotationMap sectors={onMap} active={active} onActive={setActive} onOpen={open} />
          </div>
          <div className="@container shrink-0 @3xl:w-[36rem]">
            <Table
              label="Sectors by trend and momentum"
              rows={rows}
              id={({ symbol }) => symbol}
              open={({ symbol }) => () => open(symbol)}
              active={active}
              onActive={setActive}
              columns={[
                {
                  id: "name",
                  title: "Sector",
                  left: true,
                  className: NAME,
                  value: ({ name }) => name,
                  cell: ({ symbol, name, quadrant }) => (
                    <>
                      <ListedName symbol={symbol} name={name} note={symbol} onOpen={onOpen} />
                      {/* On a phone there's no room beside it. */}
                      <div className="text-xs @md:hidden">
                        <QuadrantName quadrant={quadrant} />
                      </div>
                    </>
                  ),
                },
                {
                  id: "quadrant",
                  title: "Quadrant",
                  left: true,
                  show: "hidden @md:table-cell",
                  value: ({ quadrant }) => quadrant,
                  cell: ({ quadrant }) => <QuadrantName quadrant={quadrant} />,
                },
                { id: "trend", title: "Trend", value: ({ latest }) => latest?.trend, cell: ({ latest }) => (latest ? formatPrice(latest.trend, 2) : "—") },
                { id: "momentum", title: "Momentum", value: ({ latest }) => latest?.momentum, cell: ({ latest }) => (latest ? formatPrice(latest.momentum, 2) : "—") },
                { id: "week", title: "1W", value: ({ week }) => week, cell: ({ week }) => <span className={toneOf(week ?? 0)}>{week === undefined ? "—" : formatPercent(week)}</span> },
                { id: "month", title: "4W", value: ({ month }) => month, cell: ({ month }) => <span className={toneOf(month ?? 0)}>{month === undefined ? "—" : formatPercent(month)}</span> },
              ]}
            />
          </div>
        </div>
        <p className="text-xs text-muted">
          Trend compares each sector&apos;s strength against SPY with its {TREND_WEEKS}-week average, and momentum
          compares trend with its {MOMENTUM_WEEKS}-week average. Weekly closes, dividends included.
          {query.isError && " Couldn't refresh."}
        </p>
      </div>
    </div>
  );
}

const QuadrantName = ({ quadrant }: { quadrant?: Quadrant }) =>
  quadrant ? (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: QUADRANT_COLORS[quadrant] }} />
      {quadrant}
    </span>
  ) : (
    <span className="text-muted">No data</span>
  );
