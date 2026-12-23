// What the portfolio's parts share.
export const FIELD = "min-w-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 placeholder:text-muted focus:border-accent focus:outline-none";
export const BUTTON = "rounded-sm px-1.5 py-0.5 text-muted hover:bg-hover hover:text-foreground focus-visible:outline focus-visible:outline-accent";
/** One with an edge, for what stands by itself. */
export const EDGED = `${BUTTON} border border-border disabled:opacity-50`;
/** The one that saves. */
export const PRIMARY =
  "rounded-sm border border-foreground bg-foreground px-2 py-0.5 text-background focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-transparent disabled:text-muted";
/** What opens an explanation. */
export const SUMMARY = "w-fit cursor-pointer hover:text-foreground focus-visible:outline focus-visible:outline-accent";

/** What to call a holding: its symbol, or its name where the symbol is only a code, as Yahoo's for a Swedish fund (0P0000…) and an ISIN are. */
export const holdingLabel = (symbol: string, name: string | undefined) => (name && /^(0P|[A-Z]{2}[A-Z0-9]{9}\d$)/.test(symbol) ? name : symbol);

const shares = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
export const formatShares = (value: number) => shares.format(value);
