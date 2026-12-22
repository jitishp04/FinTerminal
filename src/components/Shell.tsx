"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { type Command, formatCommand } from "@/lib/commands";
import type { LayoutId } from "@/lib/layouts";
import { commandAt, pageTitle, pathOf, placeOf } from "@/lib/pages";
import { CommandBar } from "./CommandBar";
import { FunctionView } from "./FunctionView";
import { Menu } from "./Menu";
import { go, useScroll } from "./navigate";
import { CommandLink, PageLink } from "./PageLink";
import { PanelBoundary } from "./PanelBoundary";
import { useLayout, useWindowChanges } from "./settings";
import { StatusBar } from "./StatusBar";
import { Terminal } from "./Terminal";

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

  return (
    <div data-frame={layout} className="flex h-dvh flex-col-reverse md:flex-row">
      {layout === "pages" && <Menu current={place?.page} />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-4 border-b border-border bg-panel px-3 py-1.5">
          {layout === "desk" && (
            <PageLink href="/" className="-ml-1.5 shrink-0 rounded-sm px-1.5 py-0.5 font-semibold hover:bg-hover">
              Back to the desk
            </PageLink>
          )}
          <CommandBar current={command ?? undefined} onRun={open} />
          {/* The menu has it where there's room for all of the menu. */}
          <PageLink href="/settings" className={`ml-auto shrink-0 rounded-sm px-1.5 py-0.5 text-muted hover:bg-hover hover:text-foreground ${layout === "pages" ? "md:hidden" : ""}`}>
            Settings
          </PageLink>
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
              <PageLink href="/portfolio" className="text-link hover:underline">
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
