"use client";

import { useState } from "react";
import type { Command } from "@/lib/commands";
import { PORTFOLIO_TABS } from "@/lib/pages";
import { BASES, type Portfolio as Positions } from "@/lib/portfolio";
import type { TypedRules } from "@/lib/targets";
import { CommandLink } from "../PageLink";
import { TAB, TAB_ROW } from "../PageTabs";
import { Move } from "./Move";
import { NotInTotal } from "./NotInTotal";
import { PortfolioExposure } from "./PortfolioExposure";
import { PortfolioHoldings } from "./PortfolioHoldings";
import { holdingLabel } from "./portfolioLook";
import { PortfolioMoney } from "./PortfolioMoney";
import { PortfolioReturn } from "./PortfolioReturn";
import { PortfolioRisk } from "./PortfolioRisk";
import { PortfolioTargets } from "./PortfolioTargets";
import { QuotesError } from "./quotes";
import { Figure, Totals } from "./Totals";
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
  const { gain } = valued;
  const empty = valued.holdings.length === 0 && valued.cash.length === 0;
  const names = new Map(valued.holdings.map(({ symbol, quote, own }) => [symbol, quote?.name ?? own?.name]));
  const label = (symbol: string) => holdingLabel(symbol, names.get(symbol));

  const tabs = !empty && (
    <nav aria-label="Portfolio" className="flex flex-wrap gap-x-5">
      {PORTFOLIO_TABS.map(({ title, fn, arg }) => (
        <CommandLink key={title} command={{ fn, args: arg ? [arg] : [] }} onOpen={onOpen} aria-current={arg === view ? "page" : undefined} className={TAB(arg === view)}>
          {title}
        </CommandLink>
      ))}
    </nav>
  );

  return (
    <div className="@container flex flex-col gap-3">
      <Totals
        valued={valued}
        loading={loading}
        label={
          <label>
            Portfolio, in{" "}
            <select
              value={base}
              disabled={save.isPending}
              onChange={(e) => save.mutate({ ...portfolio, base: e.target.value })}
              className="rounded-sm bg-background text-foreground focus-visible:outline focus-visible:outline-accent"
            >
              {[...new Set([base, ...BASES])].map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
        }
      >
        {gain && <GainParts {...gain} />}
      </Totals>

      <QuotesError error={error} hasData={hasData} />
      {!loading && <NotInTotal valued={valued} />}
      {empty || view === undefined ? (
        <PortfolioHoldings portfolio={portfolio} valued={valued} loading={loading} save={save} tabs={tabs} onOpen={onOpen} />
      ) : (
        <>
          <div className={TAB_ROW}>{tabs}</div>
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
    <>
      <Figure label="From prices">
        <Move amount={fromPrice} />
      </Figure>
      <Figure label="From currencies">
        <Move amount={Math.round(total) - fromPrice - rest} />
      </Figure>
      {rest !== 0 && (
        <Figure label="Not split">
          <Move amount={rest} />
        </Figure>
      )}
    </>
  );
}
