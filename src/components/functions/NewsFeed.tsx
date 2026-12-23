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
    <div className="@container flex max-w-3xl flex-col gap-2">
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

/** A headline and where it's from, with the start of its summary: two lines of it when `full`. */
export function Headline({ item: { title, url, time, source, summary }, full }: { item: NewsItem; full?: boolean }) {
  const from = (
    <span className="shrink-0">
      {source} · {formatUpdated(time, new Date())}
    </span>
  );
  return (
    <li className={`border-b border-border last:border-b-0 ${full ? "py-2.5" : "py-1"}`}>
      <a href={url} target="_blank" rel="noreferrer" className={`block hover:underline ${full ? "text-base font-medium" : ""}`}>
        {title}
      </a>
      {full ? (
        <>
          {summary && <p className="mt-0.5 line-clamp-2 text-muted">{summary}</p>}
          <p className="mt-0.5 text-xs text-muted">{from}</p>
        </>
      ) : (
        <p className="flex gap-2 text-xs text-muted">
          {from}
          {summary && <span className="min-w-0 truncate">{summary}</span>}
        </p>
      )}
    </li>
  );
}
