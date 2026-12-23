"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatUpdated } from "@/lib/format";
import { TOPICS, type Topic } from "@/lib/news";
import type { News, NewsItem } from "@/lib/types";
import { QuoteLine } from "./QuoteLine";
import { SourceError } from "./SourceError";
import { Toggle } from "./Toggle";

// The server holds each feed for 4 minutes.
const REFRESH = 5 * 60_000;

/** Headlines on a topic, or about one symbol. */
export function useNews({ symbol, topic }: { symbol?: string; topic?: Topic }) {
  return useQuery({
    queryKey: ["news", symbol ?? topic],
    queryFn: () =>
      fetchApi<News>(symbol ? `/api/news?symbol=${encodeURIComponent(symbol)}` : `/api/news?topic=${topic}`),
    refetchInterval: pollEvery(REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });
}

/** N: headlines on a topic, or about one symbol, newest first. Each opens its article in a new tab. */
export function NewsFeed({ symbol }: { symbol?: string }) {
  const [topic, setTopic] = useState<Topic>("markets");
  const news = useNews({ symbol, topic });

  return (
    <div className="@container flex flex-col gap-2">
      {symbol ? (
        <QuoteLine symbol={symbol} />
      ) : (
        <div role="group" aria-label="Topic" className="flex items-center gap-0.5">
          {TOPICS.map(({ key, label }) => (
            <Toggle key={key} pressed={key === topic} onClick={() => setTopic(key)}>
              {label}
            </Toggle>
          ))}
        </div>
      )}
      {news.isPending && (
        <p role="status" className="text-muted">
          Loading headlines…
        </p>
      )}
      {news.isError && <SourceError error={news.error} />}
      {news.data && <Headlines news={news.data} empty={symbol ? `No headlines for ${symbol} right now.` : "No headlines on this topic right now."} />}
    </div>
  );
}

function Headlines({ news: { items, notes }, empty }: { news: News; empty: string }) {
  return (
    <>
      {notes.map((note) => (
        <p key={note} role="status" className="text-xs text-muted">
          {note}
        </p>
      ))}
      {items.length === 0 ? (
        notes.length === 0 && (
          <p role="status" className="text-muted">
            {empty}
          </p>
        )
      ) : (
        <ul>
          {items.map((item) => (
            <Headline key={item.url} item={item} full />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        From Yahoo Finance&apos;s RSS feeds and Finnhub, newest first, a story once. Times are local, and links open the
        article in a new tab.
      </p>
    </>
  );
}

/** A headline and where it's from, with the start of its summary. In a list of its own (`full`), when and where come first, in a column where there's room. */
export function Headline({ item: { title, url, time, source, summary }, full }: { item: NewsItem; full?: boolean }) {
  const when = formatUpdated(time, new Date());
  if (!full) {
    return (
      <li className="border-b border-line py-1 last:border-b-0">
        <a href={url} target="_blank" rel="noreferrer" className="block hover:underline">
          {title}
        </a>
        <p className="flex gap-2 text-xs text-muted">
          <span className="shrink-0">
            {source}, {when}
          </span>
          {summary && <span className="min-w-0 truncate">{summary}</span>}
        </p>
      </li>
    );
  }
  return (
    <li className="border-b border-line py-2.5 last:border-b-0 @3xl:grid @3xl:grid-cols-[10rem_minmax(0,1fr)] @3xl:gap-x-5">
      <div className="min-w-0">
        <a href={url} target="_blank" rel="noreferrer" className="block font-semibold hover:underline focus-visible:outline focus-visible:outline-accent">
          {title}
        </a>
        {summary && (
          <p title={summary} className="line-clamp-2 text-muted @3xl:line-clamp-1">
            {summary}
          </p>
        )}
      </div>
      <p className="flex gap-2 text-xs text-muted @3xl:order-first @3xl:flex-col @3xl:gap-0">
        <span className="@3xl:text-sm @3xl:text-foreground">{when}</span>
        <span className="truncate">{source}</span>
      </p>
    </li>
  );
}
