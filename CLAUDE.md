# FinTerminal

A market terminal for one person's portfolio, stocks and markets, that runs locally on one PC. It's pages with a menu, in three layouts (Pages, List and detail, Desk) and two looks (Dark, Light), chosen in Settings. A screen is written once and fits any width: a page, or a tile on a desk. Every data source must be free: the only paid tool is the Claude subscription.

## Hard rules
- **Free data only.** Never add a paid API, a paid tier, or a source that needs a credit card. Free-key tiers (FRED, Finnhub) are fine.
- **Never deployed.** The app runs at localhost for personal use, on the user's PC or inside a cloud session's VM. It is never hosted publicly. (Yahoo Finance is unofficial and limited to personal use.)
- **Secrets stay in `.env.local`** (gitignored). Read keys only in server code (`src/app/api/**`, `src/lib/providers/**`). Never expose them to the client bundle, and never commit them.
- **No AI calls from the app.** The Claude subscription does not cover API usage, so the app never calls Claude or any hosted model. Claude calls in instead: `/api/mcp` serves FinTerminal's data as MCP tools, and `npm run eval` runs Claude Code (`claude -p`) on the subscription.

## How we work
- Follow the `karpathy-guidelines` skill on every code change: think before coding, keep it simple, make surgical changes, define verifiable goals.
- Use the agent-skills workflow: `/agent-skills:plan` → `/agent-skills:build` → `/agent-skills:test` → `/agent-skills:review`. Build in thin vertical slices: each slice is tested, checked in the browser, and committed.
- Work is tracked as GitHub issues (public repo `jitishp04/FinTerminal`). One branch and one PR per issue (`feat/<issue#>-short-name`), and the PR body says `Closes #<n>`. Merge a PR only when the user says so (squash, delete the branch).
- Skills, agents and commands are vendored into `.claude/`, not installed as plugins, so local and cloud sessions load the same ones. See `.claude/VENDORED.md` for sources and how to update them.

## Local and cloud sessions
Work moves between the user's Windows PC and cloud sessions (claude.ai/code, the Claude phone app). GitHub is the hand-off point.
- **Before switching**, commit and push the branch. A cloud session clones from GitHub; uncommitted or unpushed local work isn't there.
- **Picking up cloud work locally**: `git fetch` and check out the branch the cloud session pushed (`claude --teleport` also brings the conversation).
- **Dependencies**: a SessionStart hook (`.claude/hooks/install-deps.mjs`) runs `npm ci` whenever `package.json` or `package-lock.json` changed since the last install, in both places. Keep the lockfile in sync: change dependencies only with `npm install`, and commit `package-lock.json` alongside `package.json`.
- **Background server (the user's PC)**: `npm run service install` serves a production build of local `main` at http://localhost:3000, from a worktree in `%LOCALAPPDATA%\FinTerminal\app` that Windows starts at sign-in (HKCU Run entry). Leave that worktree alone. So local previews use port 3001 (`.claude/launch.json`). After a merge and `git pull` on `main`, `npm run service restart` serves it. Claude's app redirects its writes to `%LOCALAPPDATA%` and HKCU into a private copy, so `install` and `uninstall` refuse to run from a session: ask the user to run them in their own terminal. `start`, `stop` and `restart` work from a session. Its Finnhub stream and a dev server's share one key, so stop it when testing live prices.
- **Detecting the cloud**: `CLAUDE_CODE_REMOTE=true`. There, no one can open the browser preview, so verify with `npm test`, `npm run typecheck`, `npm run build`, and `curl` against `npm run dev`, and say in the PR that the browser check is still to do.
- **Cloud environment** (the user sets it once at claude.ai/code): network access **Custom** with the default list plus `*.yahoo.com`, `*.sec.gov`, `api.stlouisfed.org`, `finnhub.io`, `ws.finnhub.io`, `ws-feed.exchange.coinbase.com`, `cdn.cboe.com`, `en.wikipedia.org`, `api.nasdaq.com`. Keys go in as environment variables with the same names as `.env.local`, which Next.js reads either way.

## Stack
Next.js 16 (App Router, `cacheComponents` on) + TypeScript + Tailwind v4 · TanStack Query · TradingView `lightweight-charts` · Vitest.

@AGENTS.md

```
src/app/[[...path]]/page.tsx     every address that isn't /api. It draws nothing: the shell in layout.tsx reads the address and shows the page
src/components/Shell.tsx         the menu, search, a page's heading and tabs, and the page, with the list of your stocks beside a stock, or beside every page in List and detail; or at / in the Desk layout, the desks (Desk.tsx)
src/app/manifest.ts              what lets a browser install FinTerminal as an app. The logo is src/app/icon.svg: after changing it, `node scripts/icons.mjs` draws the PNGs in public/ again. components/AppWindow.tsx names the tab or window, and colours the installed app's title bar by the look
src/lib/desks.ts                 the Desk layout: tiles of any size on named desks. Moving, sizing, adding and removing one, which tiles follow the stock you click, and reading the saved desks, the four panels they replaced included (pure). deskStore.ts keeps them in the browser; components/Desk.tsx has the desks' tabs and Arrange, DeskTiles.tsx the grid with its mouse and keys, DeskTile.tsx one tile
src/lib/pages.ts                 the menu, each page's tabs, and an address for every command ("KO DCA" is /stock/KO/buy-zone) and back
src/lib/stockTabs.ts             which tabs a symbol's page has, by what it is and where it trades (pure). components/StockHeading.tsx is the top of that page on every tab, and functions/StockOverview.tsx its first tab: the chart, "In short", what you own, news and what it does, each part failing on its own
src/lib/stockList.ts             the list of your stocks beside a stock's page (components/StockList.tsx): what you own or watch, its order, and the tab the next stock opens on (pure). shortName.ts gives a company's name as people say it, wherever one is shown
src/lib/home.ts                  what Home picks out (functions/Home.tsx): its markets, today's largest moves, the coming reports, the start of a brief that's recent, and when your own return is long enough to draw (pure). Until then HomeChart.tsx draws risk.ts's `recentReturns`: today's holdings over three months
src/lib/worthALook.ts            Home's "Worth a look" (functions/WorthALook.tsx): its rules, wording and order, and what couldn't be checked (pure). /api/trends gives each symbol's trend, and compares it with a week before through changes.ts, sending only the changes. It says what happened, never what to do
src/lib/looks.ts                 the two looks, saved in the browser and set before the first paint. Their values are in globals.css, named by job (`accent`, `selected`, `warn`, `up`): never write a colour in a component. The design is neutral: green and red are only for up and down, amber only for what needs a look, and what's selected is white on graphite
src/lib/layouts.ts               the layouts (Pages, List and detail, Desk), saved in the browser. components/settings.ts marks the look and the layout in use on <html>, and everything reads them there
src/lib/marketsToday.ts          the sentence at the top of Markets (functions/MarketsToday.tsx): how the US, Europe and Asia are doing, and on which day (pure)
src/lib/heatmap.ts               the heatmap (functions/Heatmap.tsx, HeatmapTiles.tsx): stocks by sector, a tile's colour and text size, and where each goes, as a squarified treemap (pure). /api/heatmap gives the S&P 500's, with sectors from Wikipedia's list; what you own is worked out in the browser, with Yahoo's sectors
src/lib/playground.ts            the Playground (functions/Playground.tsx): runs an algorithm on daily closes, all in or all out, reading one day's close and trading at the next's; its trades, and just holding (pure, in the browser on /api/history). playgroundSetup.ts is what you chose, saved in the browser
src/lib/algorithms.ts            the algorithms and their sliders. Each says which days it wants the stock, by the closes until then: tests check that none looks ahead, on every one in the list
src/lib/playgroundLuck.ts        its Luck tab (functions/PlaygroundLuck.tsx): 1,000 shuffles of the stock's own days, for whether the algorithm beat luck, and 1,000 made-up histories (pure, seeded). It's tested on made-up stocks with nothing to find, where 5% should pass
src/lib/playgroundTrades.ts      its Trades tab (functions/PlaygroundTrades.tsx): what the trades came to, in words (pure). functions/PlaygroundPrice.tsx marks them on the price, and ownedBands.ts shades the days it owned the stock
src/lib/playgroundSettings.ts    its Other settings tab (functions/PlaygroundSettings.tsx): every setting on the older and the newer half of the years (pure)
src/lib/ruleSignals.ts           the Signals tab (functions/RuleSignals.tsx, W SIGNALS): the Playground's mean reversion, with your settings, on a list of stocks: where the rule is on each after its last close, the exact price where it next acts, and its wording (pure). /api/signals/check works it out on the server, as whole histories are too many to send. It says what the rule does, never what you should
src/lib/pastTrades.ts            what that rule's trades made on those stocks since 2001, beside holding each for as many days, and the range luck leaves (pure). It's tested on made-up stocks with nothing to find
src/lib/signalList.ts            its list and rule, which the server keeps (/api/signals) in signals.json in the data folder. They can name the user's stocks, so never in the repo
src/app/api/*/route.ts           server routes; the only place that calls data providers
src/lib/providers/*.ts           one adapter per source → normalized types in src/lib/types.ts
src/lib/cache.ts                 in-memory TTL cache + in-flight dedupe
src/lib/suggest.ts               what search offers for a text: codes, pages by name, and companies, yours first (pure). components/Search.tsx asks /api/search for them (myCompanies.ts, and Yahoo's search by name). components/TopBar.tsx has the market's hours and any source that's down
src/lib/commands.ts              parses "AAPL GP" → { symbol, fn, args }: what a page or a tile shows
src/lib/mcp.ts, mcpTools.ts      the MCP server at /api/mcp (Streamable HTTP, stateless, tools only) and its read-only tools
src/lib/load.ts                  THS's, VAL's and PORT's data loading, shared by their routes and the MCP tools
src/lib/watchlistFile.ts         the watchlist the server keeps (/api/watchlist), in dataDir.ts's folder: FINTERMINAL_DATA or ~/.finterminal, never the repo
src/lib/portfolio.ts, portfolioFile.ts PORT's maths and edits (pure, run in the browser on live prices), and the positions the server keeps (/api/portfolio), in that folder's portfolio/YYYY-MM-DD.json, a file for each day they changed. The user's positions never go in the repo, an issue or a PR: tests and screenshots use made-up holdings
src/components/functions/PortfolioHoldings.tsx PORT's first tab: the table, and what opens beside it (PortfolioForms.tsx, PortfolioImport.tsx)
src/lib/portfolioImport.ts, portfolioMatch.ts PORT's import of a broker's CSV: read and previewed in the browser (pure), and matched to Yahoo's symbols on the server (/api/portfolio/match), by ticker and exchange or by ISIN, only where the currency and price fit the file's
src/lib/exposure.ts              PORT's Exposure view: weights by sector, currency and country (pure, on live prices). /api/makeup gives each symbol's sectors and country, a fund's from its sector weights
src/lib/risk.ts                  PORT's Risk view: volatility, worst fall, correlations and the S&P 500 estimate, on five years of weekly returns in the base currency at today's weights (pure). /api/weeks gives the weekly prices
src/lib/targets.ts               PORT's Targets view: your target for each holding (kept on the holding, so it follows edits and imports), limits for sectors and currencies (`rules`), and how far off each is (pure)
src/lib/allocate.ts              PORT's New money view: splits an amount by gap to target times DCA multiple, never past a target or limit (pure). /api/grades gives each symbol's zone this month and the month before's
src/lib/performance.ts           PORT's Return view: time-weighted return since the first saved day, from the saved days and Yahoo's closes, beside the S&P 500 and OMXS30 with dividends (pure). /api/performance answers with percentages only
src/lib/portfolioReport.ts       the `portfolio_report` MCP tool: what PORT shows, from the same functions, in percentages. Amounts, shares and costs only with `amounts: true`, so keep them out of the default answer (a test checks)
src/lib/briefStore.ts, changes.ts each day's watchlist table (briefs/YYYY-MM-DD.json in that folder), what changed since the last day, and the briefs BRIEF reads (/api/brief)
src/lib/briefMarkup.ts           what BRIEF (functions/Brief.tsx) does to a brief's text: its symbols become links, its dates read as the app's do, and its table's cells carry their headings for where it's narrow (pure)
src/lib/filingIndex.ts           the watched companies' 10-Ks, 10-Qs and 8-Ks (with press releases) as passages, in that folder's filings/: watchlist_report updates them, search_filings searches them
src/lib/filingText.ts, search.ts splitting a filing into passages by Item, and keyword search (BM25). No imports, as the retrieval eval loads them straight into Node
src/components/functions/*.tsx   one component per function code
src/components/functions/holdingRows.tsx, Totals.tsx the columns and the total that Home and PORT share
src/components/functions/chartLook.ts how every chart looks, in the look in use, and the captions of a chart's panes
src/components/functions/zoneBands.ts what shades a price chart from the prices where the buy zone turns, dca.ts's `buyLevels`
src/components/functions/Table.tsx the table every list of rows uses: sorts by any column (lib/sort.ts, pure) and drops columns as it gets narrower. signals.tsx has its Trend and Buy zone columns, quotes.tsx its price columns
scripts/setup.mjs                `npm run setup`: from a fresh clone to a running copy with the user's own keys
scripts/service.mjs              `npm run service`: serves `main` in the background from Windows sign-in
scripts/brief.mjs                `npm run brief`: the day's brief of the watchlist. The script writes the table from the report, Claude writes what changed (prompt in brief-prompt.json), briefCheck.mjs checks Claude's figures and dates against the report and its quotes against the filings, and `--schedule` sets it up in Task Scheduler
scripts/brief-cloud.mjs          `npm run brief:cloud`: the whole run for a scheduled cloud session: build, serve from an empty data folder with the symbols in `WATCHLIST`, brief, print, clean up
src/lib/briefList.ts             the names of what they own, sent to that session: symbols.txt in the data folder's brief-list/, a clone of a private repository of the user's, pushed when they change. Names only (a test checks). Without the clone it does nothing
evals/                           `npm run eval`: questions for Claude through MCP (cases.mjs, templates.mjs), the brief set (briefCases.mjs), the portfolio set (portfolioCases.mjs) and its made-up portfolio (portfolio/), its prompt (agent-prompt.json), graders, the runner, run comparisons (compare.mjs) and baselines (baseline.mjs, baselines/, BASELINES.md). `npm run eval:retrieval` scores the filing search (retrieval.mjs, retrieval-questions.mjs, the pinned filings in retrieval-filings.json, and the scores to beat in retrieval-baseline.json)
demo/                            the README's demo video in Remotion (copy in features.ts, the Claude chapter in ai.tsx); scripts/demo.mjs shoots its clips
```

## Data sources
| Data | Source | Key |
|---|---|---|
| Quotes, charts, profile, movers, option chains, stock screens, earnings dates (stocks, ETFs, indices, FX, futures) | `yahoo-finance2` | none |
| Quote fallback (US stocks) | Finnhub | `FINNHUB_API_KEY` |
| Live trades (US stocks and funds) | Finnhub websocket, one per server, fanned out over SSE (`/api/stream`) | `FINNHUB_API_KEY` |
| Live trades (`CRYPTO`'s coins) | Coinbase Exchange's public websocket, through the same hub and SSE stream | none |
| Put/call ratio (`THS`'s Market mood) | Cboe's public daily statistics files | none |
| Index members (`VAL`, `MAP`) | Wikipedia's S&P 500 list (API, with a User-Agent naming the app) and Nasdaq's Nasdaq-100 list API | none |
| Financial statements, filings, insider Form 4s | SEC EDGAR (≤10 req/s) | `SEC_USER_AGENT` (required contact header) |
| Macro series, Treasury yield curve | FRED | `FRED_API_KEY` |

## Function codes
Each screen has a code. People see pages and tabs, and can type a code in the search; the code, the MCP tools and `HELP` use them.

`<SYM> GP` chart · `<SYM> DES` description · `<SYM> FA` financials · `<SYM> CF` filings · `<SYM> INS` insiders · `<SYM> DCA` DCA optimizer · `<SYM> DCF` DCF valuation · `<SYM> THS` thesis check · `<SYM> OMON` options chain · `HOME` home · `W [SIGNALS]` watchlist, and mean reversion signals · `PORT` portfolio · `BRIEF` daily brief · `WEI` world indices · `MAP` heatmap · `SECT` sectors · `ROT` sector rotation · `VAL` index valuation · `MOST` movers · `EQS` stock screener · `LAB` playground · `N` / `<SYM> N` news · `FX` currencies · `CRYPTO` crypto · `CMDTY` commodities · `ECO [FRED_ID]` macro · `CURV` yield curve · `SET` settings · `HELP`

## Commands
- `npm run setup`: for a fresh clone. Plain Node, so it runs before `npm ci`: installs if needed, asks for `SEC_USER_AGENT`, `FRED_API_KEY` and `FINNHUB_API_KEY` and checks each with one request, writes `.env.local` (never printing a key), builds, and starts at the first free port from 3000. `node scripts/setup.mjs --no-start` stops after the build
- `npm run dev`: start at http://localhost:3000, or 3001 while the background server holds 3000
- `npm run service install|uninstall|start|stop|restart`: the background server (Windows), see the README's "Keep it running"
- `npm test`: Vitest
- `npm run build` / `npm run lint` / `npm run typecheck` (runs `next typegen` first: route types like `LayoutProps` are generated)
- `npm run check:keys`: after a build, fails if a value from `.env.local` reached the files sent to the browser (`.next/static`, and the prerendered `.html`/`.rsc`/`.body`/`.meta` under `.next/server`)
- CI (`.github/workflows/ci.yml`, GitHub Actions) runs `npm ci`, lint, typecheck, test, build and `check:keys` on every PR and push to `main`, with no secrets: it writes a `.env.local` of fake canary keys before the build. Keep tests and the build off the network (stub `fetch`), so CI never depends on live data
- `npm run eval`: with FinTerminal running, asks Claude Code (headless, signed in, on the subscription, with only the MCP tools) each question in a set and grades the answers against the tools' results from the same run. `--set core` (default, twelve hand-written questions in `evals/cases.mjs`, two of them for `watchlist_report`), or `dev` and `holdout`, generated in `evals/templates.mjs`: tune on `dev` only, and judge on `holdout`, whose symbols or wordings `dev` never has. `--set brief` (`evals/briefCases.mjs`) grades the brief prompt's writing from recorded reports and filing passages in the question, with no tools and no server; after changing `scripts/brief-prompt.json`, run it with `--baseline haiku-brief`. `--set portfolio` (`evals/portfolioCases.mjs`) asks about the made-up portfolio in `evals/portfolio`, and stops if the server has any other, so the user's never reaches a results file: serve it with `FINTERMINAL_DATA` set to a folder holding a copy. `--limit N` runs the same sample each time, and `--repeat N` asks each case N times for a pass rate. Results record the commit, prompt and tools fingerprints, model and date; `npm run eval:compare [a] [b]` puts two runs side by side (scores per category, cases fixed and broken, tool calls, latency). Baselines (`evals/baselines/`, listed in `evals/BASELINES.md`, saved with `npm run eval:baseline -- <results file> <name>`) are the scores to beat: `--baseline <name>` fails a run more than `--margin` (5) points below one. Before merging a change to the MCP tools' descriptions or the eval prompt, run `--set holdout --baseline haiku-holdout`; CI can't, as it needs Claude and live data. `--only <ids>`, `--url http://localhost:3001` for a dev server, `--model` (default `haiku`, which passes every case). Runs go to `evals/results/` (gitignored), named by set. Runs spend subscription usage, so evals are not in CI
- `npm run eval:retrieval`: scores `search_filings`' search on 60 questions over a pinned year of six companies' filings (recall@5 and MRR), with no Claude and no server. The filings download once from EDGAR into `.cache/filings`, so it isn't in CI. Run it after changing `filingText.ts` or `search.ts`: it fails if fewer answers are found than in `evals/retrieval-baseline.json` (`--save` rewrites it, `--questions` lists each place). Tune on AAPL, NVDA and KO only, and judge on the held-out JPM, PFE and WMT. If `filingText.ts` splits filings differently, raise `VERSION` in `filingIndex.ts` so saved ones are read again
- `npm run brief`: with FinTerminal running and a watchlist saved, runs Claude Code headless (as the evals do, `evals/claude.mjs`) to write what changed for the day's brief, `briefs/YYYY-MM-DD.md` in the data folder, between a table and a footer the script writes. It checks Claude's figures and dates against the report and the quotes against the passages `search_filings` gave first (`scripts/briefCheck.mjs`): on a mismatch Claude writes it once more, and a brief still wrong is saved with a warning at the top. `BRIEF_MODEL` (default `haiku`). `npm run brief:schedule HH:MM` (no `--`, which Windows PowerShell drops) registers a weekday Task Scheduler task, which the user runs in their own terminal; `npm run brief:unschedule` removes it. Runs log to `brief.log` in the data folder
- `npm run brief:cloud`: the brief on a machine that keeps nothing, for a scheduled cloud session (its prompt is in the README, "The brief with the PC off"). Needs `WATCHLIST` in the environment, which the user's task fills from their private repository's `symbols.txt` (`src/lib/briefList.ts`): the user's positions, so never in the repo, an issue or a PR. It sets `REBUILD_LAST_DAY=true` on the server it starts (port 3002), which makes `watchlist_report` work out the last weekday's rows again from the closes before that day when none is saved. It runs on the PC too, for testing, in a temporary data folder
- `npm run demo`: builds and serves its own copy at port 3003 from a temporary data folder (a public watchlist, a made-up portfolio and the sample brief), so the user's data never reaches a clip: stop the background server first. It shoots clips of the app (`scripts/demo.mjs`), records a filing search and one Haiku answer through the MCP tools (`demo/public/clips/*.json`), and renders the demo with Remotion (`demo/Demo.tsx`) to `docs/demo.mp4`; the MP4 and clips are not committed. `npm run demo:studio` previews it, `-- --render-only` skips the shoot
- `FAIL_SOURCES=yahoo,sec,fred,finnhub,coinbase,cboe` in `.env.local` forces sources to fail, to try out the panels' failure states
