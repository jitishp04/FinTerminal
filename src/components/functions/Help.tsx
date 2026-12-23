import type { Command } from "@/lib/commands";
import { FUNCTIONS, GROUPS } from "@/lib/functions";
import { openFunction } from "@/lib/suggest";
import { CommandLink } from "../PageLink";

const TITLES: Record<(typeof GROUPS)[number], string> = { Security: "A stock", Market: "Yours and the markets", Macro: "Economy", System: "FinTerminal" };

/** Every function, grouped. Clicking one opens it here. */
export function Help({ onOpen }: { onOpen: (command: Command) => void }) {
  return (
    <div className="@container flex flex-col gap-4">
      <p className="text-muted">Click one to open it, or press Ctrl K and type what&apos;s at its right.</p>
      <div className="grid gap-x-12 gap-y-6 @5xl:grid-cols-2 @5xl:grid-rows-[auto_auto_1fr]">
        {GROUPS.map((group) => (
          // The longest has the second column to itself.
          <section key={group} aria-label={TITLES[group]} className={`@container min-w-0 ${group === "Market" ? "@5xl:col-start-2 @5xl:row-span-3 @5xl:row-start-1" : ""}`}>
            <h2 className="border-b border-border pb-(--row) font-semibold">{TITLES[group]}</h2>
            <ul>
              {FUNCTIONS.filter((f) => f.group === group).map((f) => (
                <li key={f.code} className="border-b border-line">
                  <CommandLink
                    command={openFunction(f)}
                    onOpen={onOpen}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-(--row) hover:bg-hover focus-visible:bg-hover focus-visible:outline focus-visible:outline-accent @2xl:grid-cols-[10rem_minmax(0,1fr)_auto]"
                  >
                    <span className="font-semibold">{f.title}</span>
                    <span title={f.description} className="order-last col-span-full text-muted @2xl:order-none @2xl:col-span-1 @2xl:truncate">
                      {f.description}
                    </span>
                    <span className="text-xs text-muted">{f.example}</span>
                  </CommandLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="text-xs text-muted">
        Prices from Yahoo Finance. Charts: TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc.{" "}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="text-link hover:underline">
          tradingview.com
        </a>
      </p>
    </div>
  );
}
