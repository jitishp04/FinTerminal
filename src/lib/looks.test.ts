import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEAT_CAP, heatColor } from "./heatmap";
import { LOOK_SCRIPT, LOOKS, pickLook } from "./looks";

const css = readFileSync("src/app/globals.css", "utf8");

/** A look's values, by name: { "--panel": "#171b20", … }. */
function valuesOf(id: string): Record<string, string> {
  const block = css.split(`[data-look="${id}"] {`)[1].split("}")[0];
  return Object.fromEntries([...block.matchAll(/(--[\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));
}

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG's contrast between two colours, from 1 to 21. */
function contrast(a: number[], b: number[]) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** `percent` of a colour laid over another. */
const mix = (over: number[], under: number[], percent: number) => over.map((channel, i) => (channel * percent + under[i] * (100 - percent)) / 100);

const TEXT = ["--foreground", "--muted", "--accent", "--warn", "--up", "--down", "--link"];
const SURFACES = ["--background", "--panel", "--hover", "--selected"];

describe.each(LOOKS)("$title", ({ id }) => {
  const values = valuesOf(id);
  const color = (name: string) => channels(values[name]);

  it("has every value the others have", () => {
    expect(Object.keys(values).sort()).toEqual(Object.keys(valuesOf("dark")).sort());
  });

  it.each(SURFACES)("has text you can read on %s", (surface) => {
    const low = TEXT.map((text) => ({ text, contrast: contrast(color(text), color(surface)) })).filter((each) => each.contrast < 4.5);
    expect(low).toEqual([]);
  });

  it("has text you can read on what's selected, tinted or filled", () => {
    expect(contrast(color("--on-selected"), color("--selected"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color("--background"), color("--accent"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color("--down"), mix(color("--down"), color("--background"), 10))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color("--foreground"), mix(color("--link"), color("--background"), 10))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([1, -1])("has text you can read on the strongest heatmap tile (%d)", (direction) => {
    const [, name, percent] = heatColor(direction * HEAT_CAP).match(/var\((--\w+)\) (\d+)%/)!;
    expect(contrast(color("--foreground"), mix(color(name), color("--panel"), Number(percent)))).toBeGreaterThanOrEqual(4.5);
  });

  it("has chart lines that stand out from what's behind them", () => {
    for (const line of ["--violet", "--orange", "--yellow", "--link", "--up", "--down"]) {
      expect(contrast(color(line), color("--background")), line).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("which look shows", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** What the script in the page's head puts on the page. */
  function runScript(saved: string | null, light: boolean) {
    const documentElement = { dataset: {} as { look?: string } };
    vi.stubGlobal("document", { documentElement });
    vi.stubGlobal("matchMedia", () => ({ matches: light }));
    vi.stubGlobal("localStorage", { getItem: () => saved });
    new Function(LOOK_SCRIPT)();
    return documentElement.dataset.look;
  }

  it.each([
    ["orange", true, "orange"],
    ["dark", true, "dark"],
    [null, true, "light"],
    [null, false, "dark"],
    ["", true, "light"],
    ["sepia", false, "dark"],
  ])("with %j saved and Windows light: %j, it's %s, before the first paint and after", (saved, light, look) => {
    expect(pickLook(saved, light)).toBe(look);
    expect(runScript(saved, light)).toBe(look);
  });

  it("follows Windows where the browser keeps nothing", () => {
    vi.stubGlobal("document", { documentElement: { dataset: {} } });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("blocked");
      },
    });
    new Function(LOOK_SCRIPT)();
    expect(document.documentElement.dataset.look).toBe("light");
  });
});
