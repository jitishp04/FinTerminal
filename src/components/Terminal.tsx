"use client";

import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { formatCommand, type Command } from "@/lib/commands";
import { goBack, openIn, PANEL_COUNT, parseLayout, serializeLayout, type Layout } from "@/lib/layout";
import { pathOf } from "@/lib/pages";
import { getLayoutSnapshot, getServerLayoutSnapshot, saveLayout, subscribeLayout } from "@/lib/layoutStore";
import { FunctionView } from "./FunctionView";
import { go } from "./navigate";
import { Panel } from "./Panel";
import { PanelBoundary } from "./PanelBoundary";
import { TopBar } from "./TopBar";

/**
 * What a stock clicked in a panel's list opens there. Its page has everything at a glance, but a panel shows one thing,
 * and its trend says more than its chart. The list of functions is left alone: there the chart means the chart.
 */
const inPanel = (command: Command, list: Command): Command => (command.fn === "GP" && list.fn !== "HELP" ? { ...command, fn: "THS" } : command);

/** The Desk layout: four panels. */
export function Terminal() {
  const raw = useSyncExternalStore(subscribeLayout, getLayoutSnapshot, getServerLayoutSnapshot);
  const layout = useMemo(() => parseLayout(raw), [raw]);
  const [maximized, setMaximized] = useState<number | null>(null);

  const save = (next: Layout) => saveLayout(serializeLayout(next));

  /** Shows `command` in panel `index` and focuses that panel. Back returns to what it showed. */
  function open(index: number, command: Command) {
    // Settings has a page of its own: it stays put while the layout around it changes.
    if (command.fn === "SET") return go(pathOf(command));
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
    // Esc restores a maximized panel, unless search already used it to close.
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
    if ((e.target as HTMLElement).closest("input:not([data-search-input]), textarea, select, [contenteditable]")) return;
    e.preventDefault();
    focus((layout.focused + (e.shiftKey ? PANEL_COUNT - 1 : 1)) % PANEL_COUNT);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    document.title = "Desk · FinTerminal";
  }, []);

  return (
    <div className="flex h-dvh flex-col">
      <TopBar panel={layout.focused} current={layout.panels[layout.focused]} onRun={(command) => open(layout.focused, command)} menu={false}>
        <h1 className="shrink-0 font-semibold">FinTerminal</h1>
      </TopBar>
      <main
        className={`grid min-h-0 flex-1 gap-px bg-border [--row:2px] ${maximized === null ? "grid-cols-1 grid-rows-4 md:grid-cols-2 md:grid-rows-2" : "grid-cols-1 grid-rows-1"}`}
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
              <FunctionView command={command} onOpen={(next) => open(i, inPanel(next, command))} />
            </PanelBoundary>
          </Panel>
        ))}
      </main>
    </div>
  );
}
