// What PORT's parts share.
export const FIELD = "min-w-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 placeholder:text-muted focus:border-accent focus:outline-none";
export const BUTTON = "rounded-sm px-1.5 py-0.5 text-muted hover:bg-hover hover:text-foreground";

/** What to call a holding: its symbol, or its name where the symbol is only a code, as Yahoo's for a Swedish fund (0P0000…) and an ISIN are. */
export const holdingLabel = (symbol: string, name: string | undefined) => (name && /^(0P|[A-Z]{2}[A-Z0-9]{9}\d$)/.test(symbol) ? name : symbol);

const shares = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
export const formatShares = (value: number) => shares.format(value);
