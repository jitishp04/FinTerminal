"use client";

import { createChart, HistogramSeries, LineSeries, PriceScaleMode, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { type MonthVerdict, ZONES, type ZoneId } from "@/lib/dca";
import { minBarSpacing } from "@/lib/chartData";
import { captionPane, chartLook, cssColor as color } from "./chartLook";

const ZONE_PANE = 1;
// The price pane's height, against 1 for the zone strip.
const PRICE_SHARE = 2.5;

/** Each zone's bar in the strip: buy zones up by their multiple, trims down. */
const BAR: Record<ZoneId, number> = { "4X": 4, "3X": 3, "2X": 2, "1X": 1, LIGHT_TRIM: -1, STRONG_TRIM: -2 };

/** A zone's colour in the strip, as a CSS variable and an alpha in hex: deeper buy zones stand out more. */
const ZONE_COLORS: Record<ZoneId, [string, string]> = {
  "4X": ["--foreground", "ff"],
  "3X": ["--foreground", "bb"],
  "2X": ["--foreground", "77"],
  "1X": ["--foreground", "33"],
  LIGHT_TRIM: ["--muted", "88"],
  STRONG_TRIM: ["--muted", "ff"],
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
      rightPriceScale: { ...look.rightPriceScale, mode: PriceScaleMode.Logarithmic, tickMarkDensity: 1.6 },
    });
    const price = chart.addSeries(LineSeries, { color: color("--foreground"), lineWidth: 2, priceLineVisible: false });
    const zones = chart.addSeries(
      HistogramSeries,
      {
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: "custom", minMove: 1, formatter: (value: number) => (value >= 1 ? `${Math.round(value)}X` : value <= -1 ? "Trim" : "") },
      },
      ZONE_PANE,
    );
    chart.panes()[0].setStretchFactor(PRICE_SHARE);
    zones.priceScale().applyOptions({ scaleMargins: { top: 0.28, bottom: 0.02 } });
    captionPane(chart.panes()[ZONE_PANE], "Each month's zone: buys above the line, trims below");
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

/** A zone as four bars, one filled for each time the normal amount. A trim has none. */
export const ZoneBars = ({ zone }: { zone: ZoneId }) => (
  <span aria-hidden className="inline-flex shrink-0 gap-0.75">
    {[1, 2, 3, 4].map((bar) => (
      <span key={bar} className={`h-3.25 w-1.25 rounded-[1px] ${bar <= ZONES[zone].multiple ? "bg-foreground" : "bg-foreground/18"}`} />
    ))}
  </span>
);

/** A zone's bars and its name: "4X Extreme buy", or in a table "4X". */
export function ZoneName({ zone, short = false, className = "" }: { zone: ZoneId; short?: boolean; className?: string }) {
  const { label, multiple } = ZONES[zone];
  return (
    <span title={short ? label : undefined} className={`inline-flex items-baseline gap-2 ${className}`}>
      <ZoneBars zone={zone} />
      {short && multiple > 0 ? zone : label}
    </span>
  );
}
