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

## The rule
| Setting | Starts at | Notes |
|---|---|---|
| Average of the last | 50 days | |
| Buys below it by | 2.0 × its usual swing | |
| Only above its 200-day average | on | Looked at when it buys, not after |
| Sells | back at the average | Or after some days too, if it isn't back by then. It then waits until the price is no longer that far below before it buys again |
| Cost of each trade | 0.10% | |

It's the Playground's mean reversion with two new settings, so one function does both, and the Playground can test any rule used here.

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

## Left out, for later if you want it
- **More than one list or rule at a time.**
- **A stop at a loss.** Not tried yet, and mean reversion buys what is falling, so it needs its own test.
- **Signals in the daily brief or for Claude** through MCP.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| A signal is read as advice | High | It names the rule, not you. The page says what a signal means, and the wording never says to buy |
| A high share won is read as an edge | High | What holding made in as many days is beside it, and the sentence says when it could be luck |
| Moving the settings until the past looks good | High | The page says so, and the Playground's Luck and Other settings tabs test the same rule |
| Today's well-known stocks are the ones that lasted | Medium | Said on the page |
| Yahoo's daily closes are kept for four hours, so a signal can come that much after the close | Low | The date of the close is shown |
