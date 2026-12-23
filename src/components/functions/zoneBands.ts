import type { AutoscaleInfo, IPrimitivePaneRenderer, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time } from "lightweight-charts";
import type { BuyLevel } from "@/lib/dca";
import { formatPrice } from "@/lib/format";
import { cssColor } from "./chartLook";

type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];

/** How much each band stands out, from 2X to 4X. */
const SHADES = [0.04, 0.085, 0.13];
const FONT = 12;
const LINE = FONT + 4;

/** Shades a price chart where this month would be 2X, 3X and 4X, behind the price, with each one's price on the right. */
export class ZoneBands implements ISeriesPrimitive<Time> {
  private levels: BuyLevel[] = [];
  private on?: SeriesAttachedParameter<Time, SeriesType>;
  private readonly ink = cssColor("--foreground");
  private readonly quiet = cssColor("--muted");
  private readonly font = `${FONT}px ${getComputedStyle(document.body).fontFamily}`;

  attached(on: SeriesAttachedParameter<Time, SeriesType>) {
    this.on = on;
  }

  detached() {
    this.on = undefined;
  }

  /** The highest first. None takes the bands away. */
  set(levels: BuyLevel[]) {
    this.levels = levels;
    this.on?.requestUpdate();
  }

  /** Down to the next band under the prices on screen, unless that would squeeze them into the top. */
  autoscaleInfo(): AutoscaleInfo | null {
    const range = this.on?.chart.timeScale().getVisibleLogicalRange();
    if (!range || this.levels.length === 0) return null;
    const seen = this.on!.series.data().slice(Math.max(0, Math.floor(range.from)), Math.ceil(range.to) + 1);
    const prices = seen.flatMap((bar) => ("value" in bar ? [bar.value] : "low" in bar ? [bar.low, bar.high] : []));
    const [low, high] = [Math.min(...prices), Math.max(...prices)];
    const next = this.levels.find(({ under }) => under < low);
    if (!next || low - next.under > (high - low) / 2) return null;
    return { priceRange: { minValue: next.under, maxValue: high } };
  }

  paneViews = () => this.views;

  private readonly views = [
    {
      zOrder: () => "bottom" as const,
      renderer: () => ({
        draw: (target: Target) =>
          target.useMediaCoordinateSpace(({ context, mediaSize: { width, height } }) => {
            const tops = this.levels.map(({ under }) => this.on?.series.priceToCoordinate(under) ?? height);
            context.font = this.font;
            context.textAlign = "right";
            context.textBaseline = "middle";
            let free = 0;
            this.levels.forEach(({ zone, under }, i) => {
              const top = Math.max(0, tops[i]);
              const bottom = Math.min(height, tops[i + 1] ?? height);
              if (bottom <= top) return;
              context.globalAlpha = SHADES[i];
              context.fillStyle = this.ink;
              context.fillRect(0, top, width, bottom - top);
              const y = Math.max(top + LINE / 2 + 2, free);
              if (y + LINE / 2 > height) return;
              context.globalAlpha = 1;
              context.fillStyle = this.quiet;
              context.fillText(`${zone}  ${formatPrice(under)}`, width - 8, y);
              free = y + LINE;
            });
          }),
      }),
    },
  ];
}
