import type { IPrimitivePaneRenderer, ISeriesPrimitive, Logical, SeriesAttachedParameter, SeriesType, Time } from "lightweight-charts";
import type { Trade } from "@/lib/playground";
import { cssColor } from "./chartLook";

type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];

const SHADE = 0.11;

/** Shades a price chart, behind the price, on the days the stock was owned. */
export class OwnedBands implements ISeriesPrimitive<Time> {
  private trades: Trade[] = [];
  private last = 0;
  private on?: SeriesAttachedParameter<Time, SeriesType>;
  private readonly ink = cssColor("--foreground");

  attached(on: SeriesAttachedParameter<Time, SeriesType>) {
    this.on = on;
  }

  detached() {
    this.on = undefined;
  }

  /** One that isn't sold goes on to the day `last`. */
  set(trades: Trade[], last: number) {
    this.trades = trades;
    this.last = last;
    this.on?.requestUpdate();
  }

  paneViews = () => this.views;

  private readonly views = [
    {
      zOrder: () => "bottom" as const,
      renderer: () => ({
        draw: (target: Target) =>
          target.useMediaCoordinateSpace(({ context, mediaSize: { height } }) => {
            const time = this.on?.chart.timeScale();
            const seen = time?.getVisibleLogicalRange();
            if (!time || !seen) return;
            context.globalAlpha = SHADE;
            context.fillStyle = this.ink;
            for (const { bought, sold = this.last } of this.trades) {
              if (sold < seen.from || bought > seen.to) continue;
              const from = time.logicalToCoordinate(bought as Logical) ?? 0;
              const to = time.logicalToCoordinate(sold as Logical) ?? 0;
              // Not widened to a whole pixel: over decades, the shade is then as strong as the share of days owned.
              context.fillRect(from, 0, to - from, height);
            }
          }),
      }),
    },
  ];
}
