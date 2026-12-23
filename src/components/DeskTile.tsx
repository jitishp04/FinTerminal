"use client";

import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { type Command, commandTitle, formatCommand } from "@/lib/commands";
import { isFollowing, type Tile } from "@/lib/desks";
import { pageTitle, pathOf } from "@/lib/pages";
import { FunctionView } from "./FunctionView";
import { BUTTON, EDGED } from "./functions/portfolioLook";
import { PageLink } from "./PageLink";
import { PanelBoundary } from "./PanelBoundary";

/** What a tile shows. A stock's page has several parts, of which a tile has one: "KO · Price chart". */
export const tileTitle = (command: Command) => (command.fn === "GP" || command.fn === "DES" ? commandTitle(command) : pageTitle(command));

interface DeskTileProps {
  tile: Tile;
  used: boolean;
  arranging: boolean;
  /** Being dragged. */
  held: boolean;
  className: string;
  style: CSSProperties;
  onUse: () => void;
  onOpen: (command: Command) => void;
  onBack: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onGrab: (e: PointerEvent, sizing: boolean) => void;
  onFollow: (follows: boolean) => void;
  onRemove: () => void;
}

export function DeskTile({ tile, used, arranging, held, className, style, onUse, onOpen, onBack, onKeyDown, onGrab, onFollow, onRemove }: DeskTileProps) {
  const { command, history } = tile;
  const title = tileTitle(command);
  const previous = history.at(-1);
  const back = previous && `Back to ${tileTitle(previous)} (Backspace)`;
  const grab = (sizing: boolean) => (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, label")) return;
    e.stopPropagation();
    onGrab(e, sizing);
  };
  return (
    <section
      id={`tile-${tile.id}`}
      aria-label={title}
      aria-current={used || undefined}
      tabIndex={arranging ? 0 : -1}
      onMouseDown={onUse}
      onFocus={onUse}
      onKeyDown={onKeyDown}
      onPointerDown={arranging ? grab(false) : undefined}
      style={style}
      className={`relative flex min-h-0 min-w-0 flex-col bg-background shadow-[0_0_0_1px_var(--border)] ${className} outline-accent ${used && arranging ? "z-1 outline -outline-offset-2 focus:outline-2" : "not-focus-visible:outline-none focus-visible:z-1 focus-visible:outline focus-visible:-outline-offset-1"} ${arranging ? "cursor-grab touch-none" : ""} ${held ? "cursor-grabbing opacity-80" : ""}`}
    >
      {/* What you search for opens in the tile in use, which its bar shows. */}
      <header className={`flex min-h-7 items-center gap-1 border-b border-border px-2.5 ${used ? "bg-selected text-on-selected" : ""}`}>
        {previous && !arranging && (
          <button type="button" onClick={onBack} aria-label={back} title={back} className={`${BUTTON} -ml-1.5 shrink-0 self-stretch`}>
            <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M11 6H1.5M5.5 2 1.5 6l4 4" />
            </svg>
          </button>
        )}
        <h2 className="shrink truncate font-semibold">{title}</h2>
        {isFollowing(tile) && <span className="min-w-0 shrink-[99] truncate text-xs text-muted">follows the stock you click</span>}
        {!arranging && (
          <PageLink href={pathOf(command)} aria-label={`Open ${title} full size`} title="Open full size" className={`${BUTTON} -mr-1 ml-auto flex shrink-0 items-center self-stretch`}>
            <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M7 1h4v4M5 11H1V7M11 1 7 5M1 11l4-4" />
            </svg>
          </PageLink>
        )}
      </header>
      {/* relative: a screen reader's label far down a list would otherwise make the whole page scroll. */}
      <div inert={arranging} className={`relative min-h-0 flex-1 overflow-auto p-(--pad) [--pad:0.625rem] [container-type:size] [scrollbar-width:thin] ${arranging ? "opacity-30" : ""}`}>
        <PanelBoundary command={formatCommand(command)}>
          <FunctionView command={command} onOpen={onOpen} />
        </PanelBoundary>
      </div>
      {arranging && (
        <>
          <div className="absolute inset-x-0 top-7 bottom-0 flex flex-wrap content-center items-center justify-center gap-2 p-2">
            {command.symbol && (
              <label className={`${EDGED} flex cursor-pointer items-center gap-1.5 bg-panel text-foreground`}>
                <input type="checkbox" checked={tile.follows} onChange={(e) => onFollow(e.target.checked)} className="accent-(--accent)" />
                Follow the stock you click
              </label>
            )}
            <button type="button" onClick={onRemove} className={`${EDGED} bg-panel text-foreground`}>
              Remove
            </button>
          </div>
          <span aria-hidden title="Drag to size it" onPointerDown={grab(true)} className="absolute right-0 bottom-0 cursor-nwse-resize p-1 text-foreground">
            <svg viewBox="0 0 12 12" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M11 3 3 11M11 7.5 7.5 11" />
            </svg>
          </span>
        </>
      )}
    </section>
  );
}
