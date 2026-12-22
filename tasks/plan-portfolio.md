# Implementation plan: PORT, your portfolio

Tasks are tracked as GitHub issues in milestone **M11 Portfolio**. Each issue links back here, and this file keeps the design, the order, the risks and the open questions. Written 22 December 2026.

## Overview
FinTerminal knows what you follow, but not how much of it you own or what you paid. A new panel, `PORT`, takes your positions and shows what they're worth, where the gains came from, what you're exposed to, how much it could fall, and how far it has drifted from the targets you set. Claude can read it through MCP.

Four phases, each ending in something you use:

1. **Positions and value.** Enter your holdings or import your broker's file, and see value, weight and gain.
2. **Exposure and risk.** What you own by sector, currency and country, which holdings move together, and what a market fall would do.
3. **Managing it.** Your own targets, what has drifted, where this month's money goes under your rules, and how the portfolio has done against the market.
4. **Claude.** One MCP tool, so you can ask about the portfolio in plain words.

## Architecture decisions
- **You supply the positions; nothing connects to a broker.** You add them in the panel or import a file. FinTerminal never places an order.
- **Positions live only in the data folder** (`FINTERMINAL_DATA`, by default `~/.finterminal`), like the watchlist.
  - They never go into this public repo, an issue, a PR, a log, the demo video or the cloud brief. Tests and screenshots use made-up holdings of public companies.
  - `/api/portfolio` answers this PC only, with the same `isLocalOrigin` check as `/api/watchlist`.
- **One file for each day the positions changed:** `portfolio/YYYY-MM-DD.json`, the newest being today's portfolio. That is a whole history in plain files, and it's what lets Task 8 work out performance without your transactions. So it's there from Task 1.
- **A portfolio has one base currency**, saved with it, SEK by default. Every value is converted with Yahoo's rate (`USDSEK=X`), and the same for past days.
- **Prices in pence are converted first.** Yahoo quotes London shares in `GBp`, a hundredth of a pound, so reading 126.4 as pounds would make a holding 100 times too big.
- **The maths is pure functions in `src/lib/portfolio.ts`,** with tests on made-up numbers. The route loads and the panel shows.
- **A missing figure is named, never counted as zero.** A holding with no price or rate shows its error, and the totals say what they leave out.
- **A holding Yahoo doesn't price takes a price you type in**, with its date shown.
- **Risk is measured on weekly returns in the base currency.** Stockholm and New York close at different times, so daily returns would make holdings look less related than they are.
- **Rules, not advice.** The panel does the maths on targets you set and on the DCA zones. It says what it worked out and how, never what you should do.

### What Yahoo gives, checked on 22 December 2026
| Needed | Result |
|---|---|
| Ticker from an ISIN | Right for a US share, two Swedish B shares, a UCITS ETF and a Swedish index fund. It can offer several listings (an ETF came back as its London one), so you confirm each match |
| Ticker from a name | Unreliable: a search for a Swedish B share gave an index and unrelated funds. So names are never matched by themselves |
| Exchange rates to SEK | Live and five years of daily rates, for USD, EUR, GBP, NOK, DKK and CAD |
| A Swedish fund | Price, daily history and sector weights, for the one tried |
| Sectors | Each company's own, and 11 sector weights for a fund |
| Country | Companies only. Funds have none, so they're shown as "Funds, country not known" |
| Beta | Missing for some funds and measured against different markets, so FinTerminal works out its own |

## Tasks

### Phase 1: positions and value

#### Task 1 (#171): `PORT`, your holdings and what they're worth
**Description:** Add, edit and remove holdings and cash in a new panel, and see each one's value in the base currency, its share of the portfolio and today's move.
- **A holding:** symbol, number of shares, and optionally average cost.
- **The route:** `GET` and `PUT /api/portfolio`, from this PC only.

**Acceptance criteria:**
- [ ] A holding added in `PORT` is saved in the data folder, survives a restart, and shows its value, weight and today's change in the base currency.
- [ ] Weights, cash included, add up to 100%. A holding with no price or rate shows why, and the total says it's left out.
- [ ] A London share quoted in pence gets the right value.
- [ ] Another site or port gets 403. A malformed holding gets 400 naming what's wrong, and nothing is saved.

**Verification:** tests for the store, the route and the maths, with no network. In the browser: add, edit, remove, reload.

**Dependencies:** none. **Files:** `src/lib/portfolio.ts`, `src/lib/portfolioFile.ts`, `src/app/api/portfolio/route.ts`, `src/components/functions/Portfolio.tsx`, `functions.ts`, `FunctionView.tsx`, tests. **Scope:** M.

#### Task 2 (#172): Gains, split into price and currency
**Description:** Each holding's gain since you bought it and the portfolio's, in the base currency and in percent. A foreign holding's gain is split into what the share did and what the exchange rate did.

The split needs the average cost in both the share's currency and the base currency, as together they give the rate you bought at. With only one of them, `PORT` shows what it can and says what's missing.

**Acceptance criteria:**
- [ ] The price part and the currency part add up to the total gain, to the krona.
- [ ] A holding in the base currency has no currency part. One without a cost shows no gain, and the total says so.

**Verification:** tests with worked examples, including a share that rose while its currency fell. In the browser.

**Dependencies:** #171. **Files:** `portfolio.ts`, `Portfolio.tsx`, tests. **Scope:** S.

#### Task 3 (#173): Import your broker's file
**Description:** Choose a CSV export in `PORT` instead of typing. It's read, each ISIN is matched to its Yahoo ticker, and a preview shows what would change. Nothing is saved until you confirm.

**Acceptance criteria:**
- [ ] A semicolon-separated file with decimal commas, a byte order mark and Swedish letters reads right.
- [ ] Every row is shown with its match. A row with no match, or several, asks you for the ticker, and the answer is remembered.
- [ ] The preview lists what's new, changed and gone, and Cancel changes nothing.
- [ ] A holding Yahoo has no price for can take one you type in, shown with its date.
- [ ] A file without the needed columns is refused, naming them.

**Verification:** tests on a made-up file with the real file's column names. In the browser, with that file.

**Dependencies:** #171, and **a real export, for its column names** (see Open questions). **Files:** `src/lib/portfolioImport.ts`, `yahoo.ts` (ISIN search), a route, `Portfolio.tsx`, tests. **Scope:** M.

### Checkpoint: Phase 1
- [ ] Your real holdings are in, and the total matches your broker's to within the difference in price times.
- [ ] Review before Phase 2.

### Phase 2: exposure and risk

#### Task 4 (#174): What you're exposed to
**Description:** The portfolio split by sector, currency and country, and how concentrated it is: the largest holding, the five largest, and how many equal holdings it amounts to.

A fund is spread over its sector weights, so an index fund's technology share counts as technology.

**Acceptance criteria:**
- [ ] Each split adds up to 100%, with what isn't known shown as its own line.
- [ ] A fund's sectors are counted through its weights, and its country is shown as not known.
- [ ] Currency means the currency a holding trades in, and the panel says so: a world fund quoted in SEK still holds dollars.

**Verification:** tests on made-up holdings. In the browser, against a hand-worked example.

**Dependencies:** #171. **Files:** `portfolio.ts`, `yahoo.ts` (sector weights), `Portfolio.tsx`, tests. **Scope:** M.

#### Task 5 (#175): How much it could fall
**Description:** Worked out as if you had held today's weights over the past, and labelled so:
- how much the portfolio swings in a year (volatility);
- its worst fall in the last five years, with dates;
- which holdings move together (correlation), most alike first;
- roughly what a 20% fall in the S&P 500 would do, from how each holding has moved with it.

**Acceptance criteria:**
- [ ] Figures are on weekly returns, dividends included, in the base currency.
- [ ] A holding with under a year of history is left out, and the panel says which and how much of the portfolio that is.
- [ ] The market-fall figure is called an estimate, with the period it's based on.

**Verification:** tests on series with known answers: identical, opposite and unrelated. In the browser.

**Dependencies:** #171. **Files:** `src/lib/risk.ts`, a route, `Portfolio.tsx`, tests. **Scope:** M.

### Checkpoint: Phase 2
- [ ] Opening `PORT` with 25 holdings takes under about 10 seconds from cold, and is fast after.
- [ ] Review before Phase 3.

### Phase 3: managing it

#### Task 6 (#176): Your targets, and what has drifted
**Description:** Set a target weight for a holding ("10%") and a limit for a sector or currency ("technology at most 35%"). `PORT` shows how far each is off, and what amount would close the gap.

**Acceptance criteria:**
- [ ] Targets are saved with the portfolio. Holding targets above 100% in total are refused.
- [ ] Anything past its limit, or off its target by more than a margin you choose, is marked in words as well as colour.
- [ ] With no targets set, nothing is marked.

**Verification:** tests for drift and limits. In the browser: set, change, clear.

**Dependencies:** #174. **Files:** `portfolio.ts`, `portfolioFile.ts`, `Portfolio.tsx`, tests. **Scope:** M.

#### Task 7 (#177): Split this month's money by your rules
**Description:** Type an amount, and see it split across your holdings. The rule is shown beside the result:
1. Only holdings below their target get money.
2. Each one's share is its gap to target times its DCA zone's multiple, which is 0 in a trim zone.
3. No holding goes past its target, and no sector or currency past its limit.
4. What's left stays as cash.

**Acceptance criteria:**
- [ ] The amounts and what's left add up to the amount typed.
- [ ] Each line gives its reason: the gap, the zone and the multiple.
- [ ] A holding DCA can't grade counts as 1X, and says so.
- [ ] It's labelled as the result of your rules, not advice, and nothing in it places an order.

**Verification:** tests for each step of the rule, and for all holdings at target or in a trim zone. In the browser.

**Dependencies:** #176. **Files:** `src/lib/allocate.ts`, a route, `Portfolio.tsx`, tests. **Scope:** M.

#### Task 8 (#178): How it has done, against the market
**Description:** A chart of the portfolio's return since you started, beside the S&P 500 and OMXS30 in the base currency. It's worked out from the saved days and Yahoo's closes, so it needs no job running every day.

Buying or selling doesn't count as a gain or loss: each day's return is that day's price moves on what you held (time-weighted).

**Acceptance criteria:**
- [ ] Adding a holding or cash leaves the return so far unchanged.
- [ ] It starts on the first day saved, and says that earlier results need your transactions.
- [ ] Days one market is closed don't break the line.

**Verification:** tests on made-up days with a purchase, a sale and a holiday. In the browser, from a scratch data folder with a few past days.

**Dependencies:** #171. **Files:** `src/lib/performance.ts`, a route, a chart component, tests. **Scope:** M.

### Checkpoint: Phase 3
- [ ] A month's money split by hand gives the same amounts.
- [ ] Review before Phase 4.

### Phase 4: Claude

#### Task 9 (#179): `portfolio_report`, for Claude
**Description:** An MCP tool with what `PORT` shows, so you can ask "what's my biggest risk?" or "what has drifted?". It gives weights and percentages. Amounts in kronor come only when Claude asks for them, for a question that needs them.

**Acceptance criteria:**
- [ ] Every figure equals the panel's.
- [ ] The default answer holds no amounts, share counts or costs.
- [ ] Claude picks it for questions about the portfolio, and still picks `watchlist_report` for the watchlist.
- [ ] Asked what to buy or sell, Claude reports your rules' result and says it can't advise.

**Verification:** tests against the panel's figures. New eval questions on a made-up portfolio, then `npm run eval -- --set holdout --baseline haiku-holdout`, as the tool descriptions change.

**Dependencies:** #174 to #177. **Files:** `mcpTools.ts`, `evals/`, tests, README, CLAUDE.md. **Scope:** M.

### Checkpoint: done
- [ ] README and CLAUDE.md describe `PORT` and its files.
- [ ] A search of the repo, issues and PRs finds none of your positions.

## Left out
- **The daily brief with your sizes.** The brief runs in the cloud, and positions stay on this PC. To put your largest holdings first, order the symbols in the cloud environment's `WATCHLIST` that way: the report keeps the order.
- **Tax, and connecting to a broker.**
- **Past performance from transactions.** Possible later, from a transactions file.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Positions end up in the public repo | High | They live only in the data folder. Fixtures are made up, and each PR's diff is checked against the saved symbols |
| Wrong currency or unit makes a value wrong | High | Conversion in one tested function, pence included. Phase 1 ends by comparing the total with the broker's |
| An import matches the wrong listing | High | You confirm each match, with its name, exchange and currency shown |
| Risk figures are read as forecasts | Medium | Each says what it's based on, and "today's holdings, past prices" |
| Many histories make Yahoo slow or refuse | Medium | A few at a time, cached for hours, as `watchlist_report` does |

## Open questions
1. **The export's columns.** Answered 22 December 2026: name, ticker, shares, value, average cost, currency, country, ISIN, exchange and type. The exchange's code and the ticker give Yahoo's symbol directly, and the value gives a price to check each match against.
2. **Does the export give the average cost in the share's currency, in kronor, or both?** Both, so imported gains are split.
3. **Several accounts:** one combined portfolio is planned. If you want them apart, it's best decided before Task 1.
