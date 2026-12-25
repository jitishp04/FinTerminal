"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { type Command, formatCommand } from "@/lib/commands";
import type { LayoutId } from "@/lib/layouts";
import { commandAt, pageTitle, pathOf, placeOf } from "@/lib/pages";
import { Title, useTitleBarColor } from "./AppWindow";
import { Desk } from "./Desk";
import { FirstStock } from "./FirstStock";
import { FunctionView } from "./FunctionView";
import { NamedAbove } from "./functions/QuoteLine";
import { BottomMenu, TopMenu } from "./Menu";
import { go, useScroll } from "./navigate";
import { PageLink } from "./PageLink";
import { PageTabs } from "./PageTabs";
import { PanelBoundary } from "./PanelBoundary";
import { useLayout, useWindowChanges } from "./settings";
import { StockHeading } from "./StockHeading";
import { STOCK_LIST, StockList } from "./StockList";
import { TopBar } from "./TopBar";

const StockOverview = dynamic(() => import("./functions/StockOverview").then((m) => m.StockOverview), {
  ssr: false,
  loading: () => <p className="text-muted">Loading…</p>,
});

const open = (command: Command) => go(pathOf(command));

/** The whole window: the page at the browser's address, in the layout you chose. With Desk, "/" is your tiles, and with List and detail your largest holding. */
export function Shell() {
  const path = usePathname();
  const layout = useLayout();
  useWindowChanges();
  useTitleBarColor();

  if (layout === "desk" && path === "/") return <Desk />;
  return <PageFrame path={path} layout={layout} />;
}

/**
 * One page, with the menu, the top bar and the list of your stocks around it, each in its place in a grid. Another
 * layout moves them around the page, which stays: in Settings, the choice you just clicked keeps the focus.
 */
function PageFrame({ path, layout }: { path: string; layout: LayoutId }) {
  const opening = layout === "list" && path === "/";
  const command = opening ? null : commandAt(path);
  const place = command && placeOf(command);
  const title = opening ? "Your stocks" : command ? pageTitle(command) : "No such page";
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useScroll(main, path);

  useEffect(() => {
    // What was clicked is gone with its page: a screen reader or the keyboard carries on from the new one's heading.
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [title]);

  // The portfolio draws its own tabs, under its totals.
  const tabs = place && command.fn !== "PORT" && place.page.tabs.length > 1 ? place.page.tabs : [];
  const withList = layout === "list" || command?.symbol !== undefined;
  // These open with their total, and the menu says which they are.
  const untitled = command?.fn === "HOME" || command?.fn === "PORT";
  const listButton = withList && (
    <button type="button" popoverTarget={STOCK_LIST} className="self-start text-link focus-visible:outline focus-visible:outline-accent beside:hidden">
      Your stocks
    </button>
  );

  return (
    <div data-frame={layout} className="grid h-dvh grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto]">
      <Title>{title}</Title>
      <TopBar className="col-span-full" current={command ?? undefined} onRun={open}>
        {layout === "desk" ? (
          <PageLink href="/" className="shrink-0 rounded-sm font-semibold focus-visible:outline focus-visible:outline-accent">
            Back to the desk
          </PageLink>
        ) : (
          <TopMenu current={place?.page} />
        )}
      </TopBar>
      {withList && <StockList className="col-start-1 row-start-2" current={command ?? undefined} onOpen={open} />}
      <div className="col-start-2 row-start-2 flex min-h-0 min-w-0 flex-col">
        <div className={`flex flex-col ${untitled ? "px-(--pad)" : "gap-1.5 border-b border-border px-(--pad) pt-3"}`}>
          {listButton && <div className="flex pt-2 beside:hidden">{listButton}</div>}
          {command?.symbol ? (
            <StockHeading ref={heading} symbol={command.symbol} open={placeOf(command).tab} onOpen={open} />
          ) : (
            <div className="flex flex-wrap items-end gap-x-8">
              <h1 ref={heading} tabIndex={-1} className={untitled ? "sr-only" : `text-xl font-semibold tracking-tight outline-none ${tabs.length > 0 ? "pb-1" : "pb-2"}`}>
                {/* The open tab says the rest. */}
                {tabs.length > 0 ? place!.page.title : title}
                {tabs.length > 0 && <span className="sr-only">{title.slice(place!.page.title.length)}</span>}
              </h1>
              {tabs.length > 0 && <PageTabs label={place!.page.title} tabs={tabs} open={place!.tab} onOpen={open} />}
            </div>
          )}
        </div>
        {/* relative: a screen reader's label far down a list would otherwise make the whole page scroll. Its size is a container's, for a chart that fills it. */}
        <main ref={main} className="relative min-h-0 flex-1 overflow-auto p-(--pad) [container-type:size]">
          {opening ? (
            <FirstStock />
          ) : command ? (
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
      {layout === "pages" && (
        <div className="col-span-full">
          <BottomMenu current={place?.page} />
        </div>
      )}
    </div>
  );
}
