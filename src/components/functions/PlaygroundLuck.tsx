"use client";

import { type ReactNode, useEffect, useState } from "react";
import { formatInteger } from "@/lib/format";
import type { Trial } from "@/lib/playground";
import { fallSays, historiesSay, historyRuns, luckRuns, luckSays, RUNS } from "@/lib/playgroundLuck";
import { FanChart, ShuffleChart } from "./playgroundLuckCharts";

/** How long the settings have to rest before the runs start: a slider on the move changes them many times a second. */
const REST = 200;
/** How long to run before giving way to the page, in milliseconds. */
const SLICE = 12;

/** The runs of one trial, a few at a time: how many are done, and in the end what they gave. Another trial starts them again. */
function useRuns<T>(trial: Trial, start: (trial: Trial) => Generator<number, T, void>): { done: number; result?: T } {
  const [state, setState] = useState<{ trial: Trial; done: number; result?: T }>();
  useEffect(() => {
    const runs = start(trial);
    let idle = 0;
    const slice = () => {
      const until = performance.now() + SLICE;
      let step = runs.next();
      while (!step.done && performance.now() < until) step = runs.next();
      if (step.done) {
        setState({ trial, done: RUNS, result: step.value });
      } else {
        setState({ trial, done: step.value });
        // When the page has nothing better to do, such as following a slider.
        idle = requestIdleCallback(slice);
      }
    };
    const timer = setTimeout(slice, REST);
    return () => {
      clearTimeout(timer);
      cancelIdleCallback(idle);
    };
  }, [trial, start]);
  // What's left of another trial is no answer to this one.
  return state?.trial === trial ? state : { done: 0 };
}

/** Whether the algorithm did better than luck, and how else it could have gone: two Monte Carlo tests, run while this is open. */
export function PlaygroundLuck({ trial }: { trial: Trial }) {
  return (
    // Side by side, the two share their rows, so that the charts line up.
    <div className="grid flex-1 content-start gap-x-9 gap-y-1 @4xl:min-h-0 @6xl:grid-cols-2 @6xl:grid-rows-[auto_auto_minmax(13rem,28rem)_auto]">
      <Shuffles trial={trial} />
      <OtherHistories trial={trial} />
    </div>
  );
}

function Shuffles({ trial }: { trial: Trial }) {
  const { done, result } = useRuns(trial, luckRuns);
  return (
    <Test
      question="Is it better than luck?"
      answer={result && luckSays(result, trial.trades.length > 0)}
      count={`${formatInteger(done)} of ${formatInteger(RUNS)} shuffles`}
      chart={result && <ShuffleChart luck={result} />}
    >
      Each shuffle has the stock&apos;s real days in a random order, so holding makes the same every time, and any pattern is gone. If the algorithm had found a real one, it would beat nearly all of them. Try many settings, though, and sooner or later
      one does by luck.
    </Test>
  );
}

function OtherHistories({ trial }: { trial: Trial }) {
  const { done, result } = useRuns(trial, historyRuns);
  return (
    <Test
      question="How else could it have gone?"
      answer={result && historiesSay(result)}
      count={`${formatInteger(done)} of ${formatInteger(RUNS)} made-up histories`}
      chart={result && <FanChart histories={result} />}
    >
      Each history is stretches of about a year from the stock&apos;s real past, glued together in a new order. The wide band has 9 in 10 of them, the inner one half, and the line is the middle. They only hold what has happened before, so the future
      can be worse. {/* Takes its room from the start, so that nothing moves when it comes. */}
      <span className={result ? undefined : "invisible"}>{result ? fallSays(result) : "In 1 in 20, the worst fall was deeper than 50%."}</span>
    </Test>
  );
}

interface TestProps {
  question: string;
  /** Not there until the runs are done. */
  answer?: string;
  /** How far they are. */
  count: string;
  chart: ReactNode;
  /** What the runs are, and how to read the chart. */
  children: ReactNode;
}

function Test({ question, answer, count, chart, children }: TestProps) {
  return (
    <section aria-label={question} className="row-span-4 grid min-w-0 grid-rows-subgrid not-first:mt-6 @6xl:not-first:mt-0">
      <h2 className="font-semibold">{question}</h2>
      {/* A screen reader hears that it runs, and then the answer, not every step. */}
      <p role="status" className="min-h-[2lh]">
        {answer ?? (
          <>
            <span aria-hidden className="text-muted">
              {count}
            </span>
            <span className="sr-only">Running {formatInteger(RUNS)} times</span>
          </>
        )}
      </p>
      <div className="relative min-h-52">{chart}</div>
      <p className="max-w-[80ch] text-xs text-pretty text-muted">{children}</p>
    </section>
  );
}
