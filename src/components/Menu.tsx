import type { ReactNode } from "react";
import { MENU, type Page } from "@/lib/pages";
import { PageLink } from "./PageLink";

const ICONS: Record<string, ReactNode> = {
  home: <path d="M2.5 8.3 9 2.8l6.5 5.5M4.3 7v8h9.4V7M7.3 15v-4h3.4v4" />,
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
  playground: <path d="M7 2.5h4M8 2.5v4.7l-4 6.4c-.6 1 .1 1.9 1.1 1.9h7.8c1 0 1.7-.9 1.1-1.9L10 7.2V2.5M5.8 11h6.4" />,
  news: <path d="M3 3.5h12v11H3zM6 7h6M6 10.5h4" />,
};

/** The pages along the bottom of a phone. */
export const BottomMenu = ({ current }: { current?: Page }) => (
  <nav aria-label="Pages" className="border-t border-border bg-panel md:hidden">
    <ul className="flex">
      {MENU.map((page) => (
        <li key={page.slug} className="min-w-0 flex-auto">
          <PageLink
            href={`/${page.slug}`}
            aria-current={page === current ? "page" : undefined}
            className={`flex flex-col items-center gap-1 px-0.5 py-2 text-[0.6875rem] tracking-tight focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-accent ${page === current ? "font-semibold" : "text-muted hover:text-foreground"}`}
          >
            <svg aria-hidden viewBox="0 0 18 18" className="size-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              {ICONS[page.slug]}
            </svg>
            <span className="max-w-full truncate">{page.title}</span>
          </PageLink>
        </li>
      ))}
    </ul>
  </nav>
);

/** The same pages across the top, by name alone. */
export const TopMenu = ({ current }: { current?: Page }) => (
  <>
    <PageLink href="/" className="mr-2 shrink-0 rounded-sm font-semibold focus-visible:outline focus-visible:outline-accent max-lg:hidden">
      FinTerminal
    </PageLink>
    <nav aria-label="Pages" className="shrink-0 self-stretch max-md:hidden">
      <ul className="flex h-full gap-4 lg:gap-5">
        {MENU.map((page) => (
          <li key={page.slug} className="flex">
            <PageLink
              href={`/${page.slug}`}
              aria-current={page === current ? "page" : undefined}
              className={`flex items-center border-y border-transparent whitespace-nowrap focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-accent ${page === current ? "border-b-foreground" : "text-muted hover:text-foreground"}`}
            >
              {page.title}
            </PageLink>
          </li>
        ))}
      </ul>
    </nav>
  </>
);
