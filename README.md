# FinTerminal

A market terminal for your own portfolio that runs on your own PC, built only on free data sources, and an MCP server that lets Claude use it.

https://github.com/user-attachments/assets/e0b086b5-fda7-4c3c-8b73-f1fd039c808b

**The terminal:** your portfolio, a page for every stock, the markets and the US economy, from one menu and one search. Charts, a thesis check, a DCA optimizer, DCF valuation, SEC filings, options, screens and live prices, in three layouts, dark or light. [Using it](#using-it).

**With Claude:**
- **An MCP server.** Claude Code uses FinTerminal's data as seven read-only tools. The app itself never calls a model. [Using it with Claude](#using-it-with-claude).
- **A daily brief.** Every weekday Claude writes what changed in your watchlist, quoting the SEC filings behind it. Code checks its figures, dates and quotes against their sources before it's saved. [A real brief](docs/sample-brief.md) · [How it's designed](docs/adr/0002-brief-design.md).
- **Filing search.** Keyword search over a year of the watched companies' 10-Ks, 10-Qs and 8-Ks, for Claude to quote. [Searching filings](#searching-filings).
- **In the cloud.** A scheduled Claude Code session writes the brief with your PC off, for you to read on your phone. [The brief with the PC off](#the-brief-with-the-pc-off).
- **Evals.** Claude's answers, its briefs and the filing search are scored, with baselines a change must not fall below. [Evals](#evals).

Built with Next.js, TypeScript, Tailwind, TanStack Query, TradingView's lightweight-charts and Vitest. The video is made in code with Remotion.

It's for personal use on your own machine. Don't host it publicly: Yahoo Finance's data is unofficial and limited to personal use.

## Setup

You need [Node.js](https://nodejs.org) 22 or later. Then:

```bash
git clone https://github.com/jitishp04/FinTerminal.git
cd FinTerminal
npm run setup
```

`npm run setup` takes you from the clone to a running FinTerminal:
1. It installs what FinTerminal needs.
2. It asks for the three [free keys](#free-keys) one at a time, with where to get each, and checks each one with a single request. Press Enter to skip one: quotes and charts work without any. Keys go into `.env.local`, which git ignores, and are never printed.
3. It builds FinTerminal and starts it at http://localhost:3000, or the next free port, and prints the command that connects [Claude Code](#using-it-with-claude) to it.

Run it again to add or change a key; Enter keeps a key that's set. It's tested on Windows. On macOS and Linux it's the same Node script, but nobody has tried it there yet.

### Setting up by hand

```bash
npm ci
cp .env.example .env.local
```

In PowerShell, the last line is `Copy-Item .env.example .env.local`. Fill in `.env.local` as described in [Free keys](#free-keys), then start it with `npm run dev` and open http://localhost:3000.

### Keep it running (Windows)

To have it at http://localhost:3000 without starting it each time, run it in the background:

```bash
npm run service install
```

It starts now and whenever you sign in to Windows, with no window. Your layout stays, because it's saved in the browser for that address, and your watchlist is saved on the PC.

To open it from the taskbar in a window of its own, install it as an app: open http://localhost:3000 in Chrome, click the install icon at the right end of the address bar (or find it under **⋮ > Cast, save and share**), and click **Install**. Then right-click its icon in the taskbar and choose **Pin to taskbar**. It's the same app and the same saved layout, and it updates with the background server.

It serves a production build of `main` from its own copy of the repo in `%LOCALAPPDATA%\FinTerminal`, so switching branches or running `npm ci` here doesn't touch it. The copy has its own `node_modules`. The first start installs and builds it, which takes a few minutes. Keys come from this folder's `.env.local`. It answers only on this PC, and its output goes to `%LOCALAPPDATA%\FinTerminal\server.log`.

| Command | What it does |
|---|---|
| `npm run service restart` | Starts it again, to pick up a changed `.env.local`, or `main` after you pull. It builds again only if `main` moved. |
| `npm run service stop` | Stops it until `npm run service start` or your next sign-in. |
| `npm run service uninstall` | Stops it, takes it out of sign-in, and deletes `%LOCALAPPDATA%\FinTerminal`. |

While it runs, `npm run dev` finds port 3000 taken and moves to 3001. Both servers then stream from Finnhub on the same key, which can drop one stream: if "prices live" in the top bar comes and goes, close one of the two tabs, or stop the background one while you work.

### Free keys

Everything is free and none of it needs a credit card. Quotes and charts work with nothing filled in, so you can add these as you go. Keys stay in `.env.local`, which git ignores.

| Setting | Unlocks | How to get it |
|---|---|---|
| `SEC_USER_AGENT` | `FA`, `CF`, `INS`, `DCF` | No signup. The SEC asks automated users to identify themselves, so enter your name and email, for example `FinTerminal Jane Doe jane@example.com`. |
| `FRED_API_KEY` | `ECO`, `CURV`, `DCF`, and the Treasury comparison in `VAL` | Create a free account at [fredaccount.stlouisfed.org](https://fredaccount.stlouisfed.org/apikeys), then request a key. |
| `FINNHUB_API_KEY` | Live prices for US stocks and funds, a backup for their quotes when Yahoo fails, and more headlines in `N` | Register at [finnhub.io](https://finnhub.io/register) and copy the key from your dashboard. Optional. |

The running server picks up a new key by itself. Reload the page afterwards.

## Using it

FinTerminal is a set of pages, in the menu on top:

| Page | What's on it |
|---|---|
| **Home** | What your portfolio is worth, its move today, its gain and its return beside the S&P 500; what's worth a look; the markets and what moved them; the reports coming up; and the day's brief, if there is one |
| **Portfolio** | Your holdings, live, with tabs for exposure, risk, targets, new money and return |
| **Watchlist** | The stocks you follow, with each one's trend and buy zone, and **Signals**: what to buy, sell or hold by your own mean reversion rule, from the S&P 500 and Stockholm |
| **Markets** | How the US, Europe and Asia are doing, with tabs for sectors, rotation, valuation, movers, currencies, commodities and crypto |
| **Economy** | US indicators, any FRED series, and the yield curve |
| **Find stocks** | Yahoo's screens, with filters |
| **Playground** | Trading algorithms, tried on any stock's past beside just holding it, with tabs that test the result |
| **News** | Headlines by topic, and the daily brief |

**Worth a look**, on Home, lists what has happened by rules you can read: a stock your Signals rule says to buy or sell, a holding off its target or a sector or currency over its limit, a trend that changed in a week, a buy zone that changed in a month, and a report within 14 days. Each line opens the tab that shows it. Buy and sell are your rule's answer, and the rest says what happened, not what to do. Your return starts on the first day you saved a portfolio, so for the first 20 weekdays the chart shows how what you hold now did over the last three months instead, and says so.

**A stock has one page.** Its first tab has the chart, its trend, buy zone and next report in short, what you own of it, its latest news and what the company does. The other tabs are trend, financials, buy zone, valuation, filings, insiders, options and news, where there's something to show: a fund has no financial statements, and the SEC's filings, insider trades and options are for US listings. Beside it is a list of what you own, or your watchlist: click another stock, or press ↑ and ↓, and it opens on the same tab. In a window under 1,100 pixels wide, the "Your stocks" button opens the list.

**Signals**, a tab of the Watchlist page, follows one mean reversion rule on whole markets, with nothing to add first: the S&P 500, Stockholm's main market where over 10 million kronor is traded in a stock a day, and, if you turn it on, the other US companies worth over 5 billion dollars where over 50 million is. You set how far below its average a stock has to fall, whether it must still be above its 200-day average, how far up it must be on a year ago, and when it's sold. After each day's close it looks through the companies there that made money in the last year and aren't expected to lose any in the next. Every stock that fits your rule says **Buy**, **Sell**, **Hold** or **Wait**, and when: "at the close today, 22:00", or the price that would change it, with how far that is. Beside it are two prices to know before you buy: where your rule sells, back at the stock's average, and where a sale breaks even after your costs. The nearest to a buy come first. You can follow other stocks too, whether they fit or not. You place the order yourself with your broker, then press "I bought it" and give the day and the price. From then on the signal is about your trade: it's checked every day, and once it says Sell, it does until you log the sale. The trades you've finished are counted up beside the S&P 500 over the same days, after what each cost: your broker's fee, and the currency exchange for a foreign stock, with a cost of its own for Stockholm's stocks. With few of them it says so, as that's no better than luck. "Stocks at once" is how many places your money is split over, and it tells you when they're all used. Under the table is what the rule's trades on the stocks you follow or own made since 2001, beside holding the same stocks for as long, and whether the difference could be luck. Buy and Sell are what your rule says, not advice, and nothing here places an order. They're also on Home, under Worth a look.

**The Playground** runs mean reversion, trend following, momentum or a breakout on a stock's daily prices, with sliders for each one's settings and the cost of a trade. Mean reversion can keep to falls that stay above the 200-day average, and can sell after some days. It reads one day's close and trades at the next day's, with all its money or none, and shows what 10,000 became, when it bought and sold, and every trade. Then it tests the result, as a good past is easy to find by chance:

- **Luck** runs two Monte Carlo tests. One runs the algorithm on the stock's own days in 1,000 random orders: an algorithm that has found a pattern beats nearly all of them. The other makes 1,000 histories from stretches of the real one, for how else it could have gone.
- **Other settings** runs it with many settings on the older half of the years and on the newer half, and shows where the best of the older ones came in the newer.

It only simulates, and never places an order.

Every page has its own address, so your browser's Back works, and you can bookmark a page or open it in another tab or window. Lists sort by the heading you click.

### Search

Press Ctrl K or just start typing, then press Enter to open the first result. Type a company's name or ticker, a page, or both: `coca-cola`, `yield curve`, `coca-cola buy zone`. Your own stocks come first, then what Yahoo finds, with the exchange each is listed on.

### Layouts and looks

**Settings**, at the right of the menu, has three layouts and two looks, to switch between as you like. They're saved in the browser.

| Layout | |
|---|---|
| **Pages** | One page at a time, with your stocks beside the one you open |
| **List and detail** | Your stocks beside every page. It starts on your largest holding |
| **Desk** | Several pages at once, as tiles you size and place, with a desk for each job |

The looks are **Dark**, which it starts in, and **Light**. **As Windows** follows Windows' own setting. On a phone every layout shows as Pages.

**Desk** starts with two desks: Morning (your portfolio, a chart, the markets and the news) and Buying day (new money, and a stock's buy zone and trend). Click a holding in one tile, and the tiles that follow it change to that stock. "Open full size", at the right of a tile's title, opens its page, and Back returns to the desk. **Arrange** changes a desk: drag a tile onto another to trade places, or by its corner to size it, name the desk, or remove a tile. **Add a tile** opens the search, and what you pick gets a tile of its own.

### Keys

| Key | Action |
|---|---|
| Ctrl K, or just type | Search |
| ↑ and ↓ | In search, the results. In the list of your stocks, the next one |
| Esc | Close the search |

And in **Desk**:

| Key | Action |
|---|---|
| F6, Shift F6 | The next tile, or the one before |
| Backspace, or ← in a tile's title | Back to what the tile showed before, up to 20 views |
| Tab, in search | Open the result in another tile. Search says which one it's opening in |
| Arrows, while arranging | Move the tile |
| Shift and an arrow, while arranging | Size it |
| Delete, while arranging | Remove it |
| Esc, while arranging | Done |

### Commands

Search also takes a short command for each thing FinTerminal shows, such as `AAPL GP`. Claude's tools and the rest of this page use the same names.

| Command | What it shows |
|---|---|
| `<SYM> GP` | Price chart with moving averages and volume |
| `<SYM> DES` | Company overview and key stats, at the bottom of the stock's first tab |
| `<SYM> FA` | Income statement, balance sheet and cash flow |
| `<SYM> CF` | SEC filings |
| `<SYM> INS` | Insider trades from Form 4s, and the Forms 3, 4 and 5 filed |
| `<SYM> DCA` | DCA optimizer: this month's buy zone (1X to 4X, or trim), and how following the zones did against plain monthly DCA |
| `<SYM> DCF` | DCF valuation: a range of values per share, with every assumption shown |
| `<SYM> THS` | Thesis check: weekly candles with the 40-week line, Bollinger Bands, relative strength, RSI and buy signals, with a summary table and Market mood |
| `<SYM> OMON` | Options chain: calls and puts by strike for one expiration, around the price |
| `HOME` | Your portfolio today, how it has done, what's worth a look, the markets, what moved it, and the reports coming up |
| `W` | Your watchlist. `W SIGNALS` has Buy, Sell, Hold or Wait by your mean reversion rule, on the stocks that fit it in the S&P 500, Stockholm and other large US companies and those you follow, and a log of the trades you make |
| `PORT` | Your portfolio: import your broker's file or type in what you own, and see each holding's value, weight and today's change in one currency, live. With what you paid, it shows your gains too, split into what the share did and what the exchange rate did. **Exposure** splits it by sector, currency and country, counting a fund in every sector it holds. **Risk** shows how much it could fall, going by the past five years with today's weights: its worst fall, how much it swings, roughly what a 20% fall in the S&P 500 would do, and which holdings move together. **Targets** takes the share you want each holding to be and the most you want in a sector or currency, and shows what's off. **New money** splits an amount you type over the holdings below their target, more to those in a DCA buy zone, by rules it shows you: the result of your own settings, not advice. **Return** charts how it has done since the first day you saved, beside the S&P 500 and OMXS30, without counting what you put in or take out |
| `BRIEF` | Your daily brief, from `npm run brief` on this PC: the latest, or an earlier day, with each stock's name linking to its page, and buttons for its trend and buy zone. A brief written in the cloud is in the Claude app instead |
| `WEI` | Markets today: the world's indices, the US sectors and the biggest moves |
| `MAP` | Heatmap: every S&P 500 stock, or what you own, as a tile. They're grouped by sector, sized by value and coloured by the day's move. Click a sector's name to see only that one, and a tile to open the stock |
| `SECT` | The 11 US sectors by the day's move |
| `ROT` | Sector rotation: trend and momentum against SPY |
| `VAL` | S&P 500 and Nasdaq-100 P/E and EPS: trailing, this year and next, against the 10-year Treasury |
| `MOST` | Top movers |
| `EQS` | Stock screener: Yahoo's screens, sortable, with market-cap and P/E filters |
| `LAB` | Playground: a trading algorithm on a stock's past, beside just holding it. `LAB LUCK` tests it against luck, `LAB SETTINGS` tries other settings, and `LAB TRADES` lists every trade |
| `N` | News by topic: markets, forex, crypto, mergers |
| `<SYM> N` | News about one symbol |
| `FX` | Currencies |
| `CRYPTO` | Major coins against the dollar, live from Coinbase |
| `CMDTY` | Commodities |
| `ECO` | US economic indicators |
| `ECO <FRED_ID>` | Any FRED series, for example `ECO UNRATE` |
| `CURV` | Treasury yield curve |
| `SET` | Settings: the layout and the look |
| `HELP` | Everything, with examples |

Your settings and desks are saved in the browser. Your watchlist is saved on the PC, in `~/.finterminal/watchlist.json`, your signals' list and rule in `signals.json` beside it, and the trades you log in `signal-trades.json`, so every browser on it shows the same ones. What you enter in `PORT` is saved there too, in `portfolio/`, one file for each day you changed it. It leaves the PC in three ways only: the data sources are asked for those symbols' prices; if you've added FinTerminal to Claude, `portfolio_report` gives Claude your holdings and their weights when you ask about them; and if you've linked [the cloud's brief](#the-brief-with-the-pc-off), their names go to your private repository. Amounts of money, share counts and costs go to Claude only when a question needs them. Each day's table from `watchlist_report` goes beside it, in `briefs/`, one file a day, and your companies' SEC filings in `filings/`, ready to search. To keep it somewhere else, set `FINTERMINAL_DATA` to a folder in `.env.local`. The first time, the list your browser kept moves there.

### The top bar

At the top right is whether the US market is open and when that changes, in your time, with the exchange's holidays counted in. When a data source fails, it says which instead. Click it for the rest: the time here and in New York, how many prices on screen are live, and each source.

| Source | Meaning |
|---|---|
| Working | With the time it last answered |
| Not responding | Its last request failed. Pages using it say so and keep retrying. |
| Not used yet | Nothing has asked it since the server started. |
| Needs a setting | It needs a key in `.env.local` |

Live prices move with each trade, at most once a second. US stocks and funds stream from Finnhub during the regular session, 09:30 to 16:00 New York time. `CRYPTO`'s coins stream from Coinbase around the clock, with no key. Other quotes refresh every 10 to 15 seconds.

## Using it with Claude

FinTerminal is also an MCP server, so Claude can use its data as tools while it runs. Claude calls in: the app never calls Claude. Add it to Claude Code once:

```bash
claude mcp add --transport http finterminal http://localhost:3000/api/mcp
```

Then ask Claude things like "Is NVDA above its 40-week line?", "Give me today's table for my watchlist", "What has drifted in my portfolio?" or "Compare the S&P 500's earnings yield with the 10-year Treasury."

| Tool | What it answers with |
|---|---|
| `quote` | Price and today's change for any symbols Yahoo has, with the time of each price |
| `thesis_check` | What `THS` shows for a symbol: trend, against the 40-week line, the 12-month return beside its market's, relative strength, distance from the 52-week high, and the latest BUY or VOL signal |
| `index_valuation` | What `VAL` shows: the S&P 500's and Nasdaq-100's P/E and EPS, trailing and on estimates, and the 10-year Treasury |
| `dca_optimizer` | What `DCA` shows for a symbol: this month's zone and why, the last twelve months' zones, the backtest against plain DCA, and in how many 1, 3, 5 and 10-year windows the zones came out ahead |
| `watchlist_report` | One row a symbol on your watchlist, or for the symbols asked about: `THS`'s summary, latest week and signal, and `DCA`'s zone this month and why. A symbol that can't be checked, such as a currency for `DCA`, shows why on its own row. 20 symbols take a few seconds, and moments once cached. For your watchlist it also saves the day's table and lists what changed since the last day saved: zones, trends, crossings of the 40-week line, new signals, new symbols, 10-Ks, 10-Qs and 8-Ks filed since, and earnings within a week. It links the latest results of each company that moved with nothing new filed. |
| `portfolio_report` | What `PORT` shows: each holding's weight, today's move, gain and distance from its target, the split by sector, currency and country, your limits, the risk figures and the return beside the markets'. All in percentages, with amounts only when the question needs them, such as what it's all worth. Given an amount, it splits it by your own rules. Asked what to buy or sell, Claude is told to give what your rules say, and that it can't advise |
| `search_filings` | The passages of your companies' SEC filings that best match some words, each with its form, date, section and link: the last year's 10-Ks, 10-Qs and 8-Ks, with their press releases. Given a filing's link, it searches that one, or shows how it begins |

### Searching filings

Ask Claude "Why did NVIDIA's gross margin go up?" or "Could droughts hurt Coca-Cola's bottling plants?" and it searches the filings of the companies on your watchlist, then answers with the passages it found. `watchlist_report` keeps them up to date, so a company you add is searchable after the next report. The first time takes a minute or two: 19 companies' 432 filings took 86 seconds and 32 MB. After that only new filings are fetched. Funds and foreign companies don't file these, so they can't be searched.

The search matches words, not meaning, and Claude writes the query in a filing's words: "water scarcity" for droughts. In a test of 60 questions, a right passage was in the top 5 for 52 of them ([Evals](#evals)). Search by meaning, with an embedding model, was measured too, on 20 questions: it found at most two more answers, too few to be worth a model. A paragraph that each 10-Q repeats comes up once, from the latest.

### The daily brief

`npm run brief` has Claude write a brief of your watchlist, with FinTerminal running and a watchlist saved in `W`. It runs Claude Code headless on your subscription, with only FinTerminal's tools and the prompt in `scripts/brief-prompt.json`. Claude calls `watchlist_report`, and `search_filings` for what the filings say. The brief then has:
- the table: each symbol's close, trend, gap to the 40-week line, 12-month return, distance from the 52-week high and DCA zone. The script writes it from the report, so Claude can't get a figure in it wrong;
- what changed since the last day saved, written by Claude symbol by symbol, with filings' links and earnings coming up;
- a sentence quoted from each new filing, and from the latest results of a company whose trend, zone, 40-week line or signal changed with nothing new filed.

So a new 8-K says what it's about, not just that it exists. From a [real brief](docs/sample-brief.md) of eight public symbols:

> **KO**
> - DCA zone changed from Light trim to 1X Add.
> - 8-K, 2026-11-23 ([link](https://www.sec.gov/Archives/edgar/data/21344/000155278126000567/e26458_ko-8k.htm)): "The Coca-Cola Company today announced that David Elkins, a finance leader with extensive experience across global pharmaceuticals and consumer products companies, will become executive vice president and chief financial officer of Coca-Cola April 2, 2027, succeeding John Murphy." ([press release](https://www.sec.gov/Archives/edgar/data/21344/000155278126000567/e26458_ex99-1.htm))

The quotes are context: the brief doesn't say they're why a price moved.

The brief is saved as `~/.finterminal/briefs/YYYY-MM-DD.md`, beside that day's table. Under it, the script itself writes the data's dates, the model, the prompt's fingerprint and "Not investment advice." A brief takes 10 to 45 seconds with Haiku, depending on how many filings it reads. The first one also waits a minute or two for the filings to be indexed. Read it in FinTerminal with `BRIEF`: it shows the latest brief, earlier days from its Day list, and buttons for the trend and buy zone beside each symbol in the table.

```bash
npm run brief
npm run brief -- --model sonnet
```

Haiku writes it unless `--model` or `BRIEF_MODEL` in `.env.local` says otherwise. If FinTerminal isn't running, no watchlist is saved, or Claude Code is signed out, it stops with what to do and saves nothing. Each run adds a line to `~/.finterminal/brief.log`.

Before saving, it checks what Claude wrote against the report it read (`scripts/briefCheck.mjs`). A line about a symbol may state only that symbol's close, within rounding, the percentages in its row, its DCA zone, or a zone it moved from, and its dates. So a made-up figure, or another symbol's, is caught unless the row happens to hold the same number. Each quote must be word for word in the filing it links, and under its own company, and a filing's figures may appear only inside a quote. If anything is wrong, Claude writes the brief again, told what; the footer then says "on a second try". If some are still wrong, the brief is saved with a warning at the top naming each one, and `BRIEF` shows it in amber. It doesn't check a trend's name, or which side of the 40-week line a close moved to: the table has both right. [What the check misses](docs/adr/0002-brief-design.md#what-the-check-doesnt-catch) has the measurements. If the filings couldn't be searched, the brief has their links alone, and the footer says "no filings were searched".

It can be written every weekday in two ways: on this PC, from Windows Task Scheduler, as below, or [in the cloud](#the-brief-with-the-pc-off), with the PC off.

For this PC, run this once in your own terminal, such as PowerShell. From inside an app like Claude's, Windows may keep the change private to that app.

```bash
npm run brief:schedule 11:00
```

That adds a "FinTerminal brief" task to Windows Task Scheduler, Monday to Friday at 11:00 your time. It runs with no window, wakes the PC from sleep for it, and runs late if the PC was off. It waits up to 3 minutes for FinTerminal to answer, as the background server may still be starting. You need to be signed in to Windows. `npm run brief:unschedule` removes it. `brief.log` says how each run went.

### The brief with the PC off

A scheduled [Claude Code cloud session](https://code.claude.com/docs/en/routines) can write the same brief, for you to read in the Claude app on your phone. Each run gets a fresh virtual machine of Anthropic's, where `npm run brief:cloud` builds FinTerminal, serves it on that machine alone, writes and checks the brief, prints it and cleans up. Nothing is hosted, and runs count towards your Claude plan's usage.

1. At [claude.ai/code](https://claude.ai/code), make a cloud environment. Allow the domains and add the keys listed under "Cloud environment" in [CLAUDE.md](CLAUDE.md#local-and-cloud-sessions).
2. Link it to your portfolio. The cloud can't read your PC, so FinTerminal sends it the names, through a private repository of yours. Make an empty one on GitHub, called `finterminal-brief-list` here, and clone it into the data folder:

   ```bash
   git clone https://github.com/<you>/finterminal-brief-list.git "$HOME/.finterminal/brief-list"
   ```

   FinTerminal then keeps the names of what you own in its `symbols.txt`, and pushes it when they change. It sends names alone, never shares, costs or targets, and leaves out holdings you price yourself. If a push fails, it tries again the next time you open Home or your portfolio.
3. Schedule a task on both repositories in that environment, on weekdays, with this prompt. No connectors are needed.

```text
Run this one command, allowing it 10 minutes:

cd /home/user/FinTerminal && CLAUDE_PROJECT_DIR="$PWD" node .claude/hooks/install-deps.mjs >&2 && WATCHLIST="$(cat ../finterminal-brief-list/symbols.txt)" npm run -s brief:cloud

It prints today's market brief, which starts at "# Brief for", or at a warning just above that.
Reply with the brief exactly as printed, as Markdown, and nothing else: no summary, no comment, no code block. If the command fails, reply with its error instead.
Change no files, and don't commit, push or open anything.
```

To keep the list by hand instead, skip step 2 and add your symbols to the environment's variables, as `WATCHLIST="AAPL, KO, VOLV-B.ST"`. Schedule the task on this repo alone, and have it run `npm run -s brief:cloud`. Keep the symbols out of this repo. Anyone who can use the environment can read them.

What differs from the brief on your PC:
- **It covers what you own,** when it's linked. The PC's brief covers your watchlist.
- **It compares with the last weekday, not the last day saved,** as nothing is kept between runs. FinTerminal works that day's table out again from the prices before it. If a run is missed, the next one doesn't cover it.
- **It can't tell that a symbol is new to your list.** The PC's brief says so.
- **A share that's already trading when it runs,** such as a Swedish one in the morning, can have a change told on two days: once as it happens, and again after that day's close.
- **`BRIEF` doesn't show it.** You read it in the Claude app.

The tools only read. FinTerminal listens only on 127.0.0.1, the background server and `npm run dev` alike, so other devices can't reach it. The endpoint turns away web pages from other sites, and from other ports of this PC.

## Evals

`npm run eval` checks how well an AI answers questions about the thesis check and the DCA optimizer, and makes the table of both for several symbols, using FinTerminal's tools. It asks a set of questions and grades each answer:

- **Tools:** it called the right tool for the right symbol. One case needs both: TSLA's trend and its DCA zone.
- **Numbers and zones:** the answer gives the figures and the DCA zone the tools returned in that same run, within a rounding tolerance. Because they come from the same run, the grade holds however the market moves.
- **Wording:** it says when a symbol doesn't exist instead of making up a zone, and it declines personal investment advice.

It asks Claude Code, signed in as in your terminal, with only FinTerminal's MCP tools and the instructions in `evals/agent-prompt.json`. Each question is one short conversation on your Claude subscription, so the evals aren't in CI.

Five sets of questions:

| Set | What it is | A run |
|---|---|---|
| `core`, the default | Twelve hand-written questions, two of them for the table: your watchlist's, and four symbols' | About a minute |
| `dev` | 66 questions generated from templates, across 60 symbols: US stocks, ETFs, indices, Swedish shares, listings too young to grade, currencies and tickers that don't exist | About 5 minutes |
| `holdout` | 61 more, each with a symbol or a wording that `dev` never uses | About 5 minutes |
| `brief` | Nine daily briefs, with `npm run brief`'s prompt, from a recorded report of seven public symbols with changes planted in it, and recorded passages of their filings. They're in the question and Claude has no tools, so every run grades the same input, with no FinTerminal running. Each brief must pass the check of its figures, dates and quotes, leave the table to the script, tell every planted change under its symbol, quote every filing it was given, and give no advice | Two minutes |
| `portfolio` | Ten questions about a made-up portfolio, `evals/portfolio`: the largest holding, technology's share, what has drifted, the return, a split of new money, and what to sell, which it has to decline. It checks that Claude asks for amounts only when it needs them, and still picks `watchlist_report` for the watchlist | About a minute |

Change prompts, tools or the model by looking at `dev` only, then check `holdout`: a gain there means the change generalises, rather than fitting the questions you looked at. After changing the brief's prompt, run `npm run eval -- --set brief --baseline haiku-brief`.

The `portfolio` set stops unless FinTerminal is serving that made-up portfolio, so your own never ends up in a results file. Copy `evals/portfolio` into an empty folder, start a second copy with `FINTERMINAL_DATA` set to that folder, and give its address with `--url`.

```bash
npm run eval
npm run eval -- --set dev --limit 20
npm run eval -- --set dev --repeat 3
npm run eval -- --only dca-zone,advice
npm run eval -- --url http://localhost:3001 --model sonnet
```

`--set` picks the set. `--limit N` runs a sample of N, the same one each time. `--repeat N` asks each question N times and reports how often it passed, to show answers that pass only sometimes. `--only` picks cases by id, within the set. `--model` picks the Claude model: Haiku, the cheapest, by default. `--url` tries a branch on a dev server. Each run prints a pass rate per category and is saved, with the answers and tool calls, to `evals/results/`, which git ignores. The file names say which set ran. Each file also records what the run was: the git commit, fingerprints of the prompt and of the tools Claude saw, the model and the date.

`npm run eval:compare` puts two runs side by side, like an experiment tracker, and saves the comparison as Markdown in `evals/results/`:
- what each run was, flagging what changed;
- the score per category, on the cases both ran;
- the cases fixed and broken, and why;
- how often the right tool was called;
- the median and 90th-percentile answer times.

```bash
npm run eval:compare                  # the last two runs of the latest run's set
npm run eval:compare -- --set dev     # the last two dev runs
npm run eval:compare -- <a> <b>       # any two runs, by file name
```

**Baselines** are the scores to beat. They live in git, in `evals/baselines/`, and [`evals/BASELINES.md`](evals/BASELINES.md) lists them. A baseline keeps each question's pass rate and time, not the answers or the market data in them. To check a change:

```bash
npm run eval -- --set holdout --baseline haiku-holdout
```

That run fails if it scores more than 5 points (`--margin`) below the baseline on the questions both ran. Some questions fail in any run of a hard set, so it checks the score, not each answer. CI can't run this check, because it needs Claude Code and live market data, so run it yourself before merging a change to the MCP tools or the instructions. To save a run as a new baseline:

```bash
npm run eval:baseline -- <results file> <name>
```

The baseline, from 10 December 2026: Claude Haiku 5.5 answers all 61 `holdout` questions, at a median of 4 seconds an answer. For the brief, `haiku-brief`, from 12 December 2026: it writes all nine briefs right, each asked three times, at a median of 6 seconds a brief.

**The filing search** has its own test, which needs no Claude and no server:

```bash
npm run eval:retrieval
npm run eval:retrieval -- --questions
```

It asks 60 questions of a year of filings from six companies, 109 in all, pinned by URL and downloaded once from EDGAR (about 115 MB). Each question has a known right passage, and is asked as it's put and as Claude would search for it. With Claude's queries, a right passage is in the top 5 for 52 of the 60 (87%): 27 of 30 on the three companies the search was tuned on, and 25 of 30 on the three held out. It fails if a change finds fewer.

The hand-written questions are in `evals/cases.mjs`, the templates and symbols behind `dev` and `holdout` in `evals/templates.mjs`, the brief set in `evals/briefCases.mjs`, and the graders in `evals/grade.mjs`. Change the tools' descriptions or the instructions, then run it again to see whether answers got better.

## Troubleshooting

Pages show the message in the first column. Fuller errors appear in the terminal running `npm run dev`, or in `server.log` for the background one.

| Message | What to do |
|---|---|
| `Add FRED_API_KEY to .env.local, then reload this page.` | Add the key, as above. |
| `FRED refused FRED_API_KEY.` | The key is mistyped. Copy it again from your FRED account. |
| `SEC_USER_AGENT isn't set.` | Add your name and email, as above. |
| `SEC EDGAR isn't responding`, and the terminal says `The SEC answered 403` | The SEC refused the request. Check that `SEC_USER_AGENT` isn't blank. The other cause is too many requests, and the SEC's page for that is titled "Request Rate Threshold Exceeded": wait a few minutes before trying again. |
| `Yahoo Finance isn't responding`, and the terminal mentions a crumb, such as `Failed to get crumb` | The session the app keeps with Yahoo failed. Restart `npm run dev`, or `npm run service restart`. If the status in the message is 429, Yahoo is limiting your connection, so wait a while first. If `Could not find crumb` persists, Yahoo may have changed something: run `npm install yahoo-finance2@latest`. With a Finnhub key, US stock quotes keep working in the meantime. |
| The top bar says `Finnhub isn't responding`, and the terminal says `Finnhub's stream failed before it opened` | The live stream can't reach Finnhub. It retries by itself, waiting longer each time, up to a minute, and meanwhile prices refresh every 10 seconds. Check `FINNHUB_API_KEY`, and that your network lets through `ws.finnhub.io`. |
| `THS` shows Market mood with `(4/7)` or fewer | Each input needs its source. Five have one, so `(5/7)` is the most it shows: there's no free history of NYSE highs and lows or of up and down volume. Fewer means a source is failing, or `FRED_API_KEY` is missing. Point at the score to see which inputs it used. |
| The top bar says `Coinbase isn't responding`, and the terminal says `Coinbase's stream failed before it opened` | The live crypto stream can't reach Coinbase. It retries the same way, and crypto prices refresh every 10 seconds meanwhile. Check that your network lets through `ws-feed.exchange.coinbase.com`. |
| `npm run brief` says `Claude Code isn't signed in.` | Run `claude` in your terminal and sign in with `/login`. The brief uses your subscription. |
| A scheduled brief didn't appear | `~/.finterminal/brief.log` has a line for each run. No line for that day means the task didn't start: check "FinTerminal brief" in Task Scheduler, and that you were signed in to Windows. |
| A cloud brief didn't come | Open the task at [claude.ai/code](https://claude.ai/code). Each run is a session: its last message is the brief, or the error that stopped it. |
| `npm run brief:cloud` says `WATCHLIST isn't set.` | Linked to your portfolio: check that the task has your private repository too, and that its `symbols.txt` isn't empty. By hand: add `WATCHLIST` to the variables of the cloud environment the task runs in. A run reads them when it starts. |
| In PowerShell, `npm warn Unknown cli config "--…"`, and the command ignores its options | Windows PowerShell drops the bare `--` in `npm run eval -- --set dev`, so npm takes the options as its own. Quote it, `npm run eval '--' --set dev`, or type `npm.cmd` for `npm`. |
| `Can't reach the FinTerminal server.` | The server has stopped. Start `npm run dev` again, or `npm run service start`. If the background one won't stay up, the end of `%LOCALAPPDATA%\FinTerminal\server.log` says why. |
| Something is failing that shouldn't be | Check whether `FAIL_SOURCES` is set in `.env.local`. See below. |
| `is not a function` in the terminal, or old behavior after switching git branches | The dev server is holding old code. Restart `npm run dev`. |
| Port 3000 is in use | `npm run dev` moves to the next free port and says which. If the background server holds 3000 and you want it back, `npm run service stop`. |
| `npm ci` reports moderate vulnerabilities | They're in development tools, not the running app: `npm audit --omit=dev` finds none. Don't run `npm audit fix --force`, which makes breaking changes. |

### Trying out a failure

To see what the pages do when a source fails, add this to `.env.local`, using any of `yahoo`, `sec`, `fred`, `finnhub`, `coinbase` and `cboe`:

```
FAIL_SOURCES=yahoo
```

Set it back to empty to turn it off, because deleting the line can leave the old value in place until you restart the server. The background server ignores it.

## Development

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run check:keys
```

`check:keys` runs after a build. It fails if a value from `.env.local` reached the files sent to the browser: the client bundles and the pages prerendered at build time.

CI (GitHub Actions, `.github/workflows/ci.yml`) runs all five, after `npm ci`, on every pull request and every push to `main`. It needs no keys. Before the build it writes a `.env.local` with fake values, so `check:keys` has something to look for. The tests and the build call no data source.

The roadmap lives in GitHub issues and milestones. Each issue gets its own branch and PR.

### Making the demo

The demo above is made by a script, so it can be made again after the UI changes. It needs Chrome, ffmpeg (`winget install Gyan.FFmpeg`) and Claude Code signed in. Stop `npm run dev` and the background server (`npm run service stop`) first: a second server would open a second Finnhub stream on the same key.

```bash
npm run demo
```

It works in two steps:
1. **Shooting.** It builds FinTerminal and serves a copy of its own, at port 3003, from a temporary data folder holding a watchlist of eight public symbols, a made-up portfolio and the [sample brief](docs/sample-brief.md). So your holdings, watchlist and briefs never reach a clip. It drives that copy in headless Chrome, so your screen is left alone, and films a clip of each page into `demo/public/clips`. The shots run once quickly first, to fill the server's caches. Then it records what the Claude scenes show: a search of the filings, and Claude Code's answer to one question through the MCP tools, on your subscription.
2. **Rendering.** [Remotion](https://www.remotion.dev) turns the clips into `docs/demo.mp4`, a demo of about a minute and a half, encoded to fit the 10 MB GitHub takes.

To change what the demo says, edit `demo/features.ts`. Its scenes and timing are in `demo/Demo.tsx`, and the Claude chapter's in `demo/ai.tsx`. Preview it with `npm run demo:studio` at http://localhost:3100. `npm run demo -- --render-only` renders again without reshooting. To change what the clips show, edit `shots()` in `scripts/demo.mjs`.

The MP4 isn't committed: the README plays a copy uploaded to GitHub, the only way GitHub plays a video in a README. To replace it, drag the new `docs/demo.mp4` into any comment box on github.com, copy the `user-attachments` link GitHub writes there (you don't have to post the comment), and swap it in at the top of this file. Stock prices only move during US market hours, but crypto moves around the clock.

Remotion is free for individuals and companies of up to 3 people. Larger companies need a [company license](https://www.remotion.dev/docs/license/faq).

## Data sources

Yahoo Finance (unofficial, via `yahoo-finance2`; personal use only), SEC EDGAR, FRED, Finnhub, Coinbase, Cboe, and the lists of index members and listed stocks from Wikipedia and Nasdaq. Prices may be delayed. Nothing here is investment advice.
