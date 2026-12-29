"use client";

import { useDeferredValue, useId, useMemo, useSyncExternalStore } from "react";
import { ALGORITHMS } from "@/lib/algorithms";
import { formatDay, formatInteger } from "@/lib/format";
import { type Algorithm, ENOUGH_DAYS, endOf, type Outcome, type Settings, START_MONEY, type Trial, tryOut, WARM_UP, yearly } from "@/lib/playground";
import { algorithmOf, MAX_COST, readSetup, type Setup, setupStore } from "@/lib/playgroundSetup";
import { steady } from "@/lib/risk";
import type { History } from "@/lib/types";
import { useHistory } from "./DcaOptimizer";
import { PlaygroundLuck } from "./PlaygroundLuck";
import { PlaygroundMoney } from "./PlaygroundMoney";
import { PlaygroundPrice } from "./PlaygroundPrice";
import { PlaygroundSettings } from "./PlaygroundSettings";
import { PlaygroundTrades } from "./PlaygroundTrades";
import { SettingField } from "./SettingField";
import { Slider } from "./Slider";
import { SourceError } from "./SourceError";
import { StockField } from "./StockField";

const percent = (fraction: number, decimals: number) => `${(100 * fraction).toFixed(decimals)}%`;

/** LAB: a trading algorithm on a stock's past, beside just holding it, and what its result is worth. `view` is the tab's argument. */
export function Playground({ view }: { view?: string }) {
  const raw = useSyncExternalStore(setupStore.subscribe, setupStore.getSnapshot, setupStore.getServerSnapshot);
  const setup = useMemo(() => readSetup(raw), [raw]);
  const change = (next: Partial<Setup>) => setupStore.save(JSON.stringify({ ...setup, ...next }));
  const algorithm = algorithmOf(setup.algorithm);
  const own = setup.settings[algorithm.id];
  const use = (settings: Settings) => change({ settings: { ...setup.settings, [algorithm.id]: settings } });

  return (
    <div className="@container h-full">
      <div className="-m-(--pad) flex min-h-[calc(100%+2*var(--pad))] flex-col @4xl:h-[calc(100%+2*var(--pad))] @4xl:flex-row">
        <section aria-label="What to try" className="relative flex shrink-0 flex-col gap-4 border-b border-border p-(--pad) @4xl:w-72 @4xl:overflow-y-auto @4xl:border-r @4xl:border-b-0">
          <StockField stock={setup.stock} onPick={(stock) => change({ stock })} />
          <Algorithms chosen={algorithm} onChoose={({ id }) => change({ algorithm: id })} />
          <div className="grid gap-x-8 gap-y-2 @md:grid-cols-2 @3xl:grid-cols-3 @4xl:grid-cols-1">
            {algorithm.settings.map((setting) => (
              <SettingField key={setting.id} setting={setting} value={own[setting.id]} onChange={(value) => use({ ...own, [setting.id]: value })} />
            ))}
            <Slider label="Cost of each trade" min={0} max={MAX_COST} step={0.0005} value={setup.cost} text={percent(setup.cost, 2)} onChange={(cost) => change({ cost })} />
          </div>
          <About algorithm={algorithm} className="@max-4xl:hidden" />
        </section>
        <Result setup={setup} view={view} onUse={use} />
        {/* Where it's narrow, the result comes first. */}
        <About algorithm={algorithm} className="px-(--pad) pb-(--pad) @4xl:hidden" />
      </div>
    </div>
  );
}

const About = ({ algorithm, className }: { algorithm: Algorithm; className: string }) => (
  <p className={`text-xs text-muted ${className}`}>
    {algorithm.idea} It reads one day&apos;s close and trades at the next day&apos;s, all in or all out. Cash earns nothing, and tax isn&apos;t counted. The past is no forecast or recommendation, and the stocks you know today are the ones that lasted.
  </p>
);

function Algorithms({ chosen, onChoose }: { chosen: Algorithm; onChoose: (algorithm: Algorithm) => void }) {
  // Its own on a desk with two of these, where a shared name would let only one be chosen.
  const name = useId();
  return (
    <fieldset>
      <legend className="text-xs text-muted">Algorithm</legend>
      <div className="-mx-2 mt-1 grid grid-cols-2 @4xl:grid-cols-1">
        {ALGORITHMS.map((algorithm) => (
          <label
            key={algorithm.id}
            className="cursor-pointer rounded-sm px-2 py-1 outline-accent hover:bg-hover has-checked:bg-selected has-checked:text-on-selected has-focus-visible:outline"
          >
            <input type="radio" name={name} checked={algorithm === chosen} onChange={() => onChoose(algorithm)} className="sr-only" />
            <span className="block">{algorithm.name}</span>
            <span className="block text-xs text-muted">{algorithm.line}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Result({ setup, view, onUse }: { setup: Setup; view?: string; onUse: (settings: Settings) => void }) {
  // A slider moves at once, and what it changes follows.
  const { stock, cost, ...shown } = useDeferredValue(setup);
  const { symbol } = stock;
  const history = useHistory(symbol);
  const algorithm = algorithmOf(shown.algorithm);
  const settings = shown.settings[algorithm.id];
  const clean = useMemo(() => history.data && cleaned(history.data), [history.data]);
  const trial = useMemo(() => (clean && clean.days.length >= ENOUGH_DAYS ? tryOut(clean, algorithm, settings, cost) : undefined), [clean, algorithm, settings, cost]);

  return (
    <div className="relative flex min-w-0 flex-1 flex-col gap-4 p-(--pad) @4xl:overflow-y-auto">
      {history.isError ? (
        <SourceError error={history.error} />
      ) : !clean ? (
        <p role="status" className="text-muted">
          Loading {symbol}&apos;s prices…
        </p>
      ) : !trial ? (
        <p role="status" className="text-muted">
          Yahoo has {formatInteger(clean.days.length)} days of prices for {symbol}. Trying an algorithm takes {formatInteger(ENOUGH_DAYS)}, about two years.
        </p>
      ) : (
        <>
          <Summary trial={trial} counted={clean.counted} />
          {clean.jumps.length > 0 && (
            <p role="status" className="text-warn">
              Yahoo&apos;s price for {symbol} jumps more than fivefold on {formatDay(clean.jumps[clean.jumps.length - 1])}. That&apos;s probably a mistake in it, so it counts as no move.
            </p>
          )}
          {view === "LUCK" ? (
            <PlaygroundLuck trial={trial} />
          ) : view === "SETTINGS" ? (
            <PlaygroundSettings trial={trial} onUse={onUse} />
          ) : view === "TRADES" ? (
            <PlaygroundTrades trial={trial} />
          ) : (
            <div className="grid flex-1 gap-x-9 gap-y-6 @4xl:min-h-0 @6xl:grid-cols-2">
              <PlaygroundMoney trial={trial} />
              <PlaygroundPrice trial={trial} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Without the days Yahoo has in another currency: they'd look like sharp falls. */
function cleaned({ symbol, currency, type, days, dividends }: History) {
  const counted = type === "INDEX" ? "costs but not dividends included" : dividends.length > 0 ? "dividends and costs included" : "costs included";
  return { symbol, currency, counted, ...steady(days) };
}

/** "It made 3.2% a year", or "It lost 0.4% a year". */
const result = (yearlyReturn: number) => `${yearlyReturn < 0 ? "lost" : "made"} ${percent(Math.abs(yearlyReturn), 1)}`;

/** `counted` says what is in the figures. */
function Summary({ trial, counted }: { trial: Trial; counted: string }) {
  const { days, outcome, holding, trades, years, algorithm } = trial;
  const sold = trades.filter((trade) => trade.sold !== undefined);
  const won = sold.filter(({ gain }) => gain > 0).length;
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3">
      <div>
        <p className="text-xl font-semibold tracking-tight">
          {trades.length === 0 ? "It never bought." : `It ${result(yearly(endOf(outcome), years))} a year.`} Just holding {result(yearly(endOf(holding), years))}
          {trades.length === 0 && " a year"}.
        </p>
        <p className="text-xs text-muted">
          {formatDay(days[WARM_UP].date)} to {formatDay(days[days.length - 1].date)}, {counted}
        </p>
      </div>
      <table className="text-right whitespace-nowrap [&_td]:border-b [&_td]:border-line [&_td]:py-(--row) [&_td]:pl-2 @md:[&_td]:pl-4 @3xl:[&_td]:pl-7 [&_th]:font-normal [&_thead_th]:border-b [&_thead_th]:border-border [&_thead_th]:pb-(--row) [&_thead_th]:pl-2 [&_thead_th]:text-muted @md:[&_thead_th]:pl-4 @3xl:[&_thead_th]:pl-7">
        <thead>
          <tr>
            <td className="border-border! p-0!" />
            <th scope="col">{formatInteger(START_MONEY)} became</th>
            <th scope="col">Worst fall</th>
            <th scope="col">Invested</th>
            <th scope="col" className="@max-xl:hidden">
              Trades
            </th>
            <th scope="col" className="@max-xl:hidden">
              Won
            </th>
          </tr>
        </thead>
        <tbody>
          <Row name={algorithm.name} line="border-foreground" outcome={outcome} trades={formatInteger(trades.length)} won={sold.length > 0 ? percent(won / sold.length, 0) : undefined} />
          <Row name="Just holding" line="border-muted" outcome={holding} />
        </tbody>
      </table>
    </div>
  );
}

function Row({ name, line, outcome, trades, won }: { name: string; line: string; outcome: Outcome; trades?: string; won?: string }) {
  return (
    <tr>
      <th scope="row" className="border-b border-line text-left">
        <span aria-hidden className={`mr-2 inline-block w-3 border-t-2 align-middle @md:w-4 ${line}`} />
        {name}
      </th>
      <td>{formatInteger(START_MONEY * endOf(outcome))}</td>
      <td>{percent(outcome.worstFall, 0)}</td>
      <td title="The share of days it owned the stock">{percent(outcome.invested, 0)}</td>
      <td className="@max-xl:hidden">{trades}</td>
      <td className="@max-xl:hidden">{won}</td>
    </tr>
  );
}
