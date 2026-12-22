"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type Command, formatCommand } from "@/lib/commands";
import { commandAt, pageTitle, pathOf, placeOf } from "@/lib/pages";
import { CommandBar } from "./CommandBar";
import { FunctionView } from "./FunctionView";
import { useWindowsLook } from "./look";
import { Menu } from "./Menu";
import { go, useScroll } from "./navigate";
import { CommandLink, PageLink } from "./PageLink";
import { PanelBoundary } from "./PanelBoundary";
import { StatusBar } from "./StatusBar";
import { Terminal } from "./Terminal";

/** Where the four panels are. */
const DESK = "/desk";

const open = (command: Command) => go(pathOf(command));

/** The whole window: a menu and the page at the browser's address, or the four panels. */
export function Shell() {
  const path = usePathname();
  // The page the panels were opened from, to go back to.
  const [page, setPage] = useState("/");
  useWindowsLook();

  if (path === DESK) return <Terminal onPages={() => go(page)} pages={page} />;
  return (
    <PageFrame
      path={path}
      onPanels={() => {
        setPage(path);
        go(DESK);
      }}
    />
  );
}

function PageFrame({ path, onPanels }: { path: string; onPanels: () => void }) {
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

  return (
    <div className="flex h-dvh flex-col-reverse md:flex-row">
      <Menu current={place?.page} onPanels={onPanels} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex border-b border-border bg-panel px-3 py-1.5">
          <CommandBar current={command ?? undefined} onRun={open} />
        </header>
        <div className="flex flex-col gap-1 border-b border-border px-3 pt-2 pb-1">
          <h1 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
            {title}
          </h1>
          {tabs.length > 0 && (
            <nav aria-label={command?.symbol ?? place?.page.title}>
              <ul className="-mx-1.5 flex flex-wrap gap-0.5">
                {tabs.map((tab) => (
                  <li key={tab.slug}>
                    <CommandLink
                      command={{ fn: tab.fn, symbol: command?.symbol, args: [] }}
                      onOpen={open}
                      aria-current={tab === place?.tab ? "page" : undefined}
                      className={`block rounded-sm px-1.5 py-0.5 focus-visible:outline focus-visible:outline-accent ${tab === place?.tab ? "bg-selected text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
                    >
                      {tab.title}
                    </CommandLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        {/* relative: a screen reader's label far down a list would otherwise make the whole page scroll. */}
        <main ref={main} className="relative min-h-0 flex-1 overflow-auto p-3">
          {command ? (
            <PanelBoundary command={formatCommand(command)}>
              <FunctionView command={command} onOpen={open} />
            </PanelBoundary>
          ) : (
            <p>
              There&apos;s no page at this address.{" "}
              <PageLink href="/" className="text-link hover:underline">
                Go to your portfolio
              </PageLink>
            </p>
          )}
        </main>
        <StatusBar />
      </div>
    </div>
  );
}
