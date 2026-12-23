"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { labelCells, linkSymbols, readDates } from "@/lib/briefMarkup";
import type { BriefDay } from "@/lib/briefStore";
import { localDate } from "@/lib/changes";
import type { Command } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatDay } from "@/lib/format";
import { commandAt } from "@/lib/pages";
import { CommandLink } from "../PageLink";
import { OpenButtons } from "./OpenButtons";
import { FIELD } from "./portfolioLook";

/** Claude's brief of the watchlist, from npm run brief: the latest, or an earlier day picked from the list. */
export function Brief({ onOpen }: { onOpen: (command: Command) => void }) {
  // null follows the latest, so a brief written while the panel is open shows when it next refreshes.
  const [picked, setPicked] = useState<string | null>(null);
  const { data, error } = useQuery({
    queryKey: ["brief", picked],
    queryFn: () => fetchApi<BriefDay>(picked ? `/api/brief?date=${picked}` : "/api/brief"),
    placeholderData: keepPreviousData,
  });
  if (!data) {
    return error ? (
      <p role="alert" className="text-warn">
        Couldn&apos;t load your briefs: {error.message}
      </p>
    ) : (
      <p role="status" className="text-muted">
        Loading your brief…
      </p>
    );
  }
  if (data.date === null || data.text === null) {
    return (
      <div role="status" className="flex flex-col gap-1 text-muted">
        <p>No brief yet.</p>
        <p>
          With FinTerminal running and your watchlist saved in W, run <code className="text-foreground">npm run brief</code> in the FinTerminal
          folder.
        </p>
        <p>
          To have one written every weekday, run <code className="text-foreground">npm run brief:schedule 11:00</code> once in your own terminal.
        </p>
      </div>
    );
  }

  const today = localDate(new Date());
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-1.5 text-muted">
          Day
          <select
            value={data.date}
            onChange={(e) => setPicked(e.target.value === data.dates[0] ? null : e.target.value)}
            className={`${FIELD} text-foreground`}
          >
            {data.dates.map((date) => (
              <option key={date} value={date}>
                {date === today ? `${formatDay(date)} (today)` : formatDay(date)}
              </option>
            ))}
          </select>
        </label>
        {picked === null && data.date !== today && <p className="text-muted">No brief yet today, so this is the latest.</p>}
        {error && (
          <p role="alert" className="text-warn">
            {error.message}
          </p>
        )}
      </div>
      <article className="min-w-0 leading-relaxed">
        <BriefText text={data.text} symbols={data.symbols} onOpen={onOpen} />
      </article>
    </div>
  );
}

/** A brief, or part of one. `symbols` are those in its table, each a link to its page wherever the text has it. */
export function BriefText({ text, symbols, onOpen }: { text: string; symbols: string[]; onOpen: (command: Command) => void }) {
  const [components, rehypePlugins] = useMemo(() => [markdownComponents(new Set(symbols), onOpen), [linkSymbols(symbols), readDates, labelCells]], [symbols, onOpen]);
  return (
    <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={rehypePlugins} components={components}>
      {text}
    </Markdown>
  );
}

interface TreeNode {
  value?: string;
  children?: TreeNode[];
}

/** A Markdown node's text, however it's formatted, e.g. **NVDA**. */
const textOf = (node?: TreeNode): string => node?.value ?? node?.children?.map(textOf).join("") ?? "";

/** The most a line of text runs, to be easy to read. A table takes the whole width. */
const LINE = "max-w-[46rem]";

const CELL = "@[62rem]:px-2 @[62rem]:py-(--row) @[62rem]:first:pl-0";

/** The brief's Markdown as a page of text, under the page's own heading. Beside each symbol in its table are buttons for its trend and buy zone. */
function markdownComponents(symbols: Set<string>, onOpen: (command: Command) => void): Components {
  return {
    h1: ({ children }) => <h2 className="mb-3 text-xl font-semibold">{children}</h2>,
    h2: ({ children }) => <h3 className="mt-7 mb-1 text-lg font-semibold">{children}</h3>,
    h3: ({ children }) => <h4 className="mt-4 mb-1 font-semibold">{children}</h4>,
    // A symbol on a line of its own starts what changed for it.
    p: ({ node, children }) => <p className={`${LINE} ${symbols.has(textOf(node).trim()) ? "mt-4 mb-1 text-base" : "my-2"}`}>{children}</p>,
    ul: ({ children }) => <ul className={`my-1 list-disc space-y-1 pl-5 ${LINE}`}>{children}</ul>,
    ol: ({ children }) => <ol className={`my-1 list-decimal space-y-1 pl-5 ${LINE}`}>{children}</ol>,
    a: ({ href = "", children }) => {
      const command = href.startsWith("/") ? commandAt(href) : null;
      return command ? (
        <CommandLink command={command} onOpen={onOpen} className="font-semibold text-link hover:underline focus-visible:outline focus-visible:outline-accent">
          {children}
        </CommandLink>
      ) : (
        <a href={href} target="_blank" rel="noreferrer" className="wrap-anywhere text-link underline hover:text-foreground">
          {children}
        </a>
      );
    },
    hr: () => <hr className="my-4 border-border" />,
    // Only the figure check writes one, above a brief whose figures still don't match the day's report.
    blockquote: ({ children }) => <blockquote className={`${LINE} my-2 border-l-2 border-warn py-0.5 pl-3 text-warn [&_strong]:text-warn`}>{children}</blockquote>,
    em: ({ children }) => <em className="text-xs text-muted not-italic">{children}</em>,
    strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
    // One line a row where there's room. Where there isn't, a row is the symbol over its figures, each with its heading.
    // The last column wraps: it's DCA's zone, where a symbol it can't check says why at length.
    table: ({ children }) => (
      <div className="@container my-2">
        <table className="block w-full @[62rem]:table @[62rem]:whitespace-nowrap [&_td:last-child]:whitespace-normal @[62rem]:[&_td:last-child]:min-w-40">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="hidden text-xs text-muted @[62rem]:table-header-group">{children}</thead>,
    tbody: ({ children }) => <tbody className="block border-t border-border @[62rem]:table-row-group @[62rem]:border-t-0">{children}</tbody>,
    tr: ({ children }) => <tr className="flex flex-wrap gap-x-4 border-b border-border py-2 @[62rem]:table-row">{children}</tr>,
    th: ({ children }) => (
      <th scope="col" className={`${CELL} text-left font-normal`}>
        {children}
      </th>
    ),
    td: ({ node, children }) => {
      const symbol = textOf(node).trim();
      const label = node?.properties["data-label"];
      return (
        <td
          data-label={label}
          className={`${CELL} ${label ? "before:mr-1.5 before:text-xs before:text-muted before:content-[attr(data-label)] @[62rem]:before:content-none" : "basis-full"}`}
        >
          {symbols.has(symbol) ? (
            <span className="flex items-center justify-between gap-2">
              {children}
              <OpenButtons symbol={symbol} onOpen={onOpen} />
            </span>
          ) : (
            children
          )}
        </td>
      );
    },
  };
}
