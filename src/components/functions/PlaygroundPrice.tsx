"use client";

import {
  createChart,
  createSeriesMarkers,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { minBarSpacing } from "@/lib/chartData";
import { formatDay, formatPrice, priceDecimals } from "@/lib/format";
import type { Trial } from "@/lib/playground";
import { chartLook, cssColor } from "./chartLook";
import { OwnedBands } from "./ownedBands";
import { Redrawn } from "./Redrawn";

/** Two years of trading days at first: the rest is a drag away. */
const FIRST_VIEW = 504;

const at = (date: string) => (Date.parse(date) / 1000) as UTCTimestamp;

/** The stock's price, with where the algorithm bought and sold it, and shaded while it owned it. */
export function PlaygroundPrice({ trial }: { trial: Trial }) {
  const { symbol, currency, days, trades, outcome } = trial;
  const [hovered, setHovered] = useState<number>();
  const pointed = hovered === undefined ? undefined : days[hovered];
  const sales = trades.filter(({ sold }) => sold !== undefined).length;

  return (
    <section aria-label="When it bought and sold" className="flex min-w-0 flex-col gap-1">
      <h2 className="font-semibold">When it bought and sold</h2>
      <p className="text-xs text-muted">▲ bought, ▽ sold, shaded while it owned it. Drag for earlier years.</p>
      <div className="relative min-h-64 flex-1">
        <Redrawn>
          <TradesChart
            key={symbol}
            days={days}
            trades={trades}
            label={`${symbol}'s daily close, with ${trades.length} buys and ${sales} sales marked. It owned it on ${Math.round(100 * outcome.invested)}% of the days.`}
            onHover={setHovered}
          />
        </Redrawn>
        {pointed && (
          <p className="pointer-events-none absolute top-1 left-1 z-10 rounded-sm bg-panel/90 px-1.5 py-0.5 text-xs">
            {formatDay(pointed.date)}: {formatPrice(pointed.close)} {currency}
          </p>
        )}
      </div>
    </section>
  );
}

interface Handles {
  chart: IChartApi;
  price: ISeriesApi<"Line">;
  owned: OwnedBands;
  marks: ISeriesMarkersPluginApi<Time>;
  color: string;
}

interface TradesChartProps extends Pick<Trial, "days" | "trades"> {
  label: string;
  /** Called with the place in `days` under the pointer, or undefined when it leaves. */
  onHover: (day: number | undefined) => void;
}

/** Every daily close, starting on the last two years. Fills its parent. */
function TradesChart({ days, trades, label, onHover }: TradesChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);
  // Set the first view once, then let other settings keep the years you've dragged to.
  const viewed = useRef(false);

  useEffect(() => {
    const color = cssColor("--foreground");
    const look = chartLook();
    // The marks take their own room, past this.
    const chart = createChart(container.current!, { ...look, autoSize: true, rightPriceScale: { ...look.rightPriceScale, scaleMargins: { top: 0.06, bottom: 0.06 } } });
    const price = chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    const owned = new OwnedBands();
    price.attachPrimitive(owned);
    handles.current = { chart, price, owned, marks: createSeriesMarkers(price, []), color };
    chart.subscribeCrosshairMove(({ time, logical }) => onHover(time === undefined ? undefined : logical));
    return () => {
      chart.remove();
      handles.current = null;
      viewed.current = false;
    };
  }, [onHover]);

  useEffect(() => {
    const h = handles.current;
    if (!h) return;
    const decimals = priceDecimals(days[days.length - 1].close);
    // The marks' room below decades of prices can reach under zero, where the axis has nothing to say.
    const formatter = (price: number) => (price < 0 ? "" : formatPrice(price, decimals));
    h.price.applyOptions({ priceFormat: { type: "custom", minMove: 10 ** -decimals, formatter } });
    h.price.setData(days.map(({ date, close }) => ({ time: at(date), value: close })));
    h.chart.applyOptions({ timeScale: { minBarSpacing: minBarSpacing(days.length) } });
    if (!viewed.current) {
      h.chart.timeScale().setVisibleLogicalRange({ from: days.length - FIRST_VIEW, to: days.length + 3 });
      viewed.current = true;
    }
  }, [days]);

  useEffect(() => {
    const h = handles.current;
    if (!h) return;
    h.owned.set(trades, days.length - 1);
    // The library's arrows have a stem and can't be hollow, so the marks are text on a shape of no size.
    const mark = (day: number, text: string, position: "belowBar" | "aboveBar"): SeriesMarker<Time> => ({ time: at(days[day].date), position, shape: "circle", size: 0, text, color: h.color });
    h.marks.setMarkers(trades.flatMap(({ bought, sold }) => [mark(bought, "▲", "belowBar"), ...(sold === undefined ? [] : [mark(sold, "▽", "aboveBar")])]));
  }, [days, trades]);

  return <div ref={container} role="figure" aria-label={label} className="absolute inset-0" />;
}
