"use client";

import { createChart, HistogramSeries, LineSeries, PriceScaleMode, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { type MonthVerdict, ZONES, type ZoneId } from "@/lib/dca";
import { minBarSpacing } from "@/lib/chartData";
import { chartLook, cssColor as color } from "./chartLook";

const ZONE_PANE = 1;
// The price pane's height, against 1 for the zone strip.
const PRICE_SHARE = 3;

/** Each zone's bar in the strip: buy zones up by their multiple, trims down. */
const BAR: Record<ZoneId, number> = { "4X": 4, "3X": 3, "2X": 2, "1X": 1, LIGHT_TRIM: -1, STRONG_TRIM: -2 };

/** A zone's colour, as a CSS variable and an alpha in hex: deeper buy zones are brighter. */
export const ZONE_COLORS: Record<ZoneId, [string, string]> = {
  "4X": ["--up", "ff"],
  "3X": ["--up", "bb"],
  "2X": ["--up", "77"],
  "1X": ["--muted", "66"],
  LIGHT_TRIM: ["--amber", "cc"],
  STRONG_TRIM: ["--down", "ff"],
};

interface Handles {
  chart: IChartApi;
  price: ISeriesApi<"Line">;
  zones: ISeriesApi<"Histogram">;
  colors: Record<ZoneId, string>;
  ungraded: string;
}

const at = (date: string) => (Date.parse(date) / 1000) as UTCTimestamp;

/** Month-end closes on a log scale, with each month's zone in a strip below. Fills its parent. */
export function DcaChart({
  verdicts,
  label,
  onHover,
}: {
  verdicts: MonthVerdict[];
  label: string;
  /** Called with the month under the pointer, as "2026-11", or undefined when it leaves. */
  onHover: (month: string | undefined) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    const border = color("--border");
    const look = chartLook();
    const chart = createChart(container.current!, {
      ...look,
      layout: { ...look.layout, panes: { separatorColor: border } },
      autoSize: true,
      // Decades of growth read as a line on a log scale, not a hockey stick.
      rightPriceScale: { borderColor: border, mode: PriceScaleMode.Logarithmic },
      timeScale: { borderColor: border, lockVisibleTimeRangeOnResize: true },
    });
    const price = chart.addSeries(LineSeries, { color: color("--foreground"), lineWidth: 2, priceLineVisible: false });
    const zones = chart.addSeries(
      HistogramSeries,
      {
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: "custom", minMove: 1, formatter: (value: number) => (value > 0 ? `${value}X` : value < 0 ? "Trim" : "") },
      },
      ZONE_PANE,
    );
    chart.panes()[0].setStretchFactor(PRICE_SHARE);
    handles.current = {
      chart,
      price,
      zones,
      colors: Object.fromEntries(Object.entries(ZONE_COLORS).map(([zone, [name, alpha]]) => [zone, `${color(name)}${alpha}`])) as Record<ZoneId, string>,
      ungraded: `${color("--border")}`,
    };
    chart.subscribeCrosshairMove(({ time }) => onHover(typeof time === "number" ? new Date(time * 1000).toISOString().slice(0, 7) : undefined));
    return () => {
      chart.remove();
      handles.current = null;
      fitted.current = false;
    };
  }, [onHover]);

  useEffect(() => {
    const h = handles.current;
    if (!h) return;
    h.price.setData(verdicts.map(({ date, close }) => ({ time: at(date), value: close })));
    h.zones.setData(
      verdicts.map(({ date, zone, graded }) => ({ time: at(date), value: graded ? BAR[zone] : 1, color: graded ? h.colors[zone] : h.ungraded })),
    );
    h.chart.applyOptions({ timeScale: { minBarSpacing: minBarSpacing(verdicts.length) } });
    if (!fitted.current) {
      h.chart.timeScale().fitContent();
      fitted.current = true;
    }
  }, [verdicts]);

  return <div ref={container} role="figure" aria-label={label} className="absolute inset-0" />;
}

/** A zone's name with its colour, for tables and the verdict. */
export function ZoneName({ zone, className = "" }: { zone: ZoneId; className?: string }) {
  const [name, alpha] = ZONE_COLORS[zone];
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: `color-mix(in srgb, var(${name}) ${Math.round((parseInt(alpha, 16) / 255) * 100)}%, transparent)` }} />
      {ZONES[zone].label}
    </span>
  );
}
