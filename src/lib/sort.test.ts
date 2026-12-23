import { describe, expect, it } from "vitest";
import { nextSort, sortBy } from "./sort";

describe("nextSort", () => {
  it("sorts numbers biggest first and words A to Z, then turns round on the same column", () => {
    expect(nextSort(undefined, "value", false)).toEqual({ by: "value", descending: true });
    expect(nextSort(undefined, "name", true)).toEqual({ by: "name", descending: false });
    expect(nextSort({ by: "value", descending: true }, "value", false)).toEqual({ by: "value", descending: false });
    expect(nextSort({ by: "name", descending: false }, "name", true)).toEqual({ by: "name", descending: true });
    // Another column starts afresh.
    expect(nextSort({ by: "value", descending: false }, "gain", false)).toEqual({ by: "gain", descending: true });
  });
});

describe("sortBy", () => {
  const rows = [{ id: "B", n: 20 }, { id: "C" }, { id: "A", n: 5 }, { id: "D", n: 20 }, { id: "E" }];
  const ids = (sorted: { id: string }[]) => sorted.map(({ id }) => id).join("");

  it("sorts either way, with rows missing the value last both times, and ties in the order they came", () => {
    expect(ids(sortBy(rows, ({ n }) => n, true))).toBe("BDACE");
    expect(ids(sortBy(rows, ({ n }) => n, false))).toBe("ABDCE");
    // The rows given stay as they were.
    expect(ids(rows)).toBe("BCADE");
  });

  it("sorts words alphabetically, ignoring case", () => {
    const named = [{ id: "X", name: "beta Corp" }, { id: "Y", name: "Alpha Inc." }, { id: "Z", name: "Gamma" }];
    expect(ids(sortBy(named, ({ name }) => name, false))).toBe("YXZ");
  });
});
