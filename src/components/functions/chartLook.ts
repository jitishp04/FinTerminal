import { ColorType, CrosshairMode } from "lightweight-charts";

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
  };
}
