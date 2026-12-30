# Implementation plan: Signals

A list of stocks, one mean reversion rule, and which of them met it at their last close. Tasks are tracked as GitHub issues in milestone **M15 Signals**. Each issue links back here, and this file keeps the design, the order and the risks. Written 28 December 2026.

## Overview
You choose the stocks and what counts as a trade: how far below its average a stock must fall, whether it must still be above its 200-day average, and when it's sold. The Signals tab on the Watchlist page then shows, for each stock, what the rule has done and the price where it next acts, beside how its past trades did against just holding. New signals show on Home too.

A signal says that a close met your rule. It's no advice, and nothing here places an order.

## What I tried first, on 27 and 28 December 2026
On 88 well-known US stocks, in Python, with 0.10% for each buy and each sale. "Over holding" is what a trade made beyond the average gain of the same stock over as many days of the same years, with a 95% range that counts trades of the same month as one.

| Rule, since 2001 | Trades | Won | A trade | Over holding |
|---|---|---|---|---|
| 20-day average, 2 swings (the Playground's start) | 9,829 | 66.6% | +0.66% | +0.24 ± 0.45 |
| 50-day average, 2 swings, only above the 200-day average | 1,697 | 76.2% | +1.78% | +0.74 ± 0.63 |

- **The share won says little.** With the stocks' days in a random order, where there's nothing to find, the rule still won about 65% of its trades. It sells small gains soon and keeps what has fallen. So the share won never stands alone here: what holding made is beside it.
- **The second rule is where the tab starts.** Of 144 mixes of settings, it was the best on 2001 to 2012 that held up from 2013. Then it was tried as it stood on 49 stocks that had no part in the choice: +0.61 ± 0.79 (+0.53 to 2012, +0.68 from 2013). It's the most promising, and not proven: the 0.74 above includes the stocks it was chosen on.
- **Before 2001 it looks better** (+0.65 ± 0.44 for the first rule). Prices then moved in sixteenths and trading cost far more, so those years flatter a rule that trades often. The tab counts from 2001.
- **A mistake of mine, put right in Task 3:** the first figures set trades since 2001 against holding over all years, the strong 1980s and 90s included. That was too hard on the rule.
- **Signals are rare:** about 0.8 a year for each stock.

## Which stocks suit it, tried on 28 December 2026
The same rule on 492 of the S&P 500's stocks since 2001, in Python, counting a trade only while the stock was in the index. "Over holding" is as above.

- **How well it did on a stock before says nothing about after.** The fifth of the stocks where it did best before 2013 made +0.91 over holding from then on, and the rest +0.96. So the finder doesn't rank stocks by their past trades.
- **A strong year does.** Any stock: +0.52 ± 0.62. Up 30% or more in a year at the buy: +1.15 ± 1.10 to 2012 and +1.57 ± 0.80 from 2013, with 77% won and +2.8% a trade. Anything from 20% to 40% did about the same, so 30% isn't a lucky number among them.
- **The app's own rule gives the same,** on all 499 with enough prices and without looking at when each joined the index: 3,044 trades, 77% won, +1.37 ± 0.69 (+1.34 to 2012, +1.40 from 2013).
- **What this doesn't show:** companies that left the index aren't in the prices, which flatters every figure here. I tried about ten traits, and one of ten can look good by luck. On average the trades lost money in 2002 and 2008. That a company makes money couldn't be tested, as there are no free earnings from back then: it's common sense, not a finding. Only US stocks were tried.

## The rule as a whole account, tried on 28 December 2026
The figures above are averages of trades, which count one on a quiet day as much as twenty in a crash. So the rule was run as an account too: today's S&P 500 members, each while it was in the index, from 2001, with the money split over 10 equal places and what's idle in cash. Two programs, written apart, agree.

| Cost of each buy and each sale | The rule, a year | From 2013 | Worst fall |
|---|---|---|---|
| 0.10% | 7.3% | 9.2% | -31% |
| 0.25% | 5.9% | 7.5% | -33% |
| 0.50% | 3.8% | 4.9% | -35% |
| The S&P 500 with dividends, held | 8.8% | 14.4% | -55% |

At 0.10%, 77% of its 2,011 trades won, with 2.85% a trade in 37 days, and 43% of the money was in stocks. It fell less than the index and made less, and the cost decides how much less: a broker's fee and a currency exchange both count. The companies that have left the index are missing, which flatters the rule. So the tab shows Buy and Sell, and a log that tells you how your own trades did.

## The rule
| Setting | Starts at | Notes |
|---|---|---|
| Average of the last | 50 days | |
| Buys below it by | 2.0 × its usual swing | |
| Only above its 200-day average | on | Looked at when it buys, not after |
| Only if up in a year by | 30% | Dividends counted, over 252 trading days. Looked at when it buys, not after |
| Sells | back at the average | Or after some days too, if it isn't back by then. It then waits until the price is no longer that far below before it buys again |
| Cost of each trade | 0.10% | |

It's the Playground's mean reversion with three new settings, so one function does both, and the Playground can test any rule used here.

## Architecture decisions
- **The server keeps the list and the rule** (`signals.json` in the data folder), as it does the watchlist, so Home and every browser use the same ones. Never in the repo.
- **The server checks the rule** (`/api/signals/check`) on the daily closes it already has in its cache. Thirty stocks' whole histories are too many to send to the browser. The maths is pure, in `src/lib/ruleSignals.ts`.
- **The price where it next acts is exact.** The next close is itself part of the average and the swing, so the level is worked out with it in. A test puts the next close on each side of it.
- **It follows the closes, as the Playground does:** it reads one day's close and trades at the next day's. A signal is new until the close after it.
- **"Bought" is the rule's own trade, never yours.** The page says so.
- **The sum over all the stocks has its range beside it,** counted by month, as many stocks fall on the same days.

## Tasks

### Task 1 (#253): Mean reversion's two new settings, in the Playground
**Description:** "Only above its 200-day average" as a switch, and "Sells" back at the average or after some days too. The Other settings tab keeps to your choice of these two.

**Acceptance criteria:**
- [ ] With both off, every result is what it was.
- [ ] The rule above gives the prototype's trades, stock by stock.
- [ ] Changing any later price changes no earlier trade, with both on.
- [ ] What the browser saved before still opens.

**Verification:** tests with small worked examples. In the browser.
**Dependencies:** none. **Files:** `algorithms.ts`, `playground.ts`, `playgroundSetup.ts`, `playgroundSettings.ts`, `Playground.tsx`, tests. **Scope:** M.

### Task 2 (#254): The Signals tab
**Description:** A second tab on the Watchlist page (`W SIGNALS`, `/watchlist/signals`): the rule's settings, the list, and a table with each stock's last close, its distance from its average, what the rule has done, and the price where it next acts.

**Acceptance criteria:**
- [ ] You can add a stock by name, all you own or your watchlist, and remove one. The list and the rule are there after a restart, and in another browser.
- [ ] The next close just past the price shown makes the rule act, and just short of it doesn't.
- [ ] A stock with too few prices, one Yahoo doesn't answer for, and one with no recent close each say so.
- [ ] It works in all three layouts, both looks, on a phone and by keyboard.

**Verification:** tests, no network. In the browser.
**Dependencies:** Task 1. **Files:** `ruleSignals.ts`, `signalList.ts`, two routes, `RuleSignals.tsx`, `StockField.tsx`, tests, README, CLAUDE.md. **Scope:** L.

### Task 3 (#255): Past trades against holding
**Description:** For each stock and for all of them together, since 2001: how many trades, how many won, what one made after costs, and what holding made in as many days, with the range that luck leaves.

**Acceptance criteria:**
- [ ] The figures equal the prototype's for the same stocks.
- [ ] With few trades, or a range that includes nothing at all, it says so in words.
- [ ] It says that trying many rules finds a lucky one.

**Verification:** tests, among them made-up stocks with nothing to find, where the range should miss about one time in 20. In the browser.
**Dependencies:** Task 2. **Files:** `ruleSignals.ts`, `RuleSignals.tsx`, tests. **Scope:** M.

### Task 4 (#256): New signals on Home
**Description:** A stock on the list that the rule buys or sells after its last close is a line in "Worth a look", which opens the Signals tab.

**Acceptance criteria:**
- [ ] A new signal shows until the next close, and an old one doesn't.
- [ ] A stock that couldn't be checked is named with the reason.

**Verification:** tests. In the browser.
**Dependencies:** Task 2. **Files:** `worthALook.ts`, `WorthALook.tsx`, tests. **Scope:** S.

### Task 5 (#261): Only if up in a year by
**Description:** A new setting of mean reversion, in the Playground (off at the start) and in the Signals tab (30%).

**Acceptance criteria:**
- [ ] With it off, every result is what it was.
- [ ] The prices where the rule next acts stay exact, with the year's mark in them.
- [ ] A stock that's up too little, or would be after a fall deep enough to buy, says so.

**Verification:** tests, and the figures above. In the browser.
**Dependencies:** Task 1. **Files:** `algorithms.ts`, `ruleSignals.ts`, `RuleSignals.tsx`, tests. **Scope:** S.

### Task 6 (#262): Find stocks in the S&P 500
**Description:** "S&P 500" beside "Your list": the index's stocks that make money and fit the rule, the nearest to a buy first, to add to your list.

**Acceptance criteria:**
- [ ] It shows the same signals and prices as "Your list" does for the same stocks.
- [ ] It asks Yahoo for the prices of the stocks that could fit only, a few at a time, and keeps them for later looks.
- [ ] Stocks Yahoo didn't answer for are counted, and a full list takes no more.
- [ ] It works in all three layouts, both looks, on a phone and by keyboard, and going back from a stock returns to it.

**Verification:** tests, no network. In the browser.
**Dependencies:** Task 5. **Files:** `signalFinder.ts`, `load.ts`, `yahoo.ts`, a route, `SignalFinder.tsx`, tests. **Scope:** L.

### Task 7 (#267): Buy, Sell, Hold and Wait, and a log of your own trades
**Description:** Each stock says what the rule would have you do and when, and "I bought it" and "I sold it" log what you did. Sell and Hold are about your own trade, from the day you bought.

**Acceptance criteria:**
- [ ] A trade logged on the rule's own days holds and sells on the days the rule does.
- [ ] A sell stays until you log the sale. A buy goes once the close it's for has passed, by New York's hours.
- [ ] A stock you own is checked, on the list or not, and on Home.
- [ ] A split since you bought doesn't change your gain.
- [ ] The log is a file of its own in the data folder, for this PC only, and a trade logged by mistake can be taken out.

**Verification:** tests, no network. In the browser.
**Dependencies:** Tasks 2 and 4. **Files:** `signalActs.ts`, `signalTrades.ts`, `signalList.ts`, a route, `RuleSignals.tsx`, `SignalLog.tsx`, tests. **Scope:** L.

### Task 8 (#268): Your trades beside the S&P 500, and how many stocks at once
**Description:** What the trades you finished made after costs, beside the index over the same days, and how many places the money is split over.

**Acceptance criteria:**
- [ ] With few trades, it says they can't tell skill from luck.
- [ ] It says when every place is used.
- [ ] A finished trade can be removed.
- [ ] The cost says what it covers, and can be changed for one trade, as a lowest fee makes a small order cost more.

**Verification:** tests, no network. In the browser.
**Dependencies:** Task 7. **Files:** `signalTrades.ts`, `load.ts`, a route, `RuleSignals.tsx`, tests. **Scope:** M.

### Task 9 (#271): Buys straight from the market
**Description:** One table: what to act on, what you own, then the S&P 500's stocks that fit the rule, the nearest to a buy first. Nothing has to be put on a list, and the stocks you follow yourself are in it too.

**Acceptance criteria:**
- [ ] "I bought it" is on every row, and a stock you own is never shown as a buy.
- [ ] It says nothing about signals until your own stocks are checked.
- [ ] Home's "Worth a look" has the buys from the index too.

**Verification:** tests, no network. In the browser.
**Dependencies:** Tasks 6 and 7. **Files:** `signalFinder.ts`, `signalActs.ts`, `RuleSignals.tsx`, `WorthALook.tsx`, tests. **Scope:** M.

### Task 10 (#272): Stockholm and other large US stocks
**Description:** Choose which markets it looks through. The S&P 500 and Stockholm's main market are on from the start. Other large US companies are one click away. Stockholm has its own hours, and its own cost, as a Swedish stock needs no currency exchange for a Swede.

**What the test said.** The rule as it starts, on 2,272 US shares from outside the index and 394 of Stockholm's, since 2001, 10 stocks at once, at 0.50% each way in the US and 0.25% in Stockholm. Only shares that are still listed, which flatters every line. Whole accounts, a year:

| Looks in | Since 2001 | Since 2013 | Worst fall |
|---|---|---|---|
| S&P 500 | 3.8% | 4.8% | -34% |
| and Stockholm, over 10m kronor a day | 4.7% | 5.8% | -36% |
| and other US over $5bn, $50m a day | 3.5% | 4.7% | -32% |
| and other US over $2bn, $20m a day | 2.4% | 3.9% | -47% |
| and other US over $1bn, $10m a day | 0.4% | 2.5% | -59% |
| and Stockholm and US over $5bn | 4.1% | 5.4% | -35% |
| Just holding the S&P 500, with dividends | 8.8% | 14.4% | -55% |

- Stockholm's gain is 1.1 points a year, give or take 2.5, and it was better in 15 of 26 years, so it may be luck. It held for limits from 1 to 50 million kronor.
- Smaller US companies made it worse, so they aren't offered. The large ones gave as many buys again but no more money, and their worst trades (1 in 20) lost 22% against the index's 11%: they start turned off, and the page says so.

**Acceptance criteria:**
- [ ] A market can be turned on and off, and one whose list fails leaves the others.
- [ ] A Stockholm signal goes by Stockholm's close, half days and days off.
- [ ] A company with several shares is there once, by the one that trades the most.
- [ ] A list saved before keeps its cost, for Stockholm too.

**Verification:** tests, no network, with the days off from Nasdaq's own list and the index's past closes. In the browser with live data.
**Dependencies:** Task 9. **Files:** `listedShares.ts`, `indexMembers.ts`, `signalFinder.ts`, `market.ts`, `load.ts`, `RuleSignals.tsx`, tests. **Scope:** L.

### Task 11 (#275): The sell price and the break-even price
**Description:** Two prices to know before buying: where the rule sells now, back at the stock's average, and what a share has to be sold for to cover the costs. Neither asks how large an order is, as the rule's price doesn't depend on it.

**Acceptance criteria:**
- [ ] Both are there for a stock that could be bought and for one you own, and for neither where no close can make it buy.
- [ ] Breaking even goes by what you paid and the cost you logged, and before you buy, by the price it's bought under and the cost you set for its market.
- [ ] They're on a phone too, and leave room for the stocks' names at every width.

**Verification:** tests, no network. In the browser, at widths from a phone to a desk.
**Dependencies:** Tasks 8 and 10. **Files:** `ruleSignals.ts`, `signalActs.ts`, `signalTrades.ts`, `RuleSignals.tsx`, tests. **Scope:** S.

## Left out, for later if you want it
- **Placing the orders.** The app never trades: you do, with your broker.
- **Amounts of money.** The log keeps days, prices and costs, and its results are percentages.
- **More than one list or rule at a time.**
- **Exchange rates in your results.** Each trade is counted in the stock's own currency, beside the S&P 500 in dollars.
- **A stop at a loss.** Tried on the same past trades, from 5% to 30% under what was paid: every one made the average trade worse. For the S&P 500, 2.0% a trade without one, 1.2% with one at 10%, 1.7% at 20% and 1.9% at 30%. Of the trades a 10% stop ended, about 3 in 4 would have done better by waiting. It does cut the worst: the largest loss was 80% without one, and 36% with one at 20%. Companies that went bust aren't in the test, which is where a stop helps most.
- **Signals in the daily brief or for Claude** through MCP.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| A signal is read as advice | High | Buy and Sell are the rule's answer, and the page says so. How the rule did as a whole account is above, and past and own results are always beside what holding made |
| A high share won is read as an edge | High | What holding made in as many days is beside it, and the sentence says when it could be luck |
| Moving the settings until the past looks good | High | The page says so, and the Playground's Luck and Other settings tabs test the same rule |
| Today's well-known stocks are the ones that lasted | Medium | Said on the page |
| Yahoo's daily closes are kept for four hours, so a signal can come that much after the close | Low | The date of the close is shown |
