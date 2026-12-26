import { describe, expect, it } from "vitest";
import type { Trade } from "./playground";
import { tradesInWords } from "./playgroundTrades";

/** 1 January 2020 is day 0, and each day after it is the next. */
const days = Array.from({ length: 40 }, (_, i) => ({ date: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), close: 10, adjClose: 10 }));
const words = (...trades: Trade[]) => tradesInWords(trades, days);

describe("tradesInWords", () => {
  it("counts the won and the lost, with what each made on average, and names the best and the worst", () => {
    expect(words({ bought: 1, sold: 2, gain: 0.02 }, { bought: 3, sold: 9, gain: -0.1 }, { bought: 11, sold: 14, gain: 0.04 }, { bought: 15, sold: 19, gain: -0.05 })).toBe(
      "It won 2 of 4 trades, making 3.00% on average, and lost 7.50% on average on the other 2. The best made 4.00%, sold on 15 Jan 2020, and the worst lost 10.00%, sold on 10 Jan 2020.",
    );
  });

  it("leaves out the one it still owns, however much that's up", () => {
    expect(words({ bought: 1, sold: 2, gain: 0.02 }, { bought: 3, sold: 9, gain: -0.1 }, { bought: 11, gain: 0.5 })).toBe(
      "It won 1 of 2 finished trades, making 2.00%, and lost 10.00% on the other one. The best made 2.00%, sold on 3 Jan 2020, and the worst lost 10.00%, sold on 10 Jan 2020. It still owns the last one, which isn't counted.",
    );
  });

  it("says when all were won or lost, where the worst is a gain and the best a loss", () => {
    expect(words({ bought: 1, sold: 2, gain: 0.02 }, { bought: 3, sold: 9, gain: 0.04 })).toBe(
      "It won all 2 trades, making 3.00% on average. The best made 4.00%, sold on 10 Jan 2020, and the worst made 2.00%, sold on 3 Jan 2020.",
    );
    expect(words({ bought: 1, sold: 2, gain: -0.02 }, { bought: 3, sold: 9, gain: -0.04 })).toBe(
      "It lost 3.00% on average on all 2 trades. The best lost 2.00%, sold on 3 Jan 2020, and the worst lost 4.00%, sold on 10 Jan 2020.",
    );
  });

  it("has no best or worst of one, and nothing won or lost before the first sale", () => {
    expect(words({ bought: 1, sold: 2, gain: 0.02 })).toBe("It won its only trade, making 2.00%.");
    expect(words({ bought: 1, sold: 2, gain: -0.02 }, { bought: 3, gain: 0 })).toBe("It lost 2.00% on its only finished trade. It still owns the last one, which isn't counted.");
    expect(words({ bought: 1, gain: 0.3 })).toBe("It bought once, on 2 Jan 2020, and still owns it, so nothing is won or lost yet.");
  });

  it("says when there are none", () => {
    expect(words()).toBe("With these settings it never bought, so there are no trades.");
  });
});
