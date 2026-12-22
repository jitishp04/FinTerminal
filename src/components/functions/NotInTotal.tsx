import type { ValuedPortfolio } from "@/lib/portfolio";

/** What has no price or exchange rate, so the portfolio's total is without it. */
export function NotInTotal({ valued: { holdings, cash } }: { valued: ValuedPortfolio }) {
  const all = [...holdings.map(({ symbol, missing }) => ({ name: symbol, missing })), ...cash.map(({ currency, missing }) => ({ name: `${currency} cash`, missing }))];
  const leftOut = all.filter(({ missing }) => missing);
  if (leftOut.length === 0) return null;
  return (
    <p role="status" className="text-warn">
      Not in the total: {leftOut.map(({ name, missing }) => `${name} (${missing})`).join(", ")}.
    </p>
  );
}
