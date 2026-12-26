"use client";

import { createChart, LineSeries, PriceScaleMode, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { minBarSpacing } from "@/lib/chartData";
import { formatDay, formatInteger } from "@/lib/format";
import { endOf, START_MONEY, type Trial, WARM_UP } from "@/lib/playground";
import { chartLook, cssColor } from "./chartLook";
import { Redrawn } from "./Redrawn";

/** The same money by the algorithm and by just holding, day by day. */
export function PlaygroundMoney({ trial }: { trial: Trial }) {
  const [hovered, setHovered] = useState<number>();
  const { days, outcome, holding, algorithm } = trial;
  const at = hovered !== undefined && hovered < outcome.money.length ? hovered : undefined;
  const sum = (money: number) => formatInteger(START_MONEY * money);
  return (
    <section aria-label="Over time" className="flex min-w-0 flex-col gap-1">
      <h2 className="font-semibold">{formatInteger(START_MONEY)} over time</h2>
      <p className="text-xs text-muted">
        {at === undefined
          ? "Equal steps up the side are equal gains in percent."
          : `${formatDay(days[WARM_UP + at].date)}: ${sum(outcome.money[at])}, and ${sum(holding.money[at])} by holding.`}
      </p>
      <div className="relative min-h-64 flex-1">
        <Redrawn>
          <MoneyChart
            trial={trial}
            label={`What ${formatInteger(START_MONEY)} became by ${formatDay(days[days.length - 1].date)}: ${sum(endOf(outcome))} with ${algorithm.name.toLowerCase()}, ${sum(endOf(holding))} by just holding`}
            onHover={setHovered}
          />
        </Redrawn>
      </div>
    </section>
  );
}

interface Handles {
  chart: IChartApi;
  algorithm: ISeriesApi<"Line">;
  holding: ISeriesApi<"Line">;
}

/** Fills its parent. */
function MoneyChart({ trial: { days, outcome, holding }, label, onHover }: { trial: Trial; label: string; onHover: (day: number | undefined) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);

  useEffect(() => {
    const look = chartLook();
    const chart = createChart(container.current!, {
      ...look,
      autoSize: true,
      localization: { priceFormatter: (value: number) => formatInteger(value) },
      rightPriceScale: { ...look.rightPriceScale, mode: PriceScaleMode.Logarithmic },
    });
    handles.current = {
      chart,
      holding: chart.addSeries(LineSeries, { color: cssColor("--muted"), lineWidth: 1, priceLineVisible: false }),
      // Drawn last, on top.
      algorithm: chart.addSeries(LineSeries, { color: cssColor("--foreground"), lineWidth: 2, priceLineVisible: false }),
    };
    chart.subscribeCrosshairMove(({ logical }) => onHover(logical === undefined || logical < 0 ? undefined : Math.round(logical)));
    return () => {
      chart.remove();
      handles.current = null;
    };
  }, [onHover]);

  useEffect(() => {
    const { chart, holding: line } = handles.current!;
    line.setData(points(days, holding.money));
    chart.applyOptions({ timeScale: { minBarSpacing: minBarSpacing(holding.money.length) } });
    chart.timeScale().fitContent();
  }, [days, holding]);

  useEffect(() => handles.current!.algorithm.setData(points(days, outcome.money)), [days, outcome]);

  return <div ref={container} role="figure" aria-label={label} className="absolute inset-0" />;
}

const points = (days: Trial["days"], money: Float64Array) =>
  Array.from(money, (value, i) => ({ time: (Date.parse(days[WARM_UP + i].date) / 1000) as UTCTimestamp, value: START_MONEY * value }));
