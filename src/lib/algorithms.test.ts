import { describe, expect, it } from "vitest";
import { ALGORITHMS } from "./algorithms";

/** What an algorithm wants after each of these closes. */
const wants = (id: string, closes: number[], settings: Record<string, number>) => [...ALGORITHMS.find((each) => each.id === id)!.wants(Float64Array.from(closes), settings)];

describe("mean reversion", () => {
  it("wants the stock from a fall far below its average until it's back there", () => {
    // Over four closes: at 80 the average is 95 and the swing 8.7, so 1.5 swings below is 82. At 90 the average is 90.
    expect(wants("reversion", [100, 100, 100, 100, 80, 85, 90, 100, 100], { days: 4, swings: 1.5 })).toEqual([0, 0, 0, 0, 1, 1, 0, 0, 0]);
  });

  it("leaves a smaller fall alone", () => {
    expect(wants("reversion", [100, 104, 96, 100, 94, 100], { days: 4, swings: 2 })).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("does nothing before it has an average, or when the price stands still", () => {
    expect(wants("reversion", [100, 50, 20], { days: 4, swings: 1 })).toEqual([0, 0, 0]);
    expect(wants("reversion", [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], { days: 3, swings: 1 })).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
