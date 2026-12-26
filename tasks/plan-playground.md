# Implementation plan: Playground

A page to try trading algorithms on a stock's past, and to test whether a good result means anything. Tasks are tracked as GitHub issues in milestone **M14 Playground**. Each issue links back here, and this file keeps the design, the order and the risks. Written 26 December 2026.

## Overview
You pick a stock and one of four ready-made algorithms, move its sliders, and see what it would have made against just holding. Then you test it: Monte Carlo runs say whether it beat luck and how differently it could have gone, and a table of other settings says whether yours are special or lucky.

Two phases, each ending in something you use:

1. **Try it.** Four algorithms on one stock: the result, when it bought and sold, and its trades.
2. **Test it.** The two Monte Carlo tests, and other settings on older and newer years.

## The algorithms
| Name | Buys | Sells | Sliders, and where they start |
|---|---|---|---|
| Mean reversion | when the close is far below its average | when it's back at the average | days in the average (20), how far below (2.0 × its usual swing) |
| Trend following | when the close is above its long average | when it's below | days in the average (200) |
| Momentum | when it's up on some months ago, checked once a month | when it's down | days to look back (252) |
| Breakout | on the highest close in some days | on the lowest close in half as many | days (50) |

## Architecture decisions
- **It simulates, and never trades.** No orders, no broker, and no "buy now" signal. It says what happened, as the rest of the app does.
- **The maths is pure functions in `src/lib/playground.ts`,** run in the browser on the daily closes `/api/history` already gives. No new source, route or dependency.
- **No peeking.** An algorithm reads a day's close and trades at the next day's. A test checks that changing later prices never changes an earlier trade.
- **All in or all out.** It owns the stock with all its money or holds cash, which earns nothing. Each buy and each sale costs 0.10%, on a slider. Tax isn't counted.
- **The same days for everyone.** Every algorithm and "just holding" start after the first 252 days, when the slowest has what it needs. Dividends count for both.
- **Bad prices are taken out first,** with `risk.ts`'s `steady`. Mean reversion would read a wrong price as a sharp fall.
- **Monte Carlo reuses the Valuation tab's** seeded random numbers, `percentile` and `histogram` (`dcf.ts`), so the same settings always give the same answer.
- **The 1,000 runs are done a few at a time,** so the page stays responsive, and only while the Luck tab is open.
- **The design is the app's own:** white for the algorithm, grey for holding. Green and red stay for up and down.

### The two Monte Carlo tests
1. **Is it better than luck?** The stock's real days are shuffled into a random order 1,000 times, and the algorithm runs on each. Holding makes the same in every shuffle, and any pattern is gone. A real pattern should beat at least 95% of them.
2. **How else could it have gone?** 1,000 made-up histories, each of stretches of about a year from the real past glued together in a new order. They give a range for the return and the worst fall, and how often it beat holding.

### What I tried first, on 26 December 2026
Prototypes on real prices and on made-up stocks where the answer is known.

**The luck test has to be the shuffle.** The other usual way keeps the algorithm's days in and out and moves them to random dates. It's faster, but it isn't fair to every algorithm. Share of 250 made-up stocks that passed the 95% bar, where 5% is right when there's nothing to find:

| Made-up stock | Algorithm | Random dates | Shuffled days |
|---|---|---|---|
| Nothing to find | Mean reversion | 7.2% | 6.0% |
| Nothing to find | Trend following | 1.6% | 4.8% |
| Nothing to find | Momentum | 0.4% | 6.4% |
| Falls that snap back | Mean reversion | 30.8% | 24.4% |
| Long trends | Trend following | 38.4% | 86.0% |
| Long trends | Momentum | 11.2% | 72.4% |

**On real stocks, little beats luck.** Three algorithms on eight well-known stocks and funds: one of the 24 passed 95% (momentum on the S&P 500 fund, 98.9%). One in 20 would pass by chance.

**Speed:** 1,000 runs over 33 years take 0.5 to 0.7 seconds. Breakout took 5 seconds as first written, as it searched its whole window each day, so it needs a running high and low.

**Length of a stretch:** about a year. With 20 or 60 days, trend following and momentum came out lower than on the real history, as short stretches cut long trends up.

## Tasks

### Phase 1: try it

#### Task 1 (#243): The Playground page, with mean reversion
**Description:** A page in the menu after Find stocks (`LAB`, `/playground`) with the stock, the sliders, the result in a sentence and a small table, and 10,000 over time against just holding. The stock comes from yours or any symbol you type. The browser remembers your choices.

**Acceptance criteria:**
- [ ] SPY at the starting settings gives the prototype's result: 3.2% a year against 10.6%, and 150 trades.
- [ ] Changing any price after a day changes no trade on or before it.
- [ ] The result follows a slider as it moves. A symbol that's unknown, or with under two years of prices, says so.
- [ ] It works in all three layouts, both looks, on a phone and by keyboard.

**Verification:** tests with small worked examples, no network. In the browser.
**Dependencies:** none. **Files:** `playground.ts`, `Playground.tsx`, `functions.ts`, `pages.ts`, `Menu.tsx`, `FunctionView.tsx`, tests, README, CLAUDE.md. **Scope:** M.

#### Task 2 (#244): When it bought and sold
**Description:** The price beside the money chart, with each buy and sale marked and the days it owned the stock shaded, and a Trades tab with every trade: dates, prices, days and result.

**Acceptance criteria:**
- [ ] The marks, the Trades tab and the table's count agree, and the trades multiplied together give the result.
- [ ] A trade still open is shown as open and isn't counted as won or lost.

**Verification:** tests. In the browser, on a stock with decades of trades.
**Dependencies:** Task 1. **Files:** `playground.ts`, a chart component, `Playground.tsx`, tests. **Scope:** M.

#### Task 3 (#245): Trend following, momentum and breakout
**Description:** The other three algorithms, each with its own sliders and a line on the idea behind it.

**Acceptance criteria:**
- [ ] Each does what its row in the table above says, on worked examples.
- [ ] Each passes Task 1's no-peeking test, and keeps its own settings when you switch.

**Verification:** tests. In the browser.
**Dependencies:** Task 1. **Files:** `playground.ts`, `Playground.tsx`, tests. **Scope:** S.

### Checkpoint: Phase 1
- [ ] Two results checked by hand against the prices.
- [ ] Review before Phase 2.

### Phase 2: test it

#### Task 4 (#246): Luck, the two Monte Carlo tests
**Description:** A Luck tab with both tests above, each with its chart, its answer in a sentence and what it means.

**Acceptance criteria:**
- [ ] On made-up stocks with nothing to find, about 5% pass. With long trends planted, trend following passes on most.
- [ ] Holding makes the same in every shuffle.
- [ ] The same settings give the same numbers each time. Moving a slider stops the runs and starts again.
- [ ] The page stays responsive while it runs, on KO's 57 years too.

**Verification:** tests on seeded made-up stocks, kept to a second or two. In the browser, timed.
**Dependencies:** Task 3. **Files:** `playground.ts`, `PlaygroundLuck.tsx`, tests. **Scope:** M.

#### Task 5 (#247): Other settings, on older and newer years
**Description:** Two tables of the return for many settings, one for the older half of the years and one for the newer, with the older half's best marked in both, and where it came in the newer. Clicking one uses it. Algorithms with one slider get one row.

**Acceptance criteria:**
- [ ] Each figure equals what the page gives for that setting over those years.
- [ ] The newer half's result uses no price from after its own days, and starts with the averages already filled.
- [ ] It says that the more settings you try, the easier it is to find a lucky one.

**Verification:** tests. In the browser.
**Dependencies:** Task 3. **Files:** `playground.ts`, `PlaygroundSettings.tsx`, tests. **Scope:** M.

### Checkpoint: done
- [ ] README, CLAUDE.md and `HELP` describe it.
- [ ] All tests, the build and `check:keys` pass.

## Left out, for later if you want it
- **Your own rules** ("buy when RSI is under 30 and it's above its 200-day average"). The four algorithms use the same small interface a rule builder would.
- **One algorithm across all your stocks,** and pairs such as Coca-Cola and Pepsi.
- **Asking Claude about a result** through MCP.
- **Day trading.** Free minute-by-minute history doesn't go back far enough.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| A good past result is read as a promise | High | Holding is always beside it, the Luck tab gives the odds, and the page says it's the past and not a recommendation |
| Trying many settings finds a lucky one, which then passes the luck test | High | Task 5 checks settings on years they weren't chosen on, and says why |
| A mistake lets an algorithm see the future | High | The no-peeking test, on every algorithm |
| Stocks you know today are the ones that survived, so the past looks kind | Medium | Said on the page. Holding has the same advantage |
| Shuffling also removes calm and wild spells, not only patterns | Low | With such spells and nothing to find, 5% to 8% still passed |
| An eighth page is tight in a phone's bottom menu | Low | Checked at 390 pixels in Task 1 |
