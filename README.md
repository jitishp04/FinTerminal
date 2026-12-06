# FinTerminal

A Bloomberg-style market terminal that runs on your own PC, built only on free data sources.

![From FinTerminal's promo: price charts, the thesis check and DCA buy zones, each beside its headline](docs/promo.gif)

The full one-minute promo:

https://github.com/user-attachments/assets/83ba7b4a-5bfd-4a05-aa82-19bf9d3d610d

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

## Troubleshooting

Panels show the message in the first column. Fuller errors appear in the terminal running `npm run dev`.

| Message | What to do |
|---|---|
| `Add FRED_API_KEY to .env.local, then reload this page.` | Add the key, as above. |
| `FRED refused FRED_API_KEY.` | The key is mistyped. Copy it again from your FRED account. |
| `SEC_USER_AGENT isn't set.` | Add your name and email, as above. |
| `SEC EDGAR isn't responding`, and the terminal says `The SEC answered 403` | The SEC refused the request. Check that `SEC_USER_AGENT` isn't blank. The other cause is too many requests, and the SEC's page for that is titled "Request Rate Threshold Exceeded": wait a few minutes before trying again. |
| `Yahoo Finance isn't responding`, and the terminal mentions a crumb, such as `Failed to get crumb` | The session the app keeps with Yahoo failed. Restart `npm run dev`. If the status in the message is 429, Yahoo is limiting your connection, so wait a while first. If `Could not find crumb` persists, Yahoo may have changed something: run `npm install yahoo-finance2@latest`. With a Finnhub key, US stock quotes keep working in the meantime. |
| Finnhub shows `DOWN`, there's no `LIVE` in the status bar, and the terminal says `Finnhub's stream failed before it opened` | The live stream can't reach Finnhub. It retries by itself, waiting longer each time, up to a minute, and meanwhile prices refresh every 10 seconds. Check `FINNHUB_API_KEY`, and that your network lets through `ws.finnhub.io`. |
| `THS` shows Market mood with `(4/7)` or fewer | Each input needs its source. Five have one, so `(5/7)` is the most it shows: there's no free history of NYSE highs and lows or of up and down volume. Fewer means a source is failing, or `FRED_API_KEY` is missing. Point at the score to see which inputs it used. |
| Coinbase shows `DOWN`, and the terminal says `Coinbase's stream failed before it opened` | The live crypto stream can't reach Coinbase. It retries the same way, and crypto prices refresh every 10 seconds meanwhile. Check that your network lets through `ws-feed.exchange.coinbase.com`. |
| `Can't reach the FinTerminal server.` | `npm run dev` has stopped. Start it again. |
| Something is failing that shouldn't be | Check whether `FAIL_SOURCES` is set in `.env.local`. See below. |
| `is not a function` in the terminal, or old behavior after switching git branches | The dev server is holding old code. Restart `npm run dev`. |
| Port 3000 is in use | `npm run dev -- -p 3001` |
| `npm ci` reports moderate vulnerabilities | They're in development tools, not the running app: `npm audit --omit=dev` finds none. Don't run `npm audit fix --force`, which makes breaking changes. |

### Trying out a failure

To see what the panels do when a source fails, add this to `.env.local`, using any of `yahoo`, `sec`, `fred`, `finnhub`, `coinbase` and `cboe`:

```
FAIL_SOURCES=yahoo
```

Set it back to empty to turn it off, because deleting the line can leave the old value in place until you restart the server.

## Development

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run check:keys
```

`check:keys` runs after a build. It fails if a value from `.env.local` reached the files sent to the browser.

The roadmap lives in GitHub issues and milestones. Each issue gets its own branch and PR.

### Making the promo

The promo above is made by a script, so it can be made again after the UI changes. It needs Chrome and ffmpeg (`winget install Gyan.FFmpeg`). Stop `npm run dev` first: a second server would open a second Finnhub stream on the same key.

```bash
npm run build
npm start
```

Then, in a second terminal:

```bash
npm run promo
```

It works in two steps:
1. **Shooting.** It drives the terminal in headless Chrome, so your screen is left alone, and films a clip of each feature into `promo/public/clips`. The shots run once quickly first, to fill the server's caches.
2. **Rendering.** [Remotion](https://www.remotion.dev) turns the clips into `docs/promo.mp4`, a one-minute promo encoded to fit the 10 MB GitHub takes. `docs/promo.gif` is its first three features.

To change what the promo says, edit `promo/features.ts`. Its scenes and timing are in `promo/Promo.tsx`. Preview it with `npm run promo:studio` at http://localhost:3100. `npm run promo -- --render-only` renders again without reshooting. To change what the clips show, edit `shots()` in `scripts/promo.mjs`.

The MP4 isn't committed: the README plays a copy uploaded to GitHub, the only way GitHub plays a video in a README. To replace it, drag the new `docs/promo.mp4` into any comment box on github.com, copy the `user-attachments` link GitHub writes there (you don't have to post the comment), and swap it in at the top of this file. Stock prices only move during US market hours, but crypto moves around the clock.

Remotion is free for individuals and companies of up to 3 people. Larger companies need a [company license](https://www.remotion.dev/docs/license/faq).

## Data sources

Yahoo Finance (unofficial, via `yahoo-finance2`; personal use only), SEC EDGAR, FRED, Finnhub, Coinbase, Cboe, and the index member lists from Wikipedia and Nasdaq. Prices may be delayed. Nothing here is investment advice.
