"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { type Command, formatCommand } from "@/lib/commands";
import type { LayoutId } from "@/lib/layouts";
import { commandAt, pageTitle, pathOf, placeOf } from "@/lib/pages";
import { FirstStock } from "./FirstStock";
import { FunctionView } from "./FunctionView";
import { NamedAbove } from "./functions/QuoteLine";
import { Menu, TopMenu } from "./Menu";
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

/** The whole window: the page at the browser's address, in the layout you chose. With Desk, "/" is the four panels, and with List and detail your largest holding. */
export function Shell() {
  const path = usePathname();
  const layout = useLayout();
  useWindowChanges();

  if (layout === "desk" && path === "/") return <Terminal />;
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
    document.title = `${title} · FinTerminal`;
    // What was clicked is gone with its page: a screen reader or the keyboard carries on from the new one's heading.
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [title]);

  // The portfolio draws its own tabs, under its totals.
  const tabs = place && command.fn !== "PORT" && place.page.tabs.length > 1 ? place.page.tabs : [];
  const menuOnTop = layout === "list";
  const withList = menuOnTop || command?.symbol !== undefined;

  const top = (
    <TopBar key="top" className={menuOnTop ? "col-span-full row-start-1" : "row-start-1 md:col-start-3"} current={command ?? undefined} onRun={open} menu={layout === "pages"} tight={menuOnTop}>
      {menuOnTop && <TopMenu current={place?.page} />}
      {layout === "desk" && (
        <PageLink href="/" className="-ml-1.5 shrink-0 rounded-sm px-1.5 py-0.5 font-semibold hover:bg-hover">
          Back to the desk
        </PageLink>
      )}
    </TopBar>
  );
  const list = withList && <StockList key="list" className={menuOnTop ? "col-start-2 row-start-2" : "col-start-2 row-span-2 row-start-1"} current={command ?? undefined} onOpen={open} />;

  return (
    <div data-frame={layout} className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[auto_auto_minmax(0,1fr)]">
      {layout === "pages" && <Menu key="menu" current={place?.page} narrow={withList} />}
      {/* In the order they're seen, which is the order Tab goes through them. */}
      {menuOnTop ? [top, list] : [list, top]}
      <div key="page" className="row-start-2 flex min-h-0 min-w-0 flex-col md:col-start-3">
        <div className="relative flex flex-col gap-1 border-b border-border px-3 pt-2 pb-1">
          {withList && (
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
    </div>
  );
}
