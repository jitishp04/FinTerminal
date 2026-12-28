"use client";

import { type ReactNode, useMemo } from "react";
import { formatDay, formatPrice } from "@/lib/format";
import type { Setting, Settings, Trial } from "@/lib/playground";
import { compareSettings, type Half, keptOf, ordinal, placeOf, shade, shortHalves, type Tried, triedOf } from "@/lib/playgroundSettings";

type Part = "older" | "newer";

const PARTS: Part[] = ["older", "newer"];

/** One decimal: `5.6%`. Adding 0 takes the minus off a -0. */
const percent = (fraction: number) => `${formatPrice(Math.round(1000 * fraction) / 10 + 0, 1)}%`;

const brief = ({ brief: short, show }: Setting, value: number) => (short ?? show)(value);

/** Kept on one line: a "×" alone at the start of one says nothing. */
const unbroken = (text: string) => text.replaceAll(" ", "\u00a0");

/** What other settings made, in the older years and in the newer ones. */
export function PlaygroundSettings({ trial, onUse }: { trial: Trial; onUse: (settings: Settings) => void }) {
  const { days, algorithm, cost, settings: used } = trial;
  // Moving a slider makes a new trial, but one whose other values are tried here anyway changes none of these figures.
  const kept = JSON.stringify(keptOf(algorithm, used));
  const { tried, best, ...halves } = useMemo(() => compareSettings(days, algorithm, cost, JSON.parse(kept) as Settings), [days, algorithm, cost, kept]);
  const varied = triedOf(algorithm);
  const [down, across] = varied;
  const returns = tried.flatMap(({ older, newer }) => [older, newer]);
  const lowest = Math.min(...returns);
  const highest = Math.max(...returns);

  const valuesOf = (settings: Settings) => varied.map((setting) => brief(setting, settings[setting.id]));
  const isUsed = ({ settings }: Tried) => algorithm.settings.every(({ id }) => settings[id] === used[id]);
  const cell = (one: Tried, part: Part) => (
    <td key={`${part} ${valuesOf(one.settings).join()}`} className={`rounded-sm p-0 ${one === best ? "outline-2 outline-foreground" : ""}`}>
      <button
        type="button"
        onClick={() => onUse(one.settings)}
        aria-current={isUsed(one) || undefined}
        aria-label={`${valuesOf(one.settings).join(", ")}: ${percent(one[part])} a year${one === best ? ", the best of the older years" : ""}`}
        style={{ background: shade(one[part], lowest, highest) }}
        className="relative block w-full rounded-sm py-2 text-center text-xs outline-accent hover:outline focus-visible:outline-2 focus-visible:-outline-offset-4 @lg:text-sm"
      >
        {percent(one[part])}
        {isUsed(one) && <Dot className="absolute top-1 right-1" />}
      </button>
    </td>
  );

  const notes = (
    <div className="flex flex-col gap-2 text-xs text-muted">
      <p className="flex flex-wrap gap-x-5 gap-y-1">
        {best && (
          <Key mark={<span aria-hidden className="h-3 w-4 rounded-xs outline-2 -outline-offset-1 outline-foreground" />}>Best of the older years</Key>
        )}
        {tried.some(isUsed) && <Key mark={<Dot />}>Your settings</Key>}
      </p>
      <p>
        Each figure is what those settings made a year in those years, costs included. The stronger its shade, the more they made. {across && `Down: “${down.label}”. Across: “${across.label}”. `}Click one to use it.
        {varied.length < algorithm.settings.length && " Your other settings are the same in all of them."}
      </p>
      {shortHalves(halves) && <p className="text-warn">Each half is under a year, so a return a year makes more of its ups and downs than there was.</p>}
      {best && (
        <p>
          The more settings you try, the easier it is to find a lucky one: one of these {tried.length} had to come first in the older years, whether or not it means anything. The newer years, which had no say in it, are the test.
        </p>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <p>
        {best ? (
          <>
            The best {across ? "settings" : "setting"} of the older years, {valuesOf(best.settings).map(unbroken).join(" and ")}, came {ordinal(placeOf(best, tried))} of {tried.length} in the newer ones.{" "}
            {best.older === 0 && `${across ? "They" : "It"} never bought in the older years, and all that did lost money. `}
            <span className="text-muted">If the best keeps changing, the settings fit the past, not the stock.</span>
          </>
        ) : (
          `All ${tried.length} settings made the same in the older years, so none of them was the best.`
        )}
      </p>
      <div className="grid items-start gap-x-9 gap-y-5 @3xl:grid-cols-2">
        {across ? (
          PARTS.map((part) => (
            <table key={part} className={TABLE}>
              <caption className="mb-1 px-[3px] text-left">
                <HalfTitle half={halves[part]} />
              </caption>
              <thead>
                <tr>
                  <td className="w-16 @lg:w-20" />
                  {across.tries.map((value) => (
                    <th key={value} scope="col" className={HEAD}>
                      {brief(across, value)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {down.tries.map((value) => (
                  <tr key={value}>
                    <th scope="row" className={`text-left ${HEAD}`}>
                      {brief(down, value)}
                    </th>
                    {tried.filter(({ settings }) => settings[down.id] === value).map((one) => cell(one, part))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))
        ) : (
          <table aria-label="Each setting in the older and the newer years" className={TABLE}>
            <thead>
              <tr className="align-bottom">
                <td className="w-16 @lg:w-20" />
                {PARTS.map((part) => (
                  <th key={part} scope="col" className="pb-1 text-left font-normal">
                    <HalfTitle half={halves[part]} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tried.map((one) => (
                <tr key={one.settings[down.id]}>
                  <th scope="row" className={`text-left ${HEAD}`}>
                    {brief(down, one.settings[down.id])}
                  </th>
                  {PARTS.map((part) => cell(one, part))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!across && notes}
      </div>
      {across && notes}
    </div>
  );
}

/** The space around its cells goes past its sides, so its text lines up with the rest. */
const TABLE = "-mx-[3px] w-[calc(100%+6px)] table-fixed border-separate border-spacing-[3px]";
const HEAD = "text-xs font-normal text-muted";

function HalfTitle({ half: { from, to, holding } }: { half: Half }) {
  return (
    <span className="flex flex-wrap items-baseline justify-between gap-x-4">
      <span className="font-semibold">
        {formatDay(from)} to {formatDay(to)}
      </span>
      <span className="text-xs text-muted">Just holding: {percent(holding)} a year</span>
    </span>
  );
}

const Dot = ({ className = "" }: { className?: string }) => <span aria-hidden className={`size-1.5 rounded-full bg-foreground ${className}`} />;

const Key = ({ mark, children }: { mark: ReactNode; children: ReactNode }) => (
  <span className="flex items-center gap-1.5">
    {mark}
    {children}
  </span>
);
