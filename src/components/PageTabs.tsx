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

/** A page's tabs, each at its own address. */
export function PageTabs({ label, tabs, open, symbol, onOpen }: PageTabsProps) {
  return (
    <nav aria-label={label}>
      <ul className="-mx-1.5 flex flex-wrap gap-0.5">
        {tabs.map((tab) => (
          <li key={tab.slug}>
            <CommandLink
              command={{ fn: tab.fn, symbol, args: [] }}
              onOpen={onOpen}
              aria-current={tab === open ? "page" : undefined}
              className={`block rounded-sm px-1.5 py-0.5 focus-visible:outline focus-visible:outline-accent ${tab === open ? "bg-selected text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
            >
              {tab.title}
            </CommandLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
