import type { Command } from "@/lib/commands";
import { CommandLink } from "../PageLink";

/** The functions a symbol gets a button for, opened as if "<SYM> <fn>" were typed. */
const FUNCTIONS = [
  { fn: "THS", title: "Thesis check" },
  { fn: "DCA", title: "DCA optimizer" },
];

/** THS and DCA buttons for `symbol`, as the watchlist's rows and the brief's table have. */
export function OpenButtons({ symbol, onOpen }: { symbol: string; onOpen: (command: Command) => void }) {
  return (
    <div className="flex gap-0.5">
      {FUNCTIONS.map(({ fn, title }) => (
        <CommandLink
          key={fn}
          command={{ fn, symbol, args: [] }}
          onOpen={onOpen}
          aria-label={`${title} for ${symbol}`}
          title={`${title} for ${symbol}`}
          className="rounded-sm border border-border px-1 text-xs text-muted hover:border-accent hover:text-foreground focus-visible:outline focus-visible:outline-accent"
        >
          {fn}
        </CommandLink>
      ))}
    </div>
  );
}
