"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { filingsUrl, formName, isInsiderForm, type FilingFilter } from "@/lib/filings";
import { formatDay } from "@/lib/format";
import type { Filings } from "@/lib/types";
import { QuoteLine } from "./QuoteLine";
import { SourceError } from "./SourceError";
import { NAME, Table } from "./Table";
import { Toggle } from "./Toggle";

// The server keeps a company's list for an hour.
const STALE_AFTER = 60 * 60_000;

/** CF and INS: a company's recent SEC filings of the chosen kind, each linking to its document. `controls` go above the filters. */
export function FilingsList({ symbol, filters, controls }: { symbol: string; filters: FilingFilter[]; controls?: ReactNode }) {
  const [filter, setFilter] = useState(filters[0]);
  // No placeholder data: another company's filings must never show under this one's name.
  const filings = useQuery({
    queryKey: ["filings", symbol, filter.forms],
    queryFn: () => fetchApi<Filings>(filingsUrl(symbol, filter.forms)),
    staleTime: STALE_AFTER,
  });

  return (
    <div className="@container flex flex-col gap-3">
      <QuoteLine symbol={symbol} />
      {controls}
      <div role="group" aria-label="Form" className="flex flex-wrap items-center gap-0.5">
        {filters.map((option) => (
          <Toggle key={option.label} pressed={option === filter} onClick={() => setFilter(option)}>
            {option.label}
          </Toggle>
        ))}
      </div>

      {filings.isPending && (
        <p role="status" className="text-muted">
          Loading filings…
        </p>
      )}
      {filings.isError && <SourceError error={filings.error} />}
      {filings.data && <FilingsTable data={filings.data} />}
    </div>
  );
}

function FilingsTable({ data: { symbol, filings, filesAsHolder } }: { data: Filings }) {
  if (filings.length === 0) {
    return (
      <p role="status" className="text-muted">
        No matching forms in {symbol}&apos;s recent SEC filings.
      </p>
    );
  }
  return (
    <>
      <Table
        label="Filings"
        rows={filings}
        id={({ url }) => url}
        columns={[
          {
            id: "form",
            title: "Filing",
            left: true,
            className: NAME,
            value: ({ form }) => formName(form) || form,
            cell: ({ form, filed, url }) => (
              <a href={url} target="_blank" rel="noreferrer" aria-label={`${formName(form)} ${form}, filed ${formatDay(filed)}, on sec.gov`} className="block truncate font-semibold hover:underline focus-visible:outline focus-visible:outline-accent">
                {formName(form) || form}
                {formName(form) && <span className="ml-2 text-xs font-normal text-muted">{form}</span>}
              </a>
            ),
          },
          { id: "filed", title: "Filed", value: ({ filed }) => filed, cell: ({ filed }) => formatDay(filed) },
          { id: "period", title: "About", about: "The day it's about, or the end of its quarter or year", show: "hidden @sm:table-cell", className: "text-muted", value: ({ reportDate }) => reportDate ?? undefined, cell: ({ reportDate }) => (reportDate ? formatDay(reportDate) : "—") },
        ]}
      />
      <p className="text-xs text-muted">
        Up to 100, newest first, from the SEC&apos;s recent list, which goes back at least a year. Links open on sec.gov
        in a new tab.
        {filesAsHolder &&
          filings.some(({ form }) => isInsiderForm(form)) &&
          ` ${symbol} also files these as a large holder of other companies' stock, so a row may be about one of them.`}
      </p>
    </>
  );
}
