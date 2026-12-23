import type { Command } from "@/lib/commands";
import { CommandLink } from "../PageLink";

/** The tabs of a stock that get a button, by their function. */
const TABS = [
  { fn: "THS", title: "Trend" },
  { fn: "DCA", title: "Buy zone" },
];

/** Trend and Buy zone buttons for `symbol`, as the watchlist's rows and the brief's table have. */
export function OpenButtons({ symbol, onOpen }: { symbol: string; onOpen: (command: Command) => void }) {
  return (
    <div className="flex gap-3">
      {TABS.map(({ fn, title }) => (
        <CommandLink
          key={fn}
          command={{ fn, symbol, args: [] }}
          onOpen={onOpen}
          aria-label={`${title} for ${symbol}`}
          title={`${title} for ${symbol}`}
          className="text-xs whitespace-nowrap text-muted hover:text-foreground hover:underline focus-visible:outline focus-visible:outline-accent"
        >
          {title}
        </CommandLink>
      ))}
    </div>
  );
}
