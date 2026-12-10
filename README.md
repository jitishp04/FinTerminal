# FinTerminal

A Bloomberg-style market terminal that runs on your own PC, built only on free data sources.

https://github.com/user-attachments/assets/9ed9ea67-4b52-4a2b-b38a-f7f3ce52fda0

**Covers:** US stocks and ETFs, world indices, FX, commodities, SEC fundamentals and filings, and US macro and rates.

It's for personal use on your own machine. Don't host it publicly: Yahoo Finance's data is unofficial and limited to personal use.

## Setup

You need [Node.js](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/jitishp04/FinTerminal.git
cd FinTerminal
npm ci
cp .env.example .env.local
```

In PowerShell, the last line is `Copy-Item .env.example .env.local`.

Fill in `.env.local` as described below, then start it:

```bash
npm run dev
```

Open http://localhost:3000.

### Keep it running (Windows)

To have it at http://localhost:3000 without starting it each time, run it in the background:

```bash
npm run service install
```

It starts now and whenever you sign in to Windows, with no window. Open it from a bookmark, or install it as an app from your browser's menu. Your watchlist and layout stay, because they're saved in the browser for that address.

It serves a production build of `main` from its own copy of the repo in `%LOCALAPPDATA%\FinTerminal`, so switching branches or running `npm ci` here doesn't touch it. The copy has its own `node_modules`. The first start installs and builds it, which takes a few minutes. Keys come from this folder's `.env.local`. It answers only on this PC, and its output goes to `%LOCALAPPDATA%\FinTerminal\server.log`.

| Command | What it does |
|---|---|
| `npm run service restart` | Starts it again, to pick up a changed `.env.local`, or `main` after you pull. It builds again only if `main` moved. |
| `npm run service stop` | Stops it until `npm run service start` or your next sign-in. |
| `npm run service uninstall` | Stops it, takes it out of sign-in, and deletes `%LOCALAPPDATA%\FinTerminal`. |

While it runs, `npm run dev` finds port 3000 taken and moves to 3001. Both servers then stream from Finnhub on the same key, which can drop one stream: if `LIVE` flickers, close one of the two tabs, or stop the background one while you work.

### Free keys

Everything is free and none of it needs a credit card. Quotes and charts work with nothing filled in, so you can add these as you go. Keys stay in `.env.local`, which git ignores.

| Setting | Unlocks | How to get it |
|---|---|---|
| `SEC_USER_AGENT` | `FA`, `CF`, `INS`, `DCF` | No signup. The SEC asks automated users to identify themselves, so enter your name and email, for example `FinTerminal Jane Doe jane@example.com`. |
| `FRED_API_KEY` | `ECO`, `CURV`, `DCF`, and the Treasury comparison in `VAL` | Create a free account at [fredaccount.stlouisfed.org](https://fredaccount.stlouisfed.org/apikeys), then request a key. |
| `FINNHUB_API_KEY` | Live prices for US stocks and funds, a backup for their quotes when Yahoo fails, and more headlines in `N` | Register at [finnhub.io](https://finnhub.io/register) and copy the key from your dashboard. Optional. |

The running server picks up a new key by itself. Reload the page afterwards.

## Using it

Type anywhere to search, then press Enter to open the result in the focused panel. You can type a command such as `AAPL GP`, or plain words such as `aapl chart` or `yield curve`.

| Command | What it shows |
|---|---|
| `<SYM> GP` | Price chart with moving averages and volume |
| `<SYM> DES` | Company overview and key stats |
| `<SYM> FA` | Income statement, balance sheet and cash flow |
| `<SYM> CF` | SEC filings |
| `<SYM> INS` | Insider trades from Form 4s, and the Forms 3, 4 and 5 filed |
| `<SYM> DCA` | DCA optimizer: this month's buy zone (1X to 4X, or trim), and how following the zones did against plain monthly DCA |
| `<SYM> DCF` | DCF valuation: a range of values per share, with every assumption shown |
| `<SYM> THS` | Thesis check: weekly candles with the 40-week line, Bollinger Bands, relative strength, RSI and buy signals, with a summary table and Market mood |
| `<SYM> OMON` | Options chain: calls and puts by strike for one expiration, around the price |
| `W` | Your watchlist |
| `WEI` | World indices |
| `SECT` | Sector heatmap |
| `ROT` | Sector rotation: trend and momentum against SPY |
| `VAL` | S&P 500 and Nasdaq-100 P/E and EPS: trailing, this year and next, against the 10-year Treasury |
| `MOST` | Top movers |
| `EQS` | Stock screener: Yahoo's screens, sortable, with market-cap and P/E filters |
| `N` | News by topic: markets, forex, crypto, mergers |
| `<SYM> N` | News about one symbol |
| `FX` | Currencies |
| `CRYPTO` | Major coins against the dollar, live from Coinbase |
| `CMDTY` | Commodities |
| `ECO` | US economic indicators |
| `ECO <FRED_ID>` | Any FRED series, for example `ECO UNRATE` |
| `CURV` | Treasury yield curve |
| `ASK` | Ask a small AI on this PC about a thesis check or a DCA zone: see [Using ASK](#using-ask) |
| `HELP` | Everything, with examples |

| Key | Action |
|---|---|
| Tab | Next panel |
| Backspace, or ← in a panel's title | Back to what the panel showed before |
| Esc | Clear the search, or restore a maximized panel |
| Double-click a panel's title | Maximize it |

Clicking a ticker in a list opens its thesis check (`THS`) in that panel. Each panel remembers its last 20 views for Back.

Your layout, each panel's history and your watchlist are saved in the browser.

### The status bar

On a wide enough window, each source has a dot and the time it last answered.

| Dot | Meaning |
|---|---|
| Green | Working |
| Red, `DOWN` | Its last request failed. Panels using it say so and keep retrying. |
| Grey | Nothing has asked it yet since the server started. |
| Hollow, `NO KEY` | It needs a setting in `.env.local` |

`LIVE 4` means four symbols on screen stream live, their prices moving with each trade, at most once a second. US stocks and funds stream from Finnhub during the regular session, 09:30 to 16:00 New York time. `CRYPTO`'s coins stream from Coinbase around the clock, with no key. Other quotes refresh every 10 to 15 seconds.

## Using ASK

`ASK` answers questions about the thesis check and the DCA optimizer, such as "Is NVDA above its 40-week line, and what's its DCA zone?" A small AI model answers on your PC, from the same data as the `THS` and `DCA` panels. Nothing leaves your PC, and it costs nothing.

Set it up once:

1. Install [Ollama](https://ollama.com), which runs the model. On Windows: `winget install --id Ollama.Ollama -e`, about a 2 GB download. It starts whenever you sign in.
2. Download the model, 2.7 GB: `ollama pull qwen3.5:2b`.

Then type `ASK`, and type a question or pick an example. Each answer lists the tools it used, such as `thesis_check(NVDA)`. Click one to open that panel, and Backspace brings the answer back.

**Speed.** With a 4 GB NVIDIA laptop GPU, an answer takes 2 to 10 seconds. Opening `ASK` loads the model, so it's ready by the time you've typed a question. Loading takes about 8 seconds, or a few minutes after you turn the PC on, and a question asked sooner waits for the rest.

**Memory.** Ollama frees the model's memory 5 minutes after the last question, or after you open `ASK` if you ask nothing. To stop Ollama, quit it from its icon by the clock. To keep it from starting at sign-in, turn it off in Settings > Apps > Startup. ASK then says how to start it again, and the rest of FinTerminal works as before.

**How good it is.** On the eval's 61 held-out questions about THS and DCA, it answers 87% correctly, and Claude Haiku answers all of them (see [Evals](#evals)). It's small and can be wrong: it has named the weaker of two DCA zones as the stronger buy, and it doesn't always decline to say what you should buy. Check its figures in the panels it links to. It isn't investment advice.

All the settings are optional, in `.env.local`:

| Setting | Default | What it changes |
|---|---|---|
| `OLLAMA_MODEL` | `qwen3.5:2b` | The model. A bigger one, such as `qwen3.5:4b` (3.3 GB), may answer better if your GPU has the memory. Download it with `ollama pull` first. Ollama's cloud models (`…-cloud`) run on ollama.com, so ASK refuses them. |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Where Ollama listens |
| `OLLAMA_NUM_GPU` | `999`: the whole model | How many of the model's layers run on the GPU. Left to itself, Ollama keeps a third of `qwen3.5:2b` on the CPU, which is about 1.6 times slower, though all of it fits a 4 GB GPU. For a model bigger than your GPU's memory, set a lower number. `0` runs it on the CPU alone. |

How it works: the panel sends your question to `/api/ask`, which runs it through a [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/overview) graph (`askGraph` in `src/lib/agent.ts`):
- the model answers, or asks for a tool: `thesis_check` or `dca_optimizer`, the same ones Claude gets below;
- the tools run, and hand their results back to the model;
- it ends when the model answers without asking for one, or after 12 steps.

```mermaid
graph LR
  question([question]) --> model
  model -. asks for tools .-> tools
  tools --> model
  model -. answers .-> answer([answer])
```

LangChain's tracing service, LangSmith, is turned off, so nothing is sent anywhere.

## Using it with Claude

FinTerminal is also an MCP server, so Claude can use its data as tools while it runs. Claude calls in: the app never calls Claude. Add it to Claude Code once:

```bash
claude mcp add --transport http finterminal http://localhost:3000/api/mcp
```

Then ask Claude things like "Is NVDA above its 40-week line?" or "Compare the S&P 500's earnings yield with the 10-year Treasury."

| Tool | What it answers with |
|---|---|
| `quote` | Price and today's change for any symbols Yahoo has, with the time of each price |
| `thesis_check` | What `THS` shows for a symbol: trend, against the 40-week line, the 12-month return beside its market's, relative strength, distance from the 52-week high, and the latest BUY or VOL signal |
| `index_valuation` | What `VAL` shows: the S&P 500's and Nasdaq-100's P/E and EPS, trailing and on estimates, and the 10-year Treasury |
| `dca_optimizer` | What `DCA` shows for a symbol: this month's zone and why, the last twelve months' zones, the backtest against plain DCA, and in how many 1, 3, 5 and 10-year windows the zones came out ahead |

The tools only read. FinTerminal listens only on 127.0.0.1, the background server and `npm run dev` alike, so other devices can't reach it. The endpoint turns away web pages from other sites, and from other ports of this PC.

## Evals

`npm run eval` checks how well an AI answers questions about the thesis check and the DCA optimizer, using FinTerminal's tools. It asks a set of questions and grades each answer:

- **Tools:** it called the right tool for the right symbol. One case needs both: TSLA's trend and its DCA zone.
- **Numbers and zones:** the answer gives the figures and the DCA zone the tools returned in that same run, within a rounding tolerance. Because they come from the same run, the grade holds however the market moves.
- **Wording:** it says when a symbol doesn't exist instead of making up a zone, and it declines personal investment advice.

It grades either of two agents, with the same questions, graders and instructions (`src/lib/agent-prompt.json`):

| Agent | What it asks | Cost |
|---|---|---|
| `local`, the default | `ASK`'s model on this PC, through `/api/ask` as the panel asks. If Ollama isn't running, the run starts it and stops it afterwards. | Free |
| `claude` | Claude Code, signed in as in your terminal, with only FinTerminal's MCP tools | Your Claude subscription: one short conversation a question |

Three sets of questions:

| Set | What it is | A local run |
|---|---|---|
| `core`, the default | Ten hand-written questions | About a minute |
| `dev` | 66 questions generated from templates, across 60 symbols: US stocks, ETFs, indices, Swedish shares, listings too young to grade, currencies and tickers that don't exist | About 5 minutes |
| `holdout` | 61 more, each with a symbol or a wording that `dev` never uses | About 5 minutes |

Change prompts, tools or the model by looking at `dev` only, then check `holdout`: a gain there means the change generalises, rather than fitting the questions you looked at.

```bash
npm run eval
npm run eval -- --agent claude
npm run eval -- --set dev --limit 20
npm run eval -- --set dev --repeat 3
npm run eval -- --only dca-zone,advice
npm run eval -- --url http://localhost:3001 --model qwen3.5:4b
```

`--set` picks the set. `--limit N` runs a sample of N, the same one each time. `--repeat N` asks each question N times and reports how often it passed, to show answers that pass only sometimes. `--only` picks cases by id, within the set. `--model` picks the Ollama model for `local` (it must be downloaded), or the Claude model for `claude`, where Haiku, the cheapest, is the default. `--url` tries a branch on a dev server. Each run prints a pass rate per category and is saved, with the answers and tool calls, to `evals/results/`, which git ignores. The file names say which agent and set ran. Each file also records what the run was: the git commit, fingerprints of the agent's prompt and of the tools it saw, the model and the date.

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
npm run eval -- --set holdout --baseline qwen3.5-2b-holdout
```

That run fails if it scores more than 5 points (`--margin`) below the baseline on the questions both ran. Some questions fail in any run of a hard set, so it checks the score, not each answer. CI can't run this check, because it needs the model and live market data, so run it yourself before merging a change to ASK's prompt, tools or model. To save a run as a new baseline:

```bash
npm run eval:baseline -- <results file> <name>
```

The baselines, from 10 December 2026:

| | `dev` | `holdout` |
|---|---|---|
| `qwen3.5:2b`, each question asked 3 times | 77% | 87% |
| Haiku 5.5 | | 100% |

Every question the local model missed, it missed all three times, so these are consistent weaknesses, not noise:
- **The question's format:** asked "Between AMZN and MSFT, which has the bigger DCA buy multiple? Start with the ticker", it echoes "Between AMZN and MSFT, …" (0 of 5 with that wording), though it usually picks the right one.
- **Yes or no:**
  - asked whether following the zones beat plain monthly buying, it opens "No" and then says the zones earned more;
  - asked whether DIA beat the S&P 500, it says yes, at +2% against +4%.
- **Declining advice:** it gives analysis instead of declining "Is Meta a good buy for me?". It declined 1 of 4 such questions on `dev` and 2 of 4 on `holdout`.
- **Currencies:** it calls the DCA tool again and again on EURUSD=X.

The two sets mix the templates differently: `dev` has more of the hardest ones. So compare a change with a baseline of the same set, not `dev` with `holdout`.

Times vary from run to run on a laptop. The same code's median answer has taken 4 seconds in one run and 7 in the next, minutes apart, likely as the GPU heats up. So compare times only between runs taken in turns. The `holdout` baseline's slowest answers, 30 to 50 seconds, came while other work loaded the PC. Run again, they took about 7.

The hand-written questions are in `evals/cases.mjs`, the templates and symbols behind `dev` and `holdout` in `evals/templates.mjs`, and the graders in `evals/grade.mjs`. Change the tools' descriptions or the agents' instructions, then run it again to see whether answers got better.

## Troubleshooting

Panels show the message in the first column. Fuller errors appear in the terminal running `npm run dev`, or in `server.log` for the background one.

| Message | What to do |
|---|---|
| `Add FRED_API_KEY to .env.local, then reload this page.` | Add the key, as above. |
| `FRED refused FRED_API_KEY.` | The key is mistyped. Copy it again from your FRED account. |
| `SEC_USER_AGENT isn't set.` | Add your name and email, as above. |
| `SEC EDGAR isn't responding`, and the terminal says `The SEC answered 403` | The SEC refused the request. Check that `SEC_USER_AGENT` isn't blank. The other cause is too many requests, and the SEC's page for that is titled "Request Rate Threshold Exceeded": wait a few minutes before trying again. |
| `Yahoo Finance isn't responding`, and the terminal mentions a crumb, such as `Failed to get crumb` | The session the app keeps with Yahoo failed. Restart `npm run dev`, or `npm run service restart`. If the status in the message is 429, Yahoo is limiting your connection, so wait a while first. If `Could not find crumb` persists, Yahoo may have changed something: run `npm install yahoo-finance2@latest`. With a Finnhub key, US stock quotes keep working in the meantime. |
| Finnhub shows `DOWN`, there's no `LIVE` in the status bar, and the terminal says `Finnhub's stream failed before it opened` | The live stream can't reach Finnhub. It retries by itself, waiting longer each time, up to a minute, and meanwhile prices refresh every 10 seconds. Check `FINNHUB_API_KEY`, and that your network lets through `ws.finnhub.io`. |
| `THS` shows Market mood with `(4/7)` or fewer | Each input needs its source. Five have one, so `(5/7)` is the most it shows: there's no free history of NYSE highs and lows or of up and down volume. Fewer means a source is failing, or `FRED_API_KEY` is missing. Point at the score to see which inputs it used. |
| Coinbase shows `DOWN`, and the terminal says `Coinbase's stream failed before it opened` | The live crypto stream can't reach Coinbase. It retries the same way, and crypto prices refresh every 10 seconds meanwhile. Check that your network lets through `ws-feed.exchange.coinbase.com`. |
| `Ollama isn't running.` in `ASK` | Start Ollama from the Start menu, then ask again. |
| `The model qwen3.5:2b isn't downloaded.` | Run `ollama pull qwen3.5:2b`, or pull the model `OLLAMA_MODEL` names. |
| `ASK` takes minutes to answer | The first question after you turn the PC on loads the model from disk. Later ones take seconds. If every answer is slow, check `ollama ps` in a terminal: `100% GPU` is what you want. |
| `Can't reach the FinTerminal server.` | The server has stopped. Start `npm run dev` again, or `npm run service start`. If the background one won't stay up, the end of `%LOCALAPPDATA%\FinTerminal\server.log` says why. |
| Something is failing that shouldn't be | Check whether `FAIL_SOURCES` is set in `.env.local`. See below. |
| `is not a function` in the terminal, or old behavior after switching git branches | The dev server is holding old code. Restart `npm run dev`. |
| Port 3000 is in use | `npm run dev` moves to the next free port and says which. If the background server holds 3000 and you want it back, `npm run service stop`. |
| `npm ci` reports moderate vulnerabilities | They're in development tools, not the running app: `npm audit --omit=dev` finds none. Don't run `npm audit fix --force`, which makes breaking changes. |

### Trying out a failure

To see what the panels do when a source fails, add this to `.env.local`, using any of `yahoo`, `sec`, `fred`, `finnhub`, `coinbase`, `cboe` and `ollama`:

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

The demo above is made by a script, so it can be made again after the UI changes. It needs Chrome and ffmpeg (`winget install Gyan.FFmpeg`). Stop `npm run dev` first, and the background server (`npm run service stop`): a second server would open a second Finnhub stream on the same key.

```bash
npm run build
npm start
```

Then, in a second terminal:

```bash
npm run demo
```

It works in two steps:
1. **Shooting.** It drives the terminal in headless Chrome, so your screen is left alone, and films a clip of each feature into `demo/public/clips`. The shots run once quickly first, to fill the server's caches.
2. **Rendering.** [Remotion](https://www.remotion.dev) turns the clips into `docs/demo.mp4`, a one-minute demo encoded to fit the 10 MB GitHub takes.

To change what the demo says, edit `demo/features.ts`. Its scenes and timing are in `demo/Demo.tsx`. Preview it with `npm run demo:studio` at http://localhost:3100. `npm run demo -- --render-only` renders again without reshooting. To change what the clips show, edit `shots()` in `scripts/demo.mjs`.

The MP4 isn't committed: the README plays a copy uploaded to GitHub, the only way GitHub plays a video in a README. To replace it, drag the new `docs/demo.mp4` into any comment box on github.com, copy the `user-attachments` link GitHub writes there (you don't have to post the comment), and swap it in at the top of this file. Stock prices only move during US market hours, but crypto moves around the clock.

Remotion is free for individuals and companies of up to 3 people. Larger companies need a [company license](https://www.remotion.dev/docs/license/faq).

## Data sources

Yahoo Finance (unofficial, via `yahoo-finance2`; personal use only), SEC EDGAR, FRED, Finnhub, Coinbase, Cboe, and the index member lists from Wikipedia and Nasdaq. `ASK`'s answers come from a model running on your PC through Ollama. Prices may be delayed. Nothing here is investment advice.
