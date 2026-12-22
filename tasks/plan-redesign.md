# Implementation plan: the redesign

Tasks are tracked as GitHub issues in milestone **M12 Redesign**: Task 1 is #191, and so on to Task 14, #204. This file keeps the design, the order, the risks and the choices. Written 22 December 2026.

## Overview
FinTerminal shows four equal panels, each opened by a code. That gives a chart the same room as a short list, splits one stock over nine codes, and shows no way to get anywhere. The redesign keeps every feature and all the maths, and changes how you reach and read them:

- **Pages with a menu** on the left: Home, Portfolio, Watchlist, Markets, Economy, Find stocks, News.
- **One page a stock,** with tabs, and your other stocks in a list beside it.
- **Home is your portfolio,** next to a short list of what's worth a look.
- **Designs you can switch between** on a Settings page: three layouts and four looks.
- **Plain names on screen.** The codes (`KO DCA`, `PORT`) still work in search.

Four phases. Every task leaves the app working, so each can be merged on its own:

1. **The frame:** pages, the look, search.
2. **A stock.**
3. **Home.**
4. **The other pages** and the Desk layout, then the README and demo.

## Where everything goes
| Page | Tabs, with today's codes |
|---|---|
| Home | new, and `BRIEF`'s latest when it's recent |
| Portfolio | Holdings, Exposure, Risk, Targets, New money, Return (`PORT`) |
| Watchlist | `W` |
| A stock | Overview (`GP`, `DES`), Trend (`THS`), Financials (`FA`), Buy zone (`DCA`), Valuation (`DCF`), Filings (`CF`), Insiders (`INS`), Options (`OMON`), News (`<SYM> N`) |
| Markets | Today (`WEI`), Sectors (`SECT`), Rotation (`ROT`), Valuation (`VAL`), Movers (`MOST`), Currencies (`FX`), Commodities (`CMDTY`), Crypto (`CRYPTO`) |
| Economy | Indicators (`ECO`), Yield curve (`CURV`) |
| Find stocks | `EQS` |
| News | Headlines (`N`), Brief (`BRIEF`) |
| Settings | new, `SET` in search |
| Search | `HELP`'s list, when nothing is typed |

## The designs you can switch between
Two choices on the Settings page, and any layout goes with any look:

| Layout | What it is | Ready after |
|---|---|---|
| **Pages** (the default) | A menu on the left, Home first, and your stocks in a list beside the one you open | Task 1, the list in Task 6 |
| **List and detail** | A menu on top and your stocks always on the left. Opens on your largest holding | Task 7 |
| **Desk** | Several tiles at once, saved as desks such as "Morning" and "Buying day" | Task 1 as today's four panels, tiles you size in Task 13 |

| Look | What it is |
|---|---|
| **Dark** | Soft dark grey, white text |
| **Light** | Light grey, dark text |
| **White and blue** | White, with blue for what's selected |
| **Black and orange** | Closest to today's, with orange only for what's selected or needs a look, and figures in JetBrains Mono |

"As Windows" picks Dark or Light by itself.

## Architecture decisions
- **A layout is a frame, never a second copy of a screen.** All three show the same components, which already adapt to the width they get. A page puts several together (chart, "In short", news); a tile shows one. So a fix or a new figure is made once, and shows in every layout.
- **A look is a set of values** for the same colour names, plus a typeface. It changes nothing else, so four looks cost little more than two.
- **Both choices are kept in the browser,** as today's layout is, so a phone and the PC can differ.
- **Every page has an address,** such as `/stock/KO/financials` or `/portfolio/risk`. So the browser's Back works, a reload stays put, a page can be bookmarked, and two pages can sit side by side in two windows.
  - One route, `src/app/[[...path]]`, holds the shell. Moving between pages uses `history.pushState`, which Next.js feeds to `usePathname`.
  - Tried on 22 December 2026 with this version of Next.js and `cacheComponents` on: a move takes 11 ms with no request, keeps the shell's state, and Back, Forward and opening an address directly all work. It needs `generateStaticParams` and a `Suspense` boundary around whatever reads the address.
- **A command stays what a page is.** `src/lib/pages.ts` turns a command into an address and back (pure, tested). So the parser, search and every "open this" in today's screens keep working while pages change one at a time.
- **Today's data and maths stay as they are.** The routes, the MCP tools, the brief and the evals aren't touched, so no eval run is needed. Three small routes are new: finding a company by name, report dates, and what changed for "Worth a look".
- **Colours are named by their job.** Today orange means a name, a code, what's selected and a warning. It becomes `accent` (what's selected), `warn` (needs a look) and plain text. Green and red are only for up and down, always with a sign or a word.
- **The look is set before the first paint,** so the page doesn't flash another one. Charts are drawn on a canvas that reads the colours once, so they're drawn again when the look changes.
- **Tables stay dense.** 14 px text in Inter with figures lined up, 40 px rows.
- **Today's four panels stay from the first day** as the Desk layout, so you can switch back at any point while the rest is being built. Task 13 turns them into tiles.

## Tasks

### Phase 1: the frame

#### Task 1: Pages with a menu
**Description:** A menu on the left, one page at a time, and tabs for what belongs together. Today's screens become the pages' contents as they are. Until Task 8, `/` opens the portfolio. Today's four panels stay, one click away at the bottom of the menu.

**Acceptance criteria:**
- [ ] All 25 codes open the right page and tab, from search and by address, and `HELP` lists them.
- [ ] Back, Forward and reload work. An address that doesn't exist says so and links home, and an unknown `/api` address still answers 404.
- [ ] Switching to the four panels and back keeps what each was showing.
- [ ] A symbol's name in a table is a link, so it can open in a new tab. Clicking its row still works.
- [ ] A page fits 1536×730, 1024 and 390 px wide with no sideways scrolling. On a phone the menu is a row at the bottom.

**Verification:** tests for `pages.ts`, every code there and back. In the browser: each page, by menu, search and address.

**Dependencies:** none. **Files:** `src/app/[[...path]]/`, `src/lib/pages.ts`, `Shell.tsx`, `Menu.tsx`, `FunctionView.tsx`, `Terminal.tsx` (now one of the layouts). **Scope:** L, as the frame changes in one go.

#### Task 2: The four looks
**Description:** The colours, type and spacing of the chosen design, as four sets of values. Until Task 3, a switch in the menu goes through them.

**Acceptance criteria:**
- [ ] The look follows Windows until you choose, the choice is kept, and a reload doesn't flash another one.
- [ ] Text has a contrast of at least 4.5:1 in all four, checked by a test on the colour values.
- [ ] Every chart changes with the switch, without a reload.
- [ ] No screen uses orange for a name or a code.

**Verification:** the contrast test. In the browser: every page in Dark and Light, and the charts and tables in all four.

**Dependencies:** Task 1. **Files:** `globals.css`, `looks.ts`, `layout.tsx`, `chartLook.ts` and the five charts, a sweep of colour classes. **Scope:** L, mostly small replacements.

#### Task 3: Settings
**Description:** A page with a small picture of each layout and each look. Clicking one switches at once, so you see it before you leave. It opens from the menu in every layout, and from search (`settings`, `dark`, `desk`).

**Acceptance criteria:**
- [ ] Every layout works with every look.
- [ ] A switch needs no reload and keeps what's typed in a form.
- [ ] The choice survives a restart. A saved choice that no longer exists falls back to the default.
- [ ] On a phone, Desk shows as Pages, and Settings says why.

**Verification:** tests for reading a saved choice. In the browser: all the combinations there are by then.

**Dependencies:** Task 2. **Files:** `Settings.tsx`, `settings.ts`, `functions.ts` (`SET`), `Shell.tsx`, tests. **Scope:** S.

#### Task 4: Search and the top bar
**Description:** Search opens over the page with Ctrl K, or by typing anywhere. It takes codes, tickers and names. The top bar says whether the US market is open and prices are live, and speaks up when a source fails; the rest of today's status bar opens from there.

**Acceptance criteria:**
- [ ] `ko dca`, `coca-cola buy zone` and `yield curve` each have the right page first. This is the only place codes show.
- [ ] A company is found by name: yours and your watchlist's first, then Yahoo's matches with their exchange, so you can tell listings apart.
- [ ] It works by keyboard alone: arrows, Enter, Esc, and focus returns to where it was.
- [ ] With a source down (`FAIL_SOURCES=yahoo`), the top bar says which.
- [ ] In Desk, a result opens in the tile you last used, and search says which that is.

**Verification:** tests for `suggest.ts`. In the browser, by keyboard.

**Dependencies:** Tasks 1 and 2. **Files:** `Search.tsx` (from `CommandBar.tsx`), `TopBar.tsx` (from `StatusBar.tsx`), `suggest.ts`, `yahoo.ts` (name search), a route, tests. **Scope:** M.

### Checkpoint: Phase 1
- [ ] Everything that worked before works, in both layouts and all four looks.
- [ ] Review before Phase 2.

### Phase 2: a stock

#### Task 5: The stock's page
**Description:** The Overview tab puts together what takes three codes today: the price chart, the trend, strength, zone, P/E and next report "In short", what you own of it, and its latest news. What the company does comes below.

**Acceptance criteria:**
- [ ] "In short" gives the same trend, strength and zone as the Trend and Buy zone tabs.
- [ ] "What you own" shows value, gain and share of the portfolio, and isn't there for a stock you don't own.
- [ ] A tab with nothing to show isn't there: Financials and Valuation for a fund, and also Filings, Insiders and Options for a listing outside the US.
- [ ] One part failing leaves the others up.

**Verification:** tests for which tabs a symbol gets. In the browser: a US share, a Swedish share, a fund, an index and a symbol that doesn't exist.

**Dependencies:** Task 2. **Files:** `StockPage.tsx`, `StockOverview.tsx`, `stockTabs.ts`, small changes to `PriceChart.tsx`, tests. **Scope:** M.

#### Task 6: Your stocks beside it
**Description:** What you own, or your watchlist, in a list beside the stock: name, share of the portfolio, a small six-month line, price and today's move. The menu narrows to make room.

**Acceptance criteria:**
- [ ] Moving to another stock keeps the tab you're on, where that stock has it, and the list's scroll.
- [ ] ↑ and ↓ move through the list when it has the focus.
- [ ] It sorts by size, today's move or name, and remembers which.
- [ ] Below 1,100 px it folds into a button, so the chart keeps its room.

**Verification:** tests for the sorting. In the browser with a made-up portfolio of 25 holdings.

**Dependencies:** Task 5. **Files:** `StockList.tsx`, `Shell.tsx`, tests. **Scope:** M.

#### Task 7: The List and detail layout
**Description:** The second layout: a menu on top, and the list from Task 6 always on the left, whichever page is open. `/` opens your largest holding.

**Acceptance criteria:**
- [ ] Every page and address works in it, with nothing of its own but the frame.
- [ ] Clicking a stock from any page opens it, and the list keeps its scroll.
- [ ] With no portfolio, it opens the watchlist's first symbol.

**Verification:** in the browser, every page at 1536×730 and 390 px.

**Dependencies:** Tasks 3 and 6. **Files:** `Shell.tsx`, `Menu.tsx`, `Settings.tsx`. **Scope:** S.

### Checkpoint: Phase 2
- [ ] Going through 25 stocks on one tab takes one click or key each.
- [ ] Review before Phase 3.

### Phase 3: Home

#### Task 8: Home
**Description:** The portfolio's total, today's move and gain, its chart beside the S&P 500, a strip of markets, what moved it today, and reports coming up.

The return starts the first day a portfolio was saved, so a new one has nothing to draw. Until 20 trading days are saved, the chart shows how today's holdings did over the last three months, and says that's what it is. It isn't used for longer: today's holdings are partly the ones that did well, so the past looks better than it was.

**Acceptance criteria:**
- [ ] The total, today's move and the gain equal the Portfolio page's.
- [ ] The chart says which of the two it shows, and changes over by itself.
- [ ] The total shows without waiting for the rest.
- [ ] With no portfolio saved, Home says how to add one and still shows the markets.
- [ ] The brief shows only when it's from today or the last weekday.

**Verification:** tests for the three-month line and the change-over, on made-up days. In the browser: from scratch data folders with none, one and 30 saved days.

**Dependencies:** Task 2. **Files:** `Home.tsx` and its parts, `risk.ts` (the line it already works out), a route for report dates, tests. **Scope:** M.

#### Task 9: Worth a look
**Description:** A short list beside the chart, each line saying what happened and opening the tab that shows it:
- a holding past its target, or a sector or currency past its limit;
- its trend or side of the 40-week line changed since a week ago;
- its buy zone changed since last month;
- it reports within 14 days.

It lists facts by rules you can read. It doesn't say what to do.

**Acceptance criteria:**
- [ ] Each line matches the tab it opens.
- [ ] A symbol that couldn't be checked is named, not left out in silence. With nothing to show, it says so.
- [ ] With no targets set, one quiet line links to where they're set.
- [ ] With 25 holdings it's there within about 10 seconds from cold, and the rest of Home doesn't wait for it.

**Verification:** tests on made-up rows for each kind, reusing `changes.ts`. In the browser.

**Dependencies:** Task 8. **Files:** `worthALook.ts`, a route, `WorthALook.tsx`, tests. **Scope:** M. The server compares each symbol with the week before and sends only the changes: the weeks themselves are about 90 KB a symbol.

### Checkpoint: Phase 3
- [ ] Home answers "how am I doing, and what needs me?" without scrolling at 1536×730.
- [ ] Review before Phase 4.

### Phase 4: the other pages and the Desk

#### Task 10: Portfolio and Watchlist
**Description:** Holdings as a table you can scan: value, share of the portfolio with a bar and a mark at its target, today, gain, trend, zone. Adding, editing and importing open beside it instead of above it. The other five tabs and the Watchlist get the same tables and forms.

**Acceptance criteria:**
- [ ] At least 12 holdings show at 1536×730, against 8 today.
- [ ] Adding, editing, removing, undoing and importing all still work, and a form keeps what's typed if saving fails.
- [ ] Each table sorts by any column.

**Verification:** in the browser with a made-up portfolio: every form, and the import with the test's made-up file.

**Dependencies:** Task 2. **Files:** `Portfolio.tsx` split up, its five tabs, `Watchlist.tsx`. **Scope:** L.

#### Task 11: Markets
**Description:** Today puts the world's indices, the US sectors as bars and the biggest moves on one page. The other seven tabs get the new tables and charts.

**Acceptance criteria:**
- [ ] Today answers "how are markets doing?" without opening another tab.
- [ ] Every figure in today's eight screens is still there.

**Verification:** in the browser, all eight tabs in Dark and Light.

**Dependencies:** Task 2. **Files:** `MarketsToday.tsx`, `QuoteMonitor.tsx`, the sector, rotation, valuation and movers screens. **Scope:** M.

#### Task 12: Economy, Find stocks and News
**Description:** The last screens in the new tables, charts and type, with the brief as a tab under News.

**Acceptance criteria:**
- [ ] Every figure, filter and link in today's screens is still there.
- [ ] A brief reads as a page of text, with its symbols as links.

**Verification:** in the browser, in Dark and Light.

**Dependencies:** Task 2. **Files:** the macro, curve, screener, news and brief screens. **Scope:** M.

#### Task 13: The Desk layout
**Description:** Today's four equal panels become tiles of any size that you add, move and remove, kept as named desks. A tile can follow the stock you click in another. It starts with two desks, "Morning" and "Buying day".

**Acceptance criteria:**
- [ ] Adding, moving, sizing and removing a tile works by mouse and by keyboard, and is remembered.
- [ ] Click a holding in Portfolio, and the tiles that follow it change to that stock.
- [ ] "Open full size" opens the tile's page, and Back returns to the desk.
- [ ] The four panels you had saved become your first desk.
- [ ] A tile shows every figure without sideways scrolling, down to the smallest size allowed.

**Verification:** tests for the desks' maths and for reading saved ones, old layouts included. In the browser, all four looks.

**Dependencies:** Tasks 3 and 10 to 12. **Files:** `Desk.tsx` (from `Terminal.tsx` and `Panel.tsx`), `desks.ts` (from `layout.ts`), tests. **Scope:** L. It uses CSS grid, with no new package.

#### Task 14: README, keys and demo
**Description:** The README's section on getting around and its keys, `CLAUDE.md`'s file list, and the demo's script, which finds things by their panel.

**Acceptance criteria:**
- [ ] The README and `CLAUDE.md` describe the pages, the layouts and the looks.
- [ ] `npm run demo` films the new pages and renders the video, still under 10 MB.
- [ ] A search of the diff finds no real positions.

**Verification:** `npm run demo`, with the background server stopped. **You** upload the new video, as before.

**Dependencies:** all. **Files:** `README.md`, `CLAUDE.md`, `scripts/demo.mjs`, `demo/`. **Scope:** M.

### Checkpoint: done
- [ ] Every page checked at 1536×730, 1024 and 390 px in each layout, and by keyboard. The looks are checked on one page of each kind.
- [ ] `npm run lint`, `typecheck`, `test`, `build` and `check:keys` pass.

## Left out
- **New features.** Notes, transactions, alerts and "try a trade" stay on hold.
- **Making your own colours.** Four looks, all with checked contrast.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| A feature gets lost in the move | High | The table above lists where each code goes, a test opens every one, and Task 1 moves the screens unchanged |
| The app is half old and half new for a while | Low | Each task is whole pages, and today's four panels stay one click away. `main` is served only after your merge |
| Three layouts triple the work of every later change | Medium | Screens are shared and a layout is only a frame. If one starts needing its own version of a screen, that layout is the thing to cut |
| A look makes charts or colours hard to read | Medium | Contrast is tested on the values, and each chart is looked at in all four |
| Home asks Yahoo for too much at once | Medium | Four symbols at a time and cached, as today. Prices come first |
| "Worth a look" reads as advice | Medium | Each line states a fact and its rule, in the words of the tab it opens |
| The demo's script breaks as screens change | Low | The published video stays up until Task 14 films a new one |
| Positions leak into a screenshot or test | High | Made-up holdings only, and each PR's diff is checked against the saved symbols |

## Choices made, to change if you disagree
1. **A new portfolio's chart** shows today's holdings over the last three months until there are 20 days of real return.
2. **An old brief isn't shown on Home.** The daily brief runs in the cloud and isn't copied to the PC.
3. **Trend gets its own tab,** as the design's "All checks" link was easy to miss.
4. **Clicking a stock opens its Overview,** where it opened the thesis check before.
5. **The full Desk comes late,** because its tiles are made of the screens Tasks 10 to 12 redo. Until then, Desk is today's four panels in the new looks.
