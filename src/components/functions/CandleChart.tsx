"use client";

import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import { minBarSpacing, OVERLAYS, toSeries, type Overlay } from "@/lib/chartData";
import { priceDecimals } from "@/lib/format";
import type { BuyLevel } from "@/lib/dca";
import type { Chart } from "@/lib/types";
import { chartLook, cssColor as color } from "./chartLook";
import { ZoneBands } from "./zoneBands";

export type ChartStyle = "Candles" | "Line";

/** Each overlay's line color: a CSS variable from globals.css. */
export const OVERLAY_COLORS: Record<Overlay, string> = { "EMA 20": "--violet", "SMA 50": "--orange", "SMA 200": "--blue" };

const OVERLAY_NAMES = Object.keys(OVERLAYS) as Overlay[];

/** One list, as another would have the chart drawn again. */
const NO_LEVELS: BuyLevel[] = [];

interface Handles {
  chart: IChartApi;
  candles: ISeriesApi<"Candlestick">;
  line: ISeriesApi<"Line">;
  volume: ISeriesApi<"Histogram">;
  overlays: Record<Overlay, ISeriesApi<"Line">>;
  /** Behind the candles and behind the line: only the one on screen is drawn. */
  bands: ZoneBands[];
  volumeUp: string;
  volumeDown: string;
}

const at = (time: number) => time as UTCTimestamp;

interface CandleChartProps {
  data: Chart;
  style: ChartStyle;
  overlays: Overlay[];
  /** The prices to shade the buy zones from, if any. */
  levels?: BuyLevel[];
}

/** TradingView Lightweight Charts with moving averages, the buy zones, and volume under candles. Fills its parent. */
export function CandleChart({ data, style, overlays, levels = NO_LEVELS }: CandleChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);
  // The symbol and range on screen: fit them once, then let refreshes keep the user's zoom.
  const fitted = useRef("");

  useEffect(() => {
    const [up, down] = [color("--up"), color("--down")];

    const chart = createChart(container.current!, {
      ...chartLook(),
      autoSize: true,
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, lockVisibleTimeRangeOnResize: true },
    });
    const thin = { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
    const candles = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
    const line = chart.addSeries(LineSeries, { color: color("--foreground"), lineWidth: 2 });
    const bands = [new ZoneBands(), new ZoneBands()];
    candles.attachPrimitive(bands[0]);
    line.attachPrimitive(bands[1]);
    handles.current = {
      chart,
      candles,
      line,
      bands,
      volume: chart.addSeries(HistogramSeries, {
        priceScaleId: "volume",
        priceFormat: { type: "volume" },
        priceLineVisible: false,
        lastValueVisible: false,
      }),
      overlays: Object.fromEntries(
        OVERLAY_NAMES.map((name) => [
          name,
          chart.addSeries(LineSeries, { ...thin, color: color(OVERLAY_COLORS[name]), visible: false }),
        ]),
      ) as Record<Overlay, ISeriesApi<"Line">>,
      volumeUp: `${up}55`,
      volumeDown: `${down}55`,
    };
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

    return () => {
      chart.remove();
      handles.current = null;
      fitted.current = "";
    };
  }, []);

  useEffect(() => {
    const h = handles.current;
    if (!h) return;
    const { bars, overlays: lines } = toSeries(data);
    const decimals = data.decimals ?? priceDecimals(bars.at(-1)?.close ?? 100);
    const priceFormat = { type: "price", precision: decimals, minMove: 10 ** -decimals } as const;

    h.candles.applyOptions({ priceFormat });
    h.candles.setData(bars.map(({ time, open, high, low, close }) => ({ time: at(time), open, high, low, close })));
    h.line.applyOptions({ priceFormat });
    h.line.setData(bars.map((b) => ({ time: at(b.time), value: b.close })));
    // A bar with no volume would still draw a line along the bottom.
    const traded = bars.filter((b) => b.volume > 0);
    h.volume.setData(
      traded.map((b) => ({ time: at(b.time), value: b.volume, color: b.close >= b.open ? h.volumeUp : h.volumeDown })),
    );
    for (const name of OVERLAY_NAMES) {
      h.overlays[name].applyOptions({ priceFormat });
      h.overlays[name].setData(lines[name].map((p) => ({ time: at(p.time), value: p.value })));
    }
    h.chart.applyOptions({
      timeScale: { timeVisible: data.interval.endsWith("m"), minBarSpacing: minBarSpacing(bars.length) },
    });

    const key = `${data.symbol} ${data.range}`;
    if (fitted.current !== key) {
      h.chart.timeScale().fitContent();
      fitted.current = key;
    }
  }, [data]);

  useEffect(() => {
    const h = handles.current;
    if (!h) return;
    const candles = style === "Candles";
    h.candles.applyOptions({ visible: candles });
    h.line.applyOptions({ visible: !candles });
    h.volume.applyOptions({ visible: candles });
    // The price has all the height where there's no volume under it.
    h.chart.priceScale("right").applyOptions({ scaleMargins: { top: 0.08, bottom: candles && h.volume.data().length > 0 ? 0.25 : 0.08 } });
    h.bands.forEach((bands, i) => bands.set((i === 0) === candles ? levels : []));
    h.chart.applyOptions({ grid: { horzLines: { visible: levels.length === 0 } } });
    // Room for the zones' prices, clear of the line.
    const room = levels.length === 0 ? 0 : 76;
    if ((h.chart.timeScale().options().rightOffsetPixels ?? 0) !== room) {
      h.chart.applyOptions({ timeScale: { rightOffsetPixels: room } });
      h.chart.timeScale().fitContent();
    }
    for (const name of OVERLAY_NAMES) h.overlays[name].applyOptions({ visible: overlays.includes(name) });
  }, [data, style, overlays, levels]);

  return <div ref={container} role="figure" aria-label={`${data.symbol} chart, ${data.range}`} className="absolute inset-0" />;
}
