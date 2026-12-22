"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { type Command, formatCommand } from "@/lib/commands";
import type { LayoutId } from "@/lib/layouts";
import { commandAt, pageTitle, pathOf, placeOf } from "@/lib/pages";
import { FunctionView } from "./FunctionView";
import { NamedAbove } from "./functions/QuoteLine";
import { Menu } from "./Menu";
import { go, useScroll } from "./navigate";
import { PageLink } from "./PageLink";
import { PageTabs } from "./PageTabs";
import { PanelBoundary } from "./PanelBoundary";
import { useLayout, useWindowChanges } from "./settings";
import { StockHeading } from "./StockHeading";
import { STOCK_LIST, StockList } from "./StockList";
import { Terminal } from "./Terminal";
import { TopBar } from "./TopBar";

const StockOverview = dynamic(() => import("./functions/StockOverview").then((m) => m.StockOverview), {
  ssr: false,
  loading: () => <p className="text-muted">Loading…</p>,
});

const open = (command: Command) => go(pathOf(command));

/** The whole window: the page at the browser's address, in the layout you chose. With Desk, "/" is the four panels. */
export function Shell() {
  const path = usePathname();
  const layout = useLayout();
  useWindowChanges();

  if (layout === "desk" && path === "/") return <Terminal />;
  return <PageFrame path={path} layout={layout} />;
}

function PageFrame({ path, layout }: { path: string; layout: LayoutId }) {
  const command = commandAt(path);
  const place = command && placeOf(command);
  const title = command ? pageTitle(command) : "No such page";
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useScroll(main, path);

  useEffect(() => {
    document.title = `${title} · FinTerminal`;
    // What was clicked is gone with its page: a screen reader or the keyboard carries on from the new one's heading.
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [title]);

  // The portfolio draws its own tabs, under its totals.
  const tabs = place && command.fn !== "PORT" && place.page.tabs.length > 1 ? place.page.tabs : [];

  const list = command?.symbol !== undefined;

  return (
    <div data-frame={layout} className="flex h-dvh flex-col-reverse md:flex-row">
      {layout === "pages" && <Menu current={place?.page} narrow={list} />}
      {list && <StockList current={command ?? undefined} onOpen={open} />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar current={command ?? undefined} onRun={open} menu={layout === "pages"}>
          {layout === "desk" && (
            <PageLink href="/" className="-ml-1.5 shrink-0 rounded-sm px-1.5 py-0.5 font-semibold hover:bg-hover">
              Back to the desk
            </PageLink>
          )}
        </TopBar>
        <div className="relative flex flex-col gap-1 border-b border-border px-3 pt-2 pb-1">
          {list && (
            <button
              type="button"
              popoverTarget={STOCK_LIST}
              className="absolute top-1.5 right-1.5 rounded-sm px-1.5 py-0.5 text-xs text-link hover:bg-hover focus-visible:outline focus-visible:outline-accent beside:hidden"
            >
              Your stocks
            </button>
          )}
          {command?.symbol ? (
            <StockHeading ref={heading} symbol={command.symbol} open={placeOf(command).tab} onOpen={open} />
          ) : (
            <>
              <h1 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
                {title}
              </h1>
              {place && tabs.length > 0 && <PageTabs label={place.page.title} tabs={tabs} open={place.tab} onOpen={open} />}
            </>
          )}
        </div>
        {/* relative: a screen reader's label far down a list would otherwise make the whole page scroll. */}
        <main ref={main} className="relative min-h-0 flex-1 overflow-auto p-3">
          {command ? (
            <PanelBoundary command={formatCommand(command)}>
              <NamedAbove value={command.symbol !== undefined}>
                {command.fn === "GP" && command.symbol ? <StockOverview symbol={command.symbol} onOpen={open} /> : <FunctionView command={command} onOpen={open} />}
              </NamedAbove>
            </PanelBoundary>
          ) : (
            <p>
              There&apos;s no page at this address.{" "}
              <PageLink href="/portfolio" className="text-link hover:underline">
                Go to your portfolio
              </PageLink>
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
