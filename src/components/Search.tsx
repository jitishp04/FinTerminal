"use client";

import { keepPreviousData, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, type Ref, useEffect, useEffectEvent, useId, useImperativeHandle, useRef, useState } from "react";
import { type Command, formatCommand, parseCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { FUNCTION_BY_CODE } from "@/lib/functions";
import { PAGES, pageTitle, pathOf, placeOf, STOCK } from "@/lib/pages";
import { companyQuery, suggest, type Suggestion } from "@/lib/suggest";
import type { Company } from "@/lib/types";

interface Option extends Suggestion {
  /** Heading shown above the first option of each run of the same section. */
  section?: string;
}

export interface SearchHandle {
  show: () => void;
}

/** The tile results open in, on a desk. */
export interface Into {
  title: string;
  /** Goes to the next tile, or the one before. */
  next?: (back: boolean) => void;
}

interface SearchProps {
  /** To open it from elsewhere. */
  ref?: Ref<SearchHandle>;
  /** None on a page, which results replace. */
  into?: Into;
  /** What the tile or page shows: a stock's page named alone is that stock's. */
  current?: Command;
  onRun: (command: Command) => void;
  onClosed?: () => void;
}

const MINUTE = 60_000;
/** Yahoo is asked once the typing pauses this long. */
const PAUSE = 150;

/** What you own and watch. */
export const MINE = queryOptions({
  queryKey: ["search"],
  queryFn: async () => (await fetchApi<{ companies: Company[] }>("/api/search")).companies,
  staleTime: MINUTE,
});

/** The companies Yahoo knows by a name, once the typing pauses. */
export const lookUp = (query: string) =>
  queryOptions({
    queryKey: ["search", query],
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, PAUSE));
      signal.throwIfAborted();
      return { query, companies: (await fetchApi<{ companies: Company[] }>(`/api/search?q=${encodeURIComponent(query)}`, { signal })).companies };
    },
    staleTime: 60 * MINUTE,
  });

/** The search button, and the search it opens over the page: a click, Ctrl K, or typing anywhere. */
export function Search({ ref, into, current, onRun, onClosed }: SearchProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  /** The option the arrow keys or the mouse are on, as its command. None: the first. */
  const [active, setActive] = useState<string>();
  const [recent, setRecent] = useState<Command[]>([]);

  const query = companyQuery(value);
  const mine = useQuery({ ...MINE, enabled: open });
  const lookup = useQuery({ ...lookUp(query), enabled: open && query !== "", placeholderData: keepPreviousData });
  const looking = lookup.isFetching;

  const typed = value.trim() !== "";
  const onPage = into === undefined;
  const offered: Option[] = typed ? suggest(value, current, { mine: mine.data, found: lookup.data }) : browse(recent, current?.symbol);
  // KO's chart and what KO does are two tiles, but one page.
  const options = onPage ? offered.filter(({ command }, i) => offered.findIndex((each) => pathOf(each.command) === pathOf(command)) === i) : offered;
  const activeIndex = Math.max(0, options.findIndex(({ command }) => formatCommand(command) === active));

  function show() {
    // Not in an effect: the key that opened it is typed into the box, if the box has focus by then.
    if (!dialog.current!.open) dialog.current!.showModal();
    input.current!.focus();
    setOpen(true);
  }
  useImperativeHandle(ref, () => ({ show }));

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      show();
      return;
    }
    // Space is left alone so it still presses buttons.
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === " ") return;
    if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
    show();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, listId]);

  function run(command: Command) {
    dialog.current!.close();
    setRecent((all) => [command, ...all.filter((each) => formatCommand(each) !== formatCommand(command))].slice(0, 5));
    onRun(command);
  }

  async function submit() {
    let chosen: Suggestion | undefined = options[activeIndex];
    // "coca-cola" and Enter, before Yahoo has said which company that is. A ticker typed with its code can go ahead.
    if (typed && query && looking && (!chosen || chosen.guess) && !parseCommand(value).ok) {
      const found = await queryClient.fetchQuery(lookUp(query)).catch(() => undefined);
      if (!dialog.current?.open || input.current!.value !== value) return;
      chosen = suggest(value, current, { mine: mine.data, found })[0];
    }
    if (chosen) run(chosen.command);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      // Closed here, so a desk being arranged knows this Esc is spent.
      e.preventDefault();
      dialog.current!.close();
    } else if (e.key === "Tab" && into?.next) {
      e.preventDefault();
      into.next(e.shiftKey);
    } else if (e.target !== input.current) {
      return;
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = options[(activeIndex + step + options.length) % options.length];
      if (next) setActive(formatCommand(next.command));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <>
      <button
        type="button"
        data-search
        onClick={show}
        aria-haspopup="dialog"
        className="flex min-w-0 items-center gap-2 rounded-sm border border-border px-2 py-1 text-left text-muted hover:border-muted hover:text-foreground focus-visible:border-accent focus-visible:outline-none max-md:flex-1"
      >
        <Glass />
        <span className="min-w-0 truncate">Search</span>
        <kbd className="ml-2 hidden shrink-0 font-[inherit] text-xs lg:inline">Ctrl K</kbd>
      </button>

      <dialog
        ref={dialog}
        aria-label="Search"
        onKeyDown={onKeyDown}
        onClick={(e) => {
          // The dialog's own box is all covered by what's in it, so this is the page behind.
          if (e.target === dialog.current) dialog.current.close();
        }}
        onClose={() => {
          setOpen(false);
          setValue("");
          setActive(undefined);
          onClosed?.();
        }}
        className="mx-auto mt-0 w-full max-w-2xl border border-border bg-panel text-foreground shadow-lg shadow-black/25 backdrop:bg-black/40 md:mt-[8dvh] md:rounded-sm"
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Glass />
          <input
            ref={input}
            data-search-input
            role="combobox"
            aria-label="A stock or a page"
            aria-expanded={open && options.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && options.length > 0 ? `${listId}-${activeIndex}` : undefined}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setActive(undefined);
            }}
            placeholder="Coca-Cola, KO, buy zone, yield curve"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent py-1 text-base outline-none placeholder:text-muted"
          />
          <button type="button" onClick={() => dialog.current!.close()} aria-label="Close search" className="shrink-0 rounded-sm p-1.5 text-muted hover:bg-hover hover:text-foreground focus-visible:outline focus-visible:outline-accent">
            <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m2 2 8 8M10 2l-8 8" />
            </svg>
          </button>
        </div>

        {open && (
          <>
            <ul id={listId} role="listbox" aria-label="Results" className="max-h-[60dvh] overflow-y-auto py-1">
              {options.map(({ command, section, ...option }, i) => (
                <Fragment key={`${section}-${formatCommand(command)}`}>
                  {section && options[i - 1]?.section !== section && (
                    <li role="presentation" className="px-3 pt-2 pb-1 text-xs text-muted">
                      {section}
                    </li>
                  )}
                  <li
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    // Keeps focus in the box.
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => setActive(formatCommand(command))}
                    onClick={() => run(command)}
                    className={`flex cursor-pointer items-baseline gap-3 px-3 py-1.5 ${i === activeIndex ? "bg-selected text-on-selected" : ""}`}
                  >
                    <span className="shrink-0 font-semibold">{pageTitle(command)}</span>
                    <span className="min-w-0 truncate text-muted">
                      {option.guess ? "Open this ticker" : detail(command, onPage, options[i - 1]?.command.symbol === command.symbol ? undefined : option.company)}
                    </span>
                    <span className="ml-auto shrink-0 text-xs text-muted">{command.fn}</span>
                  </li>
                </Fragment>
              ))}
            </ul>
            <p role="status" className="px-3 pb-2 text-muted empty:hidden">
              {!typed
                ? ""
                : looking
                  ? "Looking for companies…"
                  : lookup.error
                    ? `Companies can't be looked up by name now. ${lookup.error.message}`
                    : options.length === 0 && `Nothing is called “${value.trim()}”. Try a company, a ticker or a word like movers.`}
            </p>
            <p className="hidden border-t border-border px-3 py-1.5 text-xs text-muted md:block">
              ↑ ↓ to choose, Enter to open
              {into && (
                <>
                  {" "}
                  in <b className="font-semibold text-foreground">{into.title}</b>
                  {into.next && ", Tab for another tile"}
                </>
              )}
              , Esc to close
            </p>
          </>
        )}
      </dialog>
    </>
  );
}

/** With nothing typed: what you opened last, the stock on screen, and every page. */
function browse(recent: Command[], symbol: string | undefined): Option[] {
  const all: Option[] = [
    ...recent.map((command) => ({ command, section: "Opened last" })),
    ...(symbol === undefined ? [] : STOCK.tabs.flatMap(({ fn, also = [] }) => [fn, ...also].map((each) => ({ command: { fn: each, symbol, args: [] }, section: symbol })))),
    ...PAGES.flatMap(({ tabs }) => tabs.map(({ fn, arg }) => ({ command: { fn, args: arg ? [arg] : [] }, section: "Pages" }))),
  ];
  const first = new Map(all.toReversed().map((option) => [formatCommand(option.command), option]));
  return all.filter((option) => first.get(formatCommand(option.command)) === option);
}

/** Which company it is, where that's worth saying, or else what the page or tile shows. */
function detail(command: Command, onPage: boolean, company?: Company) {
  if (company?.name) return [company.name, company.exchange].filter(Boolean).join(" · ");
  const { tab } = placeOf(command);
  // A tile shows one part of a tab that has several.
  return (onPage || !tab.also ? tab.description : undefined) ?? FUNCTION_BY_CODE.get(command.fn)?.description;
}

function Glass() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 4 4" />
    </svg>
  );
}
