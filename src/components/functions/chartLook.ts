import { ColorType, createTextWatermark, CrosshairMode, type IPaneApi, type Time } from "lightweight-charts";

/** A color from globals.css, by its variable's name. */
export const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** What every chart shares, in the app's colors: level lines to read a value by, and no others. */
export function chartLook() {
  return {
    // attributionLogo stays on (the default): the license asks for a link to TradingView.
    layout: {
      background: { type: ColorType.Solid as const, color: cssColor("--background") },
      textColor: cssColor("--muted"),
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: 12,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: cssColor("--line") } },
    crosshair: { mode: CrosshairMode.Normal },
    // A label the edge would cut in half is left out.
    rightPriceScale: { borderVisible: false, entireTextOnly: true },
    timeScale: { borderVisible: false, lockVisibleTimeRangeOnResize: true },
  };
}

/** Says in a pane's corner what it shows. */
export function captionPane(pane: IPaneApi<Time>, text: string) {
  createTextWatermark(pane, {
    horzAlign: "left",
    vertAlign: "top",
    lines: [
      // The library has no margins, but an empty line has its height, and it indents a line by half of its height.
      { text: "", lineHeight: 5 },
      { text, color: cssColor("--muted"), fontSize: 12, lineHeight: 1, fontFamily: getComputedStyle(document.body).fontFamily },
    ],
  });
}
