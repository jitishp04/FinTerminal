import { afterEach, describe, expect, it, vi } from "vitest";
import { LAYOUT_SCRIPT, pickLayout } from "./layouts";

describe("which layout shows", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["desk", true, "desk"],
    ["list", true, "list"],
    ["pages", true, "pages"],
    [null, true, "pages"],
    ["", true, "pages"],
    // A saved one that no longer exists.
    ["cockpit", true, "pages"],
    // A phone has no room for four panels.
    ["desk", false, "pages"],
    ["list", false, "pages"],
  ])("with %j saved and a wide window: %j, it's %s, before React starts and after", (saved, wide, layout) => {
    const documentElement = { dataset: {} as { layout?: string } };
    vi.stubGlobal("document", { documentElement });
    vi.stubGlobal("matchMedia", () => ({ matches: wide }));
    vi.stubGlobal("localStorage", { getItem: () => saved });
    new Function(LAYOUT_SCRIPT)();
    expect(documentElement.dataset.layout).toBe(layout);
    expect(pickLayout(saved, wide)).toBe(layout);
  });
});
