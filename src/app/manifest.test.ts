import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import manifest from "./manifest";

it("lists pictures that exist, at the sizes it says", () => {
  const { icons = [] } = manifest();
  // Chrome installs an app only with both of these.
  expect(icons.map((icon) => icon.sizes)).toEqual(["192x192", "512x512"]);
  for (const { src, sizes } of icons) {
    const png = readFileSync(`public${src}`);
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
});

it("opens in the dark look's background", () => {
  const dark = readFileSync("src/app/globals.css", "utf8").split('[data-look="dark"] {')[1].match(/--background: ([^;]+);/)?.[1];
  const { background_color, theme_color } = manifest();
  expect([background_color, theme_color]).toEqual([dark, dark]);
});
