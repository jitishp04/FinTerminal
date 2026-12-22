"use client";

import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { formatCommand, type Command } from "@/lib/commands";
import { goBack, openIn, PANEL_COUNT, parseLayout, serializeLayout, type Layout } from "@/lib/layout";
import { getLayoutSnapshot, getServerLayoutSnapshot, saveLayout, subscribeLayout } from "@/lib/layoutStore";
import { CommandBar } from "./CommandBar";
import { FunctionView } from "./FunctionView";
import { PageLink } from "./PageLink";
import { Panel } from "./Panel";
import { PanelBoundary } from "./PanelBoundary";
import { StatusBar } from "./StatusBar";

/** The four panels. `pages` is the page they were opened from, where the link in the corner returns. */
export function Terminal({ pages, onPages }: { pages: string; onPages: () => void }) {
  const raw = useSyncExternalStore(subscribeLayout, getLayoutSnapshot, getServerLayoutSnapshot);
  const layout = useMemo(() => parseLayout(raw), [raw]);
  const [maximized, setMaximized] = useState<number | null>(null);

  const save = (next: Layout) => saveLayout(serializeLayout(next));

  /** Shows `command` in panel `index` and focuses that panel. Back returns to what it showed. */
  function open(index: number, command: Command) {
    save(openIn(layout, index, command));
  }

  function back(index: number) {
    save(goBack(layout, index));
  }

  function focus(index: number) {
    if (index !== layout.focused) save({ ...layout, focused: index });
    // While a panel is maximized, moving focus shows the newly focused panel instead.
    if (maximized !== null) setMaximized(index);
  }

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    // Esc restores a maximized panel, unless the command bar already used it to clear itself.
    if (e.key === "Escape" && !e.defaultPrevented && maximized !== null) {
      setMaximized(null);
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // Backspace goes back in the focused panel, unless it's deleting text.
    if (e.key === "Backspace") {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      back(layout.focused);
      return;
    }
    // Tab / Shift+Tab cycle the focused panel, except inside other form fields.
    if (e.key !== "Tab") return;
    if ((e.target as HTMLElement).closest("input:not([data-command-bar]), textarea, select, [contenteditable]")) return;
    e.preventDefault();
    focus((layout.focused + (e.shiftKey ? PANEL_COUNT - 1 : 1)) % PANEL_COUNT);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-4 border-b border-border bg-panel px-3 py-1.5">
        <h1 className="shrink-0 font-semibold tracking-widest text-amber">FINTERMINAL</h1>
        <CommandBar
          panel={layout.focused}
          current={layout.panels[layout.focused]}
          onRun={(command) => open(layout.focused, command)}
        />
        <PageLink href={pages} onOpen={onPages} className="ml-auto shrink-0 rounded-sm px-1.5 py-0.5 text-muted hover:bg-border hover:text-foreground">
          Back to pages
        </PageLink>
      </header>
      <main
        className={`grid min-h-0 flex-1 gap-px bg-border ${maximized === null ? "grid-cols-1 grid-rows-4 md:grid-cols-2 md:grid-rows-2" : "grid-cols-1 grid-rows-1"}`}
      >
        {layout.panels.map((command, i) => (
          <Panel
            key={i}
            index={i}
            command={command}
            previous={layout.history[i].at(-1)}
            focused={i === layout.focused}
            maximized={maximized === i}
            hidden={maximized !== null && maximized !== i}
            onFocus={() => focus(i)}
            onBack={() => back(i)}
            onToggleMaximize={() => setMaximized(maximized === i ? null : i)}
          >
            <PanelBoundary command={formatCommand(command)}>
              <FunctionView command={command} onOpen={(next) => open(i, next)} />
            </PanelBoundary>
          </Panel>
        ))}
      </main>
      <StatusBar panels />
    </div>
  );
}
