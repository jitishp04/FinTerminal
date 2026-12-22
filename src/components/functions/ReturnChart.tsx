"use client";

import { createChart, LineSeries, LineStyle, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { minBarSpacing } from "@/lib/chartData";
import { chartLook, cssColor } from "./chartLook";

export interface ReturnLine {
  name: string;
  /** At each date, as a fraction. */
  returns: number[];
}

/** The lines' looks, in order: yours, then the markets'. The last is dashed too, so color isn't all that tells them apart. */
export const LINE_LOOKS = [
  { color: "--foreground", dashed: false },
  { color: "--link", dashed: false },
  { color: "--orange", dashed: true },
];

/** Returns over the same dates, in percent. Fills its parent. */
export function ReturnChart({
  dates,
  lines,
  label,
  onHover,
}: {
  dates: string[];
  lines: ReturnLine[];
  label: string;
  /** Called with the place in `dates` under the pointer, or undefined when it leaves. */
  onHover: (index: number | undefined) => void;
}) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const border = cssColor("--border");
    const chart: IChartApi = createChart(container.current!, {
      ...chartLook(),
      autoSize: true,
      localization: { priceFormatter: (value: number) => `${value.toFixed(1)}%` },
      rightPriceScale: { borderColor: border },
      timeScale: { borderColor: border, lockVisibleTimeRangeOnResize: true, minBarSpacing: minBarSpacing(dates.length) },
    });
    // Yours is drawn last, on top.
    for (const [i, { returns }] of [...lines.entries()].reverse()) {
      const { color, dashed } = LINE_LOOKS[i];
      const series = chart.addSeries(LineSeries, { color: cssColor(color), lineWidth: 2, lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false });
      series.setData(returns.map((each, at) => ({ time: (Date.parse(dates[at]) / 1000) as UTCTimestamp, value: 100 * each })));
      if (i === 0) series.createPriceLine({ price: 0, color: cssColor("--muted"), lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
    }
    chart.subscribeCrosshairMove(({ time }) => {
      const index = typeof time === "number" ? dates.indexOf(new Date(time * 1000).toISOString().slice(0, 10)) : -1;
      onHover(index < 0 ? undefined : index);
    });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [dates, lines, onHover]);

  return <div ref={container} role="figure" aria-label={label} className="absolute inset-0" />;
}
