"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, type Ref, useId, useSyncExternalStore } from "react";
import type { Command } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatUpdated } from "@/lib/format";
import { movingNow } from "@/lib/live";
import { isUsMarketOpen, nextUsMarketChange } from "@/lib/market";
import type { SourceHealth } from "@/lib/sources";
import { useLiveSnapshot } from "./functions/useLive";
import { PageLink } from "./PageLink";
import { type Into, Search, type SearchHandle } from "./Search";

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
  /** The menu has a link to Settings, but not on a phone. */
  menu: boolean;
  /** With the menu in it too, the market's hours are cut short sooner. */
  tight?: boolean;
  /** Its place around the page. */
  className?: string;
}

/** Search, whether prices are moving, and any source that's down. */
export function TopBar({ children, search, into, current, onRun, onSearchClosed, menu, tight = false, className = "" }: TopBarProps) {
  return (
    <header className={`flex min-h-11 items-center gap-3 border-b border-border bg-panel px-3 py-1.5 ${className}`}>
      {children}
      <Search ref={search} into={into} current={current} onRun={onRun} onClosed={onSearchClosed} />
      <Status desk={into !== undefined} tight={tight} />
      <PageLink href="/settings" className={`shrink-0 rounded-sm px-1.5 py-0.5 text-muted hover:bg-hover hover:text-foreground ${menu ? "md:hidden" : ""}`}>
        Settings
      </PageLink>
    </header>
  );
}

/** A line on the US market and the data, which opens the rest: clocks, every source, the keys. */
function Status({ desk, tight }: { desk: boolean; tight: boolean }) {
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
    <div className="relative ml-auto min-w-0">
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
          <>
            <span aria-hidden className={`size-2 shrink-0 rounded-full border ${open ? "border-accent bg-accent" : "border-muted"}`} />
            <span className="truncate">
              <span className={tight ? "max-xl:hidden" : "max-lg:hidden"}>
                US market {open ? `open until ${LOCAL.format(change)}` : `closed, opens ${(today ? LOCAL : LOCAL_DAY).format(change)}`}
                {open && moving > 0 && ", prices live"}
              </span>
              <span className={tight ? "xl:hidden" : "lg:hidden"}>US {open ? "open" : "closed"}</span>
            </span>
          </>
        )}
      </button>

      <div
        id={id}
        popover="auto"
        aria-label="Markets and data"
        className="inset-auto top-11 right-3 m-0 w-88 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-sm border border-border bg-panel p-3 text-foreground shadow-lg shadow-black/25 open:flex"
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
