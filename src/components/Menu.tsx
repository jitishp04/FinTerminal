import type { ReactNode } from "react";
import { LOOKS } from "@/lib/looks";
import { MENU, type Page } from "@/lib/pages";
import { chooseLook, useChosenLook } from "./look";
import { PageLink } from "./PageLink";

const ICONS: Record<string, ReactNode> = {
  portfolio: (
    <>
      <path d="M9 2.5A6.5 6.5 0 1 0 15.5 9H9z" />
      <path d="M11.8 2.8a6.5 6.5 0 0 1 3.4 3.4h-3.4z" />
    </>
  ),
  watchlist: <path d="m9 2.3 2 4.3 4.7.6-3.4 3.2.8 4.7L9 12.8l-4.1 2.3.8-4.7L2.3 7.2l4.7-.6z" />,
  markets: (
    <>
      <circle cx="9" cy="9" r="6.5" />
      <path d="M2.5 9h13M9 2.5c4 3.6 4 9.4 0 13M9 2.5c-4 3.6-4 9.4 0 13" />
    </>
  ),
  economy: <path d="M2.5 14.5h13M4 11.5l3.5-4 3 2.5 4-6" />,
  "find-stocks": <path d="M2.5 4.5h13M5 9h8M7.5 13.5h3" />,
  news: <path d="M3 3.5h12v11H3zM6 7h6M6 10.5h4" />,
};

/** The pages: down the left side, or along the bottom of a phone. */
export function Menu({ current, onPanels }: { current?: Page; onPanels: () => void }) {
  const look = useChosenLook();
  return (
    <nav aria-label="Pages" className="flex shrink-0 flex-col border-t border-border bg-panel md:w-48 md:border-t-0 md:border-r md:p-2">
      <p className="hidden px-2 pt-1 pb-3 font-semibold md:block">FinTerminal</p>
      <ul className="flex md:flex-col md:gap-0.5">
        {MENU.map((page) => (
          <li key={page.slug} className="min-w-0 flex-1">
            <PageLink
              href={`/${page.slug}`}
              aria-current={page === current ? "page" : undefined}
              className={`flex flex-col items-center gap-1 rounded-sm px-0.5 py-2 text-[0.6875rem] tracking-tight max-md:font-[family-name:var(--font-inter)] focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-accent md:flex-row md:gap-2.5 md:px-2 md:text-[length:inherit] md:tracking-normal ${page === current ? "bg-selected font-semibold text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
            >
              <svg aria-hidden viewBox="0 0 18 18" className="size-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                {ICONS[page.slug]}
              </svg>
              <span className="max-w-full truncate">{page.title}</span>
            </PageLink>
          </li>
        ))}
      </ul>
      <div className="mt-auto hidden flex-col gap-0.5 border-t border-border pt-2 text-muted md:flex">
        <PageLink href="/desk" onOpen={onPanels} className="rounded-sm px-2 py-1 hover:bg-hover hover:text-foreground">
          Four panels
        </PageLink>
        <PageLink href="/help" className="rounded-sm px-2 py-1 hover:bg-hover hover:text-foreground">
          All functions
        </PageLink>
        <label className="flex items-center gap-2 px-2 py-1">
          Look
          <select value={look} onChange={(e) => chooseLook(e.target.value)} className="min-w-0 flex-1 rounded-sm border border-border bg-background text-foreground">
            <option value="">As Windows</option>
            {LOOKS.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
    </nav>
  );
}
