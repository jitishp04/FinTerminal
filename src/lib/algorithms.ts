import type { Algorithm, Settings } from "./playground";

const inDays = (value: number) => `${value} days`;

/** Closer than this to an average is on it: a sum of thousands of closes is off by a hair. */
const HAIR = 1e-9;

/** Below its average by some of its usual swings (standard deviations of the same closes), until it's back at the average. */
function meanReversion(closes: Float64Array, { days, swings }: Settings): Uint8Array {
  const wants = new Uint8Array(closes.length);
  let sum = 0;
  let squares = 0;
  let owns = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    squares += closes[i] ** 2;
    if (i >= days) {
      sum -= closes[i - days];
      squares -= closes[i - days] ** 2;
    }
    if (i < days - 1) continue;
    const average = sum / days;
    // Rounding can take it under 0 when the closes are all the same.
    const swing = Math.sqrt(Math.max(squares / days - average ** 2, 0));
    const below = average - closes[i];
    owns = below > (owns ? 0 : swings * swing) + HAIR * average ? 1 : 0;
    wants[i] = owns;
  }
  return wants;
}

/** The algorithms you can try, in the page's order. */
export const ALGORITHMS: Algorithm[] = [
  {
    id: "reversion",
    name: "Mean reversion",
    line: "Buys a sharp fall, sells the recovery",
    idea: "A price that falls far below its recent average has often been pushed too far, and comes back.",
    settings: [
      { id: "days", label: "Average of the last", min: 5, max: 100, step: 5, start: 20, tries: [10, 15, 20, 30, 50, 100], show: inDays },
      {
        id: "swings",
        label: "Buys below it by",
        min: 0.5,
        max: 3,
        step: 0.1,
        start: 2,
        tries: [1, 1.5, 2, 2.5, 3],
        show: (value) => `${value.toFixed(1)} × usual swing`,
        brief: (value) => `${value.toFixed(1)} ×`,
      },
    ],
    wants: meanReversion,
  },
];
