import type { ReactNode } from "react";
import { formatInteger, formatPercent } from "@/lib/format";
import type { ValuedPortfolio } from "@/lib/portfolio";
import { Move, toneOf } from "./Move";

interface TotalsProps {
  /** Over the total: what it is, and in which currency. */
  label: ReactNode;
  valued: ValuedPortfolio;
  loading: boolean;
  /** More figures, after the others. */
  children?: ReactNode;
}

/** What the portfolio is worth, and beside it how it's doing. */
export function Totals({ label, valued: { total, today, todayPercent, gain, cash }, loading, children }: TotalsProps) {
  const inCash = cash.reduce((sum, { value = 0 }) => sum + value, 0);
  return (
    <div className="flex flex-wrap items-end gap-x-9 gap-y-3">
      <div>
        <div className="text-muted">{label}</div>
        <p className="mt-1.5 text-[2.75rem] leading-none font-semibold tracking-[-0.03em] [font-kerning:none] [font-variant-numeric:normal]">{loading && total === 0 ? "…" : formatInteger(total)}</p>
      </div>
      {!loading && (
        <dl className="flex flex-wrap gap-x-5 gap-y-2 @3xl:gap-x-9">
          {total > 0 && (
            <Figure label="Today" percent={todayPercent} tone={today}>
              <Move amount={today} />
            </Figure>
          )}
          {gain && (
            <Figure label="Since you bought" percent={gain.percent} tone={gain.total}>
              <Move amount={gain.total} />
            </Figure>
          )}
          {inCash > 0 && <Figure label="Cash">{formatInteger(inCash)}</Figure>}
          {children}
        </dl>
      )}
    </div>
  );
}

/** A figure under what it is, with a word about it after it, for a row of them at the top of a page. */
export const Fact = ({ name, value, note }: { name: string; value: ReactNode; note?: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted">{name}</dt>
    <dd>
      <span className="text-base font-semibold">{value}</span> {note && <span className="text-xs text-muted">{note}</span>}
    </dd>
  </div>
);

/** One figure beside the total, with its percent after it in small. */
export const Figure = ({ label, percent, tone = 0, children }: { label: string; percent?: number; tone?: number; children: ReactNode }) => (
  <div>
    <dt className="text-muted">{label}</dt>
    <dd className="text-lg leading-snug font-semibold">
      {children}
      {percent !== undefined && <span className={`ml-2 text-xs font-normal ${toneOf(tone)}`}>{formatPercent(percent)}</span>}
    </dd>
  </div>
);
