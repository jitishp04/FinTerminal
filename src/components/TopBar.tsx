"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, type Ref, useId, useSyncExternalStore } from "react";
import type { Command } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatUpdated } from "@/lib/format";
import { movingNow } from "@/lib/live";
import { isUsMarketOpen, nextUsMarketChange } from "@/lib/market";
import { HELP, SETTINGS } from "@/lib/pages";
import type { SourceHealth } from "@/lib/sources";
import { useLiveSnapshot } from "./functions/useLive";
import { PageLink } from "./PageLink";
import { type Into, Search, type SearchHandle } from "./Search";
import { Ticker } from "./Ticker";

const HEALTH_REFRESH = 10_000;

// The current time in whole seconds; null while rendering on the server.
function subscribeClock(onTick: () => void) {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}
const getSeconds = () => Math.floor(Date.now() / 1000);
const getServerSeconds = () => null;

const TIME = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
const LOCAL = new Intl.DateTimeFormat("en-US", TIME);
const LOCAL_DAY = new Intl.DateTimeFormat("en-US", { ...TIME, weekday: "long" });
const NEW_YORK = new Intl.DateTimeFormat("en-US", { ...TIME, timeZone: "America/New_York" });

const KEYS = [["Ctrl K, or just type", "search"]] as const;
const DESK_KEYS = [...KEYS, ["F6", "next tile"], ["Backspace", "back in a tile"]] as const;

interface TopBarProps {
  /** What's on the left. */
  children?: ReactNode;
  search?: Ref<SearchHandle>;
  /** On a desk, the tile search opens in. */
  into?: Into;
  current?: Command;
  onRun: (command: Command) => void;
  onSearchClosed?: () => void;
  /** Its place around the page. */
  className?: string;
}

/** A few markets, New York's hours or any source that's down, and search. */
export function TopBar({ children, search, into, current, onRun, onSearchClosed, className = "" }: TopBarProps) {
  return (
    <header className={`flex h-12 items-center gap-3 border-b border-border px-(--pad) ${className}`}>
      {children}
      <div className="flex min-w-0 items-center gap-4 max-md:flex-1 md:ml-auto">
        <Ticker onOpen={onRun} />
        <Status desk={into !== undefined} />
        <Search ref={search} into={into} current={current} onRun={onRun} onClosed={onSearchClosed} />
        <PageLink href={`/${SETTINGS.slug}`} aria-label={SETTINGS.title} title={SETTINGS.title} className="-mx-1.5 shrink-0 rounded-sm p-1.5 text-muted hover:bg-hover hover:text-foreground focus-visible:outline focus-visible:outline-accent">
          <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M1.5 5h6M12.5 5h2M1.5 11h2M8.5 11h6" />
            <circle cx="10" cy="5" r="2.2" />
            <circle cx="6" cy="11" r="2.2" />
          </svg>
        </PageLink>
      </div>
    </header>
  );
}

/** When the market opens or closes: "opens 15:30", and in its last hour, "opens in 27 min". */
function untilChange(open: boolean, change: Date, now: Date): string {
  const minutes = Math.ceil((change.getTime() - now.getTime()) / 60_000);
  if (minutes <= 60) return `${open ? "closes" : "opens"} in ${minutes} min`;
  return `${open ? "open until" : "opens"} ${(change.toDateString() === now.toDateString() ? LOCAL : LOCAL_DAY).format(change)}`;
}

/** A line on the US market and the data, which opens the rest: clocks, every source, the keys. */
function Status({ desk }: { desk: boolean }) {
  const id = useId();
  const seconds = useSyncExternalStore(subscribeClock, getSeconds, getServerSeconds);
  const { live } = useLiveSnapshot();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => (await fetchApi<{ sources: SourceHealth[] }>("/api/health")).sources,
    refetchInterval: HEALTH_REFRESH,
  });
  if (seconds === null) return null;

  const now = new Date(seconds * 1000);
  const open = isUsMarketOpen(now);
  const change = nextUsMarketChange(now);
  const today = change.toDateString() === now.toDateString();
  const moving = movingNow(live, open);
  const trouble = health.isError ? "Can't reach the FinTerminal server" : whatsDown(health.data ?? []);

  return (
    <div className="relative min-w-0 px-1.5 max-md:-ml-3">
      {/* Always here, so a screen reader says it when it changes. */}
      <p role="status" className="sr-only">
        {trouble}
      </p>
      <button
        type="button"
        popoverTarget={id}
        className="flex max-w-full items-center gap-2 rounded-sm px-1.5 py-0.5 text-muted hover:bg-hover hover:text-foreground focus-visible:outline focus-visible:outline-accent"
      >
        {trouble ? (
          <>
            <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full bg-warn text-xs font-bold text-background">
              !
            </span>
            <span className="truncate text-warn">{trouble}</span>
          </>
        ) : (
          <span className="truncate">
            <span className="max-xl:hidden">New York {untilChange(open, change, now)}</span>
            <span className="xl:hidden">US {open ? "open" : "closed"}</span>
          </span>
        )}
      </button>

      <div
        id={id}
        popover="auto"
        aria-label="Markets and data"
        className="inset-auto top-12 right-3 m-0 w-88 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-sm border border-border bg-panel p-3 text-foreground shadow-lg shadow-black/25 open:flex"
      >
        <dl className="grid grid-cols-[1fr_auto] gap-y-1">
          <Line name="US market">{open ? "Open" : "Closed"}</Line>
          <Line name={open ? "Closes" : "Opens"}>{(today ? LOCAL : LOCAL_DAY).format(change)}</Line>
          <Line name="Time here">{LOCAL.format(now)}</Line>
          <Line name="Time in New York">{NEW_YORK.format(now)}</Line>
          <Line name="Live prices on screen">{moving}</Line>
        </dl>
        <p className="text-xs text-muted">
          US stocks move with each trade while the market is open, and crypto always. Other prices are checked every 10 to 15 seconds, and can lag by 15 minutes or more on some exchanges.
        </p>
        <section aria-label="Data sources" className="border-t border-border pt-3">
          <h2 className="mb-1 font-semibold">Data sources</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1">
            {health.data?.map((source) => (
              <Line key={source.id} name={source.name} warn={source.state === "down"}>
                {describe(source, now)}
              </Line>
            ))}
          </dl>
        </section>
        <section aria-label="Keys" className="border-t border-border pt-3 max-md:hidden">
          <h2 className="mb-1 font-semibold">Keys</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1">
            {(desk ? DESK_KEYS : KEYS).map(([key, action]) => (
              <Line key={key} name={key}>
                {action}
              </Line>
            ))}
          </dl>
          <PageLink href={`/${HELP.slug}`} className="mt-2 inline-block text-link focus-visible:outline focus-visible:outline-accent">
            {HELP.title}
          </PageLink>
        </section>
      </div>
    </div>
  );
}

function Line({ name, warn, children }: { name: string; warn?: boolean; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{name}</dt>
      <dd className={`text-right tabular-nums ${warn ? "text-warn" : ""}`}>{children}</dd>
    </>
  );
}

/** "Yahoo Finance isn't responding", or how many aren't. */
function whatsDown(sources: SourceHealth[]): string | undefined {
  const down = sources.filter(({ state }) => state === "down");
  if (down.length === 0) return undefined;
  return down.length === 1 ? `${down[0].name} isn't responding` : `${down.length} data sources aren't responding`;
}

function describe({ state, lastOk }: SourceHealth, now: Date): string {
  const answered = lastOk ? formatUpdated(lastOk / 1000, now) : undefined;
  if (state === "ok") return answered ? `Working, ${answered}` : "Working";
  if (state === "down") return answered ? `Not responding, last answered ${answered}` : "Not responding";
  if (state === "off") return "Needs a setting in .env.local";
  return "Not used yet";
}
