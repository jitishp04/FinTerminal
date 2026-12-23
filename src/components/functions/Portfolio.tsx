"use client";

import { useState } from "react";
import type { Command } from "@/lib/commands";
import { formatInteger, formatPercent } from "@/lib/format";
import { PORTFOLIO_TABS } from "@/lib/pages";
import { BASES, type Portfolio as Positions } from "@/lib/portfolio";
import type { TypedRules } from "@/lib/targets";
import { CommandLink } from "../PageLink";
import { Move, toneOf } from "./Move";
import { NotInTotal } from "./NotInTotal";
import { PortfolioExposure } from "./PortfolioExposure";
import { PortfolioHoldings } from "./PortfolioHoldings";
import { FIELD, holdingLabel } from "./portfolioLook";
import { PortfolioMoney } from "./PortfolioMoney";
import { PortfolioReturn } from "./PortfolioReturn";
import { PortfolioRisk } from "./PortfolioRisk";
import { PortfolioTargets } from "./PortfolioTargets";
import { QuotesError } from "./quotes";
import { usePortfolio, useValued } from "./usePortfolio";

/** What you own, valued in one currency on live prices. `view` is the tab: "RISK", or none for the holdings. */
export function Portfolio({ view, onOpen }: { view?: string; onOpen: (command: Command) => void }) {
  const { portfolio, error, save } = usePortfolio();
  if (portfolio) return <PortfolioPanel view={view} portfolio={portfolio} save={save} onOpen={onOpen} />;
  return error ? (
    <p role="alert" className="text-down">
      Couldn&apos;t load your portfolio: {error.message}
    </p>
  ) : (
    <p role="status" className="text-muted">
      Loading your portfolio…
    </p>
  );
}

interface PanelProps {
  view?: string;
  portfolio: Positions;
  save: ReturnType<typeof usePortfolio>["save"];
  onOpen: (command: Command) => void;
}

/** The totals, on live prices, over whichever view is open. */
function PortfolioPanel({ view, portfolio, save, onOpen }: PanelProps) {
  const { base } = portfolio;
  const [typedRules, setTypedRules] = useState<TypedRules | null>(null);
  const [money, setMoney] = useState("");
  const { valued, loading, error, hasData } = useValued(portfolio);
  const { total, today, gain } = valued;
  const empty = valued.holdings.length === 0 && valued.cash.length === 0;
  const names = new Map(valued.holdings.map(({ symbol, quote, own }) => [symbol, quote?.name ?? own?.name]));
  const label = (symbol: string) => holdingLabel(symbol, names.get(symbol));

  const tabs = !empty && (
    <nav aria-label="Portfolio" className="-ml-1.5 flex flex-wrap gap-0.5">
      {PORTFOLIO_TABS.map(({ title, fn, arg }) => (
        <CommandLink
          key={title}
          command={{ fn, args: arg ? [arg] : [] }}
          onOpen={onOpen}
          aria-current={arg === view ? "page" : undefined}
          className={`rounded-sm px-1.5 py-0.5 focus-visible:outline focus-visible:outline-accent ${arg === view ? "bg-selected text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
        >
          {title}
        </CommandLink>
      ))}
    </nav>
  );

  return (
    <div className="@container flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <p className="flex items-baseline gap-2">
          <span className="sr-only">Total</span>
          <span className="text-2xl leading-tight font-semibold tracking-tight">{loading && total === 0 ? "…" : formatInteger(total)}</span>
          <select aria-label="Currency to value everything in" value={base} disabled={save.isPending} onChange={(e) => save.mutate({ ...portfolio, base: e.target.value })} className={FIELD}>
            {[...new Set([base, ...BASES])].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </p>
        {!loading && total > 0 && (
          <p>
            <span className="text-muted">Today </span>
            <Move amount={today} />
            {valued.todayPercent !== undefined && <span className={toneOf(today)}> ({formatPercent(valued.todayPercent)})</span>}
          </p>
        )}
        {!loading && gain && (
          <>
            <p>
              <span className="text-muted">Gain </span>
              <Move amount={gain.total} />
              <span className={toneOf(gain.total)}> ({formatPercent(gain.percent)})</span>
            </p>
            <GainParts {...gain} />
          </>
        )}
      </div>

      <QuotesError error={error} hasData={hasData} />
      {!loading && <NotInTotal valued={valued} />}
      {empty || view === undefined ? (
        <PortfolioHoldings portfolio={portfolio} valued={valued} loading={loading} save={save} tabs={tabs} onOpen={onOpen} />
      ) : (
        <>
          {tabs}
          {save.error && (
            <p role="alert" className="text-down">
              Couldn&apos;t save: {save.error.message}
            </p>
          )}
          {loading ? (
            <p role="status" className="text-muted">
              Loading prices…
            </p>
          ) : view === "EXPOSURE" ? (
            <PortfolioExposure valued={valued} label={label} />
          ) : view === "RISK" ? (
            <PortfolioRisk valued={valued} base={base} label={label} names={names} onOpen={onOpen} />
          ) : view === "RETURN" ? (
            <PortfolioReturn portfolio={portfolio} label={label} />
          ) : view === "MONEY" ? (
            <PortfolioMoney portfolio={portfolio} valued={valued} label={label} names={names} typed={money} onType={setMoney} onOpen={onOpen} />
          ) : (
            <PortfolioTargets
              portfolio={portfolio}
              valued={valued}
              label={label}
              names={names}
              typed={typedRules}
              onType={setTypedRules}
              busy={save.isPending}
              onSave={(next) => save.mutate(next, { onSuccess: () => setTypedRules(null) })}
              onOpen={onOpen}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The gain's parts in whole numbers. The last is what the others leave of the rounded total, so they always add up to it. */
function GainParts({ total, price, unsplit }: { total: number; price: number; unsplit: number }) {
  const [fromPrice, rest] = [Math.round(price), Math.round(unsplit)];
  return (
    <p className="text-xs text-muted">
      From share prices <Move amount={fromPrice} />, from exchange rates <Move amount={Math.round(total) - fromPrice - rest} />
      {rest !== 0 && (
        <>
          , not split <Move amount={rest} />
        </>
      )}
    </p>
  );
}
