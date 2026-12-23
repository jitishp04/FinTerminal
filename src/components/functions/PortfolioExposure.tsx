"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { type Exposure, exposure, type Slice } from "@/lib/exposure";
import { fetchApi } from "@/lib/fetchApi";
import { formatFraction } from "@/lib/format";
import type { ValuedPortfolio } from "@/lib/portfolio";
import type { Makeup } from "@/lib/types";
import { Table } from "./Table";

/** What each holding is made of. It changes rarely, so it's asked for once a session. */
export function useMakeups(symbols: string[]) {
  // The same request whatever order the holdings are in.
  const list = symbols.toSorted();
  const { data, error } = useQuery({
    queryKey: ["makeups", list],
    queryFn: () => fetchApi<{ makeups: Makeup[]; failed: string[] }>(`/api/makeup?symbols=${list.map(encodeURIComponent).join(",")}`),
    enabled: list.length > 0,
    staleTime: Infinity,
  });
  const makeups = useMemo(() => new Map(data?.makeups.map((each) => [each.symbol, each])), [data]);
  return { makeups, failed: data?.failed ?? [], error, loading: list.length > 0 && !data && !error };
}

/** The portfolio split by sector, currency and country, and how concentrated it is. */
export function PortfolioExposure({ valued, label }: { valued: ValuedPortfolio; label: (symbol: string) => string }) {
  const { makeups, failed, error, loading } = useMakeups(valued.holdings.map(({ symbol }) => symbol));
  const { sectors, currencies, countries, concentration } = exposure(valued, makeups);
  return (
    <div className="flex flex-col gap-3">
      {concentration && <Concentration {...concentration} label={label} />}
      {error && (
        <p role="alert" className="text-down">
          Couldn&apos;t load the sectors and countries: {error.message}
        </p>
      )}
      {failed.length > 0 && (
        <p role="status" className="text-warn">
          Yahoo didn&apos;t answer for {failed.map(label).join(", ")}, so {failed.length === 1 ? "it counts" : "they count"} as not known.
        </p>
      )}
      <div className="grid gap-x-6 gap-y-3 @3xl:grid-cols-3">
        {loading ? (
          <p role="status" className="text-muted">
            Loading sectors and countries…
          </p>
        ) : (
          <Split title="Sector" slices={sectors} label={label} />
        )}
        <Split title="Currency" slices={currencies} label={label} />
        {!loading && <Split title="Country" slices={countries} label={label} />}
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted">
        <p>Click a row to see what&apos;s in it. A fund counts in each sector it holds. A company&apos;s sector and country are Yahoo&apos;s, the country being where it&apos;s based.</p>
        <p>Currency is what a holding trades in, not what&apos;s inside it: a world fund quoted in SEK still holds mostly dollars.</p>
      </div>
    </div>
  );
}

function Concentration({ largest, five, equal, label }: NonNullable<Exposure["concentration"]> & { label: (symbol: string) => string }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1">
      <Figure name="Largest holding" value={formatFraction(largest.weight)} note={label(largest.symbol)} />
      <Figure name="Five largest" value={formatFraction(five)} />
      <Figure name="As concentrated as" value={equal.toFixed(1)} note="equal holdings, a fund counting as one" />
    </dl>
  );
}

export function Figure({ name, value, note }: { name: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{name}</dt>
      <dd>
        <span className="text-base font-semibold">{value}</span> {note && <span className="text-xs text-muted">{note}</span>}
      </dd>
    </div>
  );
}

/** One way of splitting the portfolio, as a table whose bars start from the same line. A click on a row says what's in it. */
function Split({ title, slices, label }: { title: string; slices: Slice[]; label: (symbol: string) => string }) {
  const [shown, setShown] = useState<string>();
  const longest = slices.reduce((most, { weight }) => Math.max(most, weight), 0);
  const toggle = (name: string) => setShown(shown === name ? undefined : name);
  return (
    <Table
      label={title}
      rows={slices}
      id={({ name }) => name}
      open={({ name }) => () => toggle(name)}
      under={({ name, from }) => name === shown && <p className="text-xs text-muted">{from.map((each) => `${label(each.symbol)} ${formatFraction(each.weight)}`).join(", ")}</p>}
      columns={[
        {
          id: "name",
          title,
          left: true,
          className: "w-px",
          value: ({ name }) => name,
          cell: ({ name }) => (
            <button
              type="button"
              aria-expanded={name === shown}
              onClick={(e) => {
                e.stopPropagation();
                toggle(name);
              }}
              className="focus-visible:outline focus-visible:outline-accent"
            >
              {name}
            </button>
          ),
        },
        {
          id: "bar",
          title: "Bar",
          untitled: true,
          className: "w-full",
          cell: ({ weight }) => <div className="h-2 min-w-0.5 rounded-r-sm bg-link" style={{ width: `${(100 * weight) / longest}%` }} />,
        },
        { id: "weight", title: "Share", value: ({ weight }) => weight, cell: ({ weight }) => formatFraction(weight) },
      ]}
    />
  );
}
