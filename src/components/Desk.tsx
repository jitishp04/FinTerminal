"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Command } from "@/lib/commands";
import { add, type Desk as DeskOf, type Desks, goBack, openIn, parseDesks, pick, remove, serializeDesks } from "@/lib/desks";
import { getSavedDesks, getSavedPanels, getServerDesks, saveDesks, subscribeDesks, subscribePanels } from "@/lib/deskStore";
import { pathOf } from "@/lib/pages";
import { tileTitle } from "./DeskTile";
import { Tiles } from "./DeskTiles";
import { BUTTON, EDGED, FIELD, PRIMARY } from "./functions/portfolioLook";
import { go } from "./navigate";
import type { SearchHandle } from "./Search";
import { TopBar } from "./TopBar";

/**
 * The saved desks as they are now. A change starts from these, not from what was last drawn: one key can make two, as
 * Delete removes a tile and moves on to the next.
 */
const latest = () => parseDesks(getSavedDesks(), getSavedPanels());
const save = (next: Desks) => saveDesks(serializeDesks(next));
const withDesk = (all: Desks, to: (desk: DeskOf) => DeskOf): Desks => ({ ...all, desks: all.desks.map((desk, i) => (i === all.open ? to(desk) : desk)) });
/** Changes the desk on screen. */
const change = (to: (desk: DeskOf) => DeskOf) => save(withDesk(latest(), to));
const markUsed = (id: number) => {
  const { desks, open } = latest();
  if (desks[open].used !== id) change((desk) => ({ ...desk, used: id }));
};

/** The Desk layout: several screens at once, as tiles on desks you name. */
export function Desk() {
  const raw = useSyncExternalStore(subscribeDesks, getSavedDesks, getServerDesks);
  const panels = useSyncExternalStore(subscribePanels, getSavedPanels, getServerDesks);
  const saved = useMemo(() => parseDesks(raw, panels), [raw, panels]);
  const desk = saved.desks[saved.open];
  const [arranging, setArranging] = useState(false);
  /** The desks before each change made while arranging, for Undo. */
  const [past, setPast] = useState<Desks[]>([]);
  /** Whether what you search for next goes on a tile of its own. */
  const [adding, setAdding] = useState(false);
  /** The desk's name while it's typed. */
  const [typed, setTyped] = useState<string | null>(null);
  const search = useRef<SearchHandle>(null);
  const used = desk.tiles.find(({ id }) => id === desk.used);

  /** A change to how the desks are arranged, which Undo takes back. */
  function arrange(to: (all: Desks) => Desks) {
    const now = latest();
    setPast((all) => [...all, now]);
    save(to(now));
  }
  const arrangeDesk = (to: (desk: DeskOf) => DeskOf) => arrange((all) => withDesk(all, to));

  function run(command: Command) {
    // Settings has a page of its own: it stays put while the layout around it changes.
    if (command.fn === "SET") return go(pathOf(command));
    if (adding || !used) return arrangeDesk((each) => add(each, command));
    change((each) => openIn(each, used.id, command));
  }

  /** The tile after the one in use, or before it. */
  function next(back: boolean) {
    const { tiles } = desk;
    const tile = tiles.at((tiles.indexOf(used!) + (back ? -1 : 1)) % tiles.length);
    if (tile) markUsed(tile.id);
    return tile;
  }

  function addTile() {
    setAdding(true);
    search.current!.show();
  }
  function addDesk() {
    arrange(({ desks }) => ({ desks: [...desks, { name: `Desk ${desks.length + 1}`, tiles: [], used: 0 }], open: desks.length }));
    setArranging(true);
  }
  function done() {
    setArranging(false);
    setTyped(null);
    setPast([]);
  }

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (e.key === "Escape" && arranging) return done();
    if (e.ctrlKey || e.altKey || e.metaKey || !used) return;
    if (e.key === "F6") {
      e.preventDefault();
      document.getElementById(`tile-${next(e.shiftKey)?.id}`)?.focus();
    } else if (e.key === "Backspace" && !arranging && !(e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) {
      e.preventDefault();
      change((each) => goBack(each, used.id));
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    document.title = `${desk.name} · FinTerminal`;
  }, [desk.name]);

  return (
    <div className="flex h-dvh flex-col">
      <TopBar
        search={search}
        into={{ title: adding || !used ? "a new tile" : tileTitle(used.command), next: adding || desk.tiles.length < 2 ? undefined : next }}
        onSearchClosed={() => setAdding(false)}
        current={adding ? undefined : used?.command}
        onRun={run}
        menu={false}
      >
        <h1 className="shrink-0 font-semibold">FinTerminal</h1>
      </TopBar>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-border px-2 py-1">
        <nav aria-label="Desks" className="flex min-w-0 flex-wrap items-center gap-0.5">
          {saved.desks.map(({ name }, i) => (
            <button
              key={i}
              type="button"
              aria-current={i === saved.open ? "page" : undefined}
              onClick={() => save({ ...latest(), open: i })}
              className={`max-w-48 truncate rounded-sm px-2 py-0.5 focus-visible:outline focus-visible:outline-accent ${i === saved.open ? "bg-selected font-semibold text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
            >
              {name}
            </button>
          ))}
          <button type="button" onClick={addDesk} className={BUTTON}>
            New desk
          </button>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={addTile} className={BUTTON}>
            Add a tile
          </button>
          {!arranging && (
            <button type="button" onClick={() => setArranging(true)} className={BUTTON}>
              Arrange
            </button>
          )}
        </div>
      </div>
      {arranging && (
        <section aria-label="Arrange this desk" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-panel px-3 py-1.5">
          <label className="flex items-center gap-1.5">
            <span className="text-muted">Name</span>
            <input
              key={saved.open}
              value={typed ?? desk.name}
              maxLength={40}
              autoFocus={desk.tiles.length === 0}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={() => {
                const name = typed?.trim();
                if (name && name !== desk.name) arrangeDesk((each) => ({ ...each, name }));
                setTyped(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className={`${FIELD} w-40`}
            />
          </label>
          <p className="min-w-0 flex-1 basis-80 text-xs text-muted">
            Drag a tile onto another to trade places, or by its corner to size it. By keyboard, go to a tile with Tab: arrows move it, Shift and an arrow size it, Delete removes it.
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={() => {
                save(past.at(-1)!);
                setPast(past.slice(0, -1));
              }}
              className={EDGED}
            >
              Undo
            </button>
            {saved.desks.length > 1 && (
              <button type="button" onClick={() => arrange(({ desks, open }) => ({ desks: desks.filter((_, i) => i !== open), open: Math.max(0, open - 1) }))} className={EDGED}>
                Remove this desk
              </button>
            )}
            <button type="button" onClick={done} className={PRIMARY}>
              Done
            </button>
          </div>
        </section>
      )}
      <main className="relative min-h-0 flex-1 overflow-auto bg-background @container">
        {desk.tiles.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-3">
            <p className="text-muted">Nothing on this desk yet. A tile shows any page or stock.</p>
            <button type="button" onClick={addTile} className={PRIMARY}>
              Add a tile
            </button>
          </div>
        ) : (
          <Tiles
            key={saved.open}
            desk={desk}
            arranging={arranging}
            onUse={markUsed}
            onPick={(id, command) => (command.fn === "SET" ? go(pathOf(command)) : change((each) => pick(each, id, command)))}
            onBack={(id) => change((each) => goBack(each, id))}
            onArrange={(tiles, id) => arrangeDesk((each) => ({ ...each, tiles, used: id }))}
            onRemove={(id) => {
              const i = desk.tiles.findIndex((tile) => tile.id === id);
              const nextTo = desk.tiles[i + 1] ?? desk.tiles[i - 1];
              arrangeDesk((each) => ({ ...each, tiles: remove(each.tiles, id), used: nextTo?.id ?? 0 }));
              // From the keyboard, on to the next tile.
              if (nextTo) document.getElementById(`tile-${nextTo.id}`)?.focus();
            }}
          />
        )}
      </main>
    </div>
  );
}
