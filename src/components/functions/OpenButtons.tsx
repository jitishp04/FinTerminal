import type { Command } from "@/lib/commands";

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
        <button
          key={fn}
          type="button"
          onClick={(e) => {
            // In the watchlist, the row's own click opens something else.
            e.stopPropagation();
            onOpen({ fn, symbol, args: [] });
          }}
          aria-label={`${title} for ${symbol}`}
          title={`${title} for ${symbol}`}
          className="rounded-sm border border-border px-1 text-xs text-muted hover:border-amber hover:text-amber focus-visible:outline focus-visible:outline-amber"
        >
          {fn}
        </button>
      ))}
    </div>
  );
}
