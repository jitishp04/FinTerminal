"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { BriefDay } from "@/lib/briefStore";
import { localDate } from "@/lib/changes";
import type { Command } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { OpenButtons } from "./OpenButtons";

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
      <p role="alert" className="text-down">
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
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <label className="flex items-center gap-1.5 text-muted">
          Day
          <select
            value={data.date}
            onChange={(e) => setPicked(e.target.value === data.dates[0] ? null : e.target.value)}
            className="rounded-sm border border-border bg-panel px-1 py-0.5 text-foreground focus:border-accent focus:outline-none"
          >
            {data.dates.map((date) => (
              <option key={date} value={date}>
                {date === today ? `${date} (today)` : date}
              </option>
            ))}
          </select>
        </label>
        {picked === null && data.date !== today && <p className="text-muted">No brief yet today, so this is the latest.</p>}
        {error && (
          <p role="alert" className="text-down">
            {error.message}
          </p>
        )}
      </div>
      <article className="min-w-0">
        <BriefText text={data.text} symbols={data.symbols} onOpen={onOpen} />
      </article>
    </div>
  );
}

/** A brief, or part of one. `symbols` are those in its table. */
export function BriefText({ text, symbols, onOpen }: { text: string; symbols?: string[]; onOpen: (command: Command) => void }) {
  const components = useMemo(() => markdownComponents(new Set(symbols), onOpen), [symbols, onOpen]);
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={components}>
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

/** The brief's Markdown in the terminal's look, under the panel's own heading, with buttons for its trend and buy zone beside each symbol in the table. */
function markdownComponents(symbols: Set<string>, onOpen: (command: Command) => void): Components {
  return {
    h1: ({ children }) => <h3 className="font-semibold">{children}</h3>,
    h2: ({ children }) => <h4 className="mt-3 mb-1 text-xs tracking-wider text-muted uppercase">{children}</h4>,
    h3: ({ children }) => <h5 className="mt-2 mb-1 font-semibold">{children}</h5>,
    p: ({ children }) => <p className="my-1">{children}</p>,
    ul: ({ children }) => <ul className="my-1 list-disc space-y-0.5 pl-4">{children}</ul>,
    ol: ({ children }) => <ol className="my-1 list-decimal space-y-0.5 pl-5">{children}</ol>,
    a: ({ href, children }) => (
      <a href={href} target="_blank" rel="noreferrer" className="wrap-anywhere text-link underline hover:text-foreground">
        {children}
      </a>
    ),
    hr: () => <hr className="my-3 border-border" />,
    // Only the figure check writes one, above a brief whose figures still don't match the day's report.
    blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-down bg-down/10 py-1 pr-2 pl-2 text-down [&_strong]:text-down">{children}</blockquote>,
    em: ({ children }) => <em className="text-muted">{children}</em>,
    strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
    // One line a row, scrolling sideways in a narrow panel, as the app's other tables do. The last column wraps: it's
    // DCA's zone, where a symbol it can't check says why at length.
    table: ({ children }) => (
      <div className="my-2 overflow-x-auto">
        <table className="w-full whitespace-nowrap [&_td]:px-1 [&_td]:py-(--row) [&_td:last-child]:min-w-40 [&_td:last-child]:whitespace-normal [&_th]:px-1 [&_th]:py-(--row) [&_th]:text-left [&_th]:font-normal">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }) => <thead className="text-xs text-muted">{children}</thead>,
    tr: ({ children }) => <tr className="border-b border-border">{children}</tr>,
    th: ({ children }) => <th scope="col">{children}</th>,
    td: ({ node, children }) => {
      const symbol = textOf(node).trim();
      return (
        <td>
          {symbols.has(symbol) ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="font-semibold">{symbol}</span>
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
