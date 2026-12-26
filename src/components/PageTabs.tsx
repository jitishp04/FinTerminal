import type { Command } from "@/lib/commands";
import type { Tab } from "@/lib/pages";
import { CommandLink } from "./PageLink";

interface PageTabsProps {
  label: string;
  tabs: Tab[];
  open: Tab;
  symbol?: string;
  onOpen: (command: Command) => void;
}

/** A tab, with a line under the open one, on the line under them all. */
export const TAB = (open: boolean) =>
  `-mb-px block border-b py-1.5 focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-accent ${open ? "border-foreground" : "border-transparent text-muted hover:text-foreground"}`;

/** Around tabs that aren't in a page's heading: the line under them, from edge to edge. */
export const TAB_ROW = "-mx-(--pad) border-b border-border px-(--pad)";

/** A page's tabs, each at its own address. */
export function PageTabs({ label, tabs, open, symbol, onOpen }: PageTabsProps) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-x-5">
        {tabs.map((tab) => (
          <li key={tab.slug}>
            <CommandLink
              command={{ fn: tab.fn, symbol, args: tab.arg ? [tab.arg] : [] }}
              onOpen={onOpen}
              aria-current={tab === open ? "page" : undefined}
              className={TAB(tab === open)}
            >
              {tab.title}
            </CommandLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
