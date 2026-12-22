// What PORT's parts share.
export const FIELD = "min-w-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 placeholder:text-muted focus:border-amber focus:outline-none";
export const BUTTON = "rounded-sm px-1.5 py-0.5 text-muted hover:bg-border hover:text-foreground";

const shares = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
export const formatShares = (value: number) => shares.format(value);
