# ADR 0002: How Claude writes a daily brief that can be trusted

**Status:** accepted, 12 December 2026 · **Issues:** #131 to #140 (milestone M9)

> **Amended, 12 December 2026 (#155):** the script now writes the brief's table, where Claude used to copy it from the report, and the check now reads dates. Decisions 1 and 4, and what the check doesn't catch, are updated below. Decision 7 is new (#140).

## Context

Every weekday, `npm run brief` gives one page on every symbol in the watchlist: a table of the thesis check (`THS`) and the DCA optimizer (`DCA`), and what changed since the last day, with the SEC filings behind it. A language model is good at reading filings and writing a few clear lines. Three things make it risky here:
- **It can state a wrong figure with confidence,** and someone may act on it before the market opens.
- **No one watches it run.** It starts from Windows Task Scheduler, so a mistake has to be caught by code.
- **The watchlist is private,** and the repo is public.

The project's rules also apply. Data is free, the app never calls a hosted model, and Claude comes in only through FinTerminal's MCP tools, on the user's subscription.

A [sample brief](../sample-brief.md) shows the result.

## Decisions

### 1. Code works out the facts; Claude explains them
`watchlist_report` returns the whole table, and the list of changes, from the same code as the `THS` and `DCA` panels. The script writes the brief's title and table straight from it. Claude writes only what's under them: the changes, with a quote from each filing.
- **At first Claude copied the table.** In 137 test briefs, every cell of its 978 rows was right. But measuring the check showed that it would miss many wrong cells, including every wrong trend. Now Claude can't get a cell wrong, and a brief takes Claude about 6 seconds to write in the evals, not 11.
- **We rejected having Claude gather the data,** with `thesis_check` and `dca_optimizer` once a symbol. That's about 40 calls for 20 symbols, and Claude would have to spot the changes itself.
- **Changes are found by comparing days.** Each day's table is saved as a JSON file, and code compares it with the last one. A row that failed to load never counts as a change.
- **Where a fact can be worked out, code does it.** Task 9 showed why. A search for a company's latest results had them in its top 5 for only 4 of 7 companies. EDGAR labels those filings (8-K, Item 2.02), so the report now links the right one.

### 2. Filings are searched by keyword, not by meaning
The watched companies' 10-Ks, 10-Qs and 8-Ks from the last year are split into passages of about 500 tokens, within each Item, and searched with BM25. We measured three methods before building, on 20 questions over six filings. This is how often a right passage was in the top 5:

| Method | The question as asked | Claude's query |
|---|---|---|
| Keywords | 14 | 18 |
| Meaning (bge-small-en-v1.5 / all-MiniLM-L6-v2) | 15 / 16 | 19 / 18 |
| Both merged (bge-small-en-v1.5 / all-MiniLM-L6-v2) | 15 / 15 | 19 / 19 |

- **The bar was set beforehand:** another method had to find three more answers than keywords. None found more than two.
- **Claude closes most of the gap.** Told that the search matches words, it asks for "water scarcity" rather than droughts.
- **The cost of meaning:** a 455 MB dependency, a 34 MB model, and about a minute of embedding for six filings.
- **The index is plain files** in the data folder. 19 companies' 432 filings took 86 seconds and 32 MB, once. A search takes 0.07 seconds for one company and about 1.4 for all of them, so it needs no vector database.

`npm run eval:retrieval` now scores the search on 60 questions over 109 filings. With Claude's queries, a right passage is in the top 5 for 52 (87%): 27 of 30 on the companies it was tuned on, and 25 of 30 on three held out. Search by meaning hasn't been measured on this larger set. If the score falls short, that's the next thing to try.

### 3. A new filing is read, not searched for
The first version had Claude search each company's filings for "the reason" behind a change. Its quotes were real, and wrong for the job: one division's profit given as JPMorgan's, a row of a table, nine-month revenue when the news was a new finance chief.
- **Code now picks the filing, and Claude picks the sentence.** `search_filings` takes a filing's link, and without a query returns how it begins, which is where an 8-K says what it's about.
- **Quotes are context, not causes.** A filing can't show why a price moved, so the prompt forbids saying it does, and the evals check that.

### 4. Every brief is checked by code before it's saved
`scripts/briefCheck.mjs` compares the brief with what Claude was given in that run:
- **Figures and dates:** a line about a symbol may state only that symbol's percentages, close, DCA zones and dates. Dollar amounts may appear only inside a quote, unless they're a close.
- **Quotes:** each must be word for word in a passage Claude was given, with that passage's link on its line, under its own company.

If something doesn't match, Claude writes the brief again, told what was wrong. If it still doesn't, the brief is saved with a warning at the top naming each problem. A flagged brief is more use than none.
- **The check is generic on purpose.** It knows what a percentage, a zone, a date and a quote look like, not how a brief is worded. So the wording can change without breaking it, and the same function grades the evals.
- **We rejected a second model as the checker:** it costs a run, can't be unit-tested, and can be wrong in the same way as the first.

### 5. The prompt is judged on recorded reports
The `brief` eval set gives Claude a recorded report with changes planted in it, and recorded filings, in the question itself. So every run grades the same input, with no server and no market data. Claude Haiku 5.5 writes all nine briefs right, each asked three times.

It has caught a regression already. A prompt that added quotes made one quiet-day brief in three talk about "no latest results" without saying that nothing had changed.

### 6. Private data stays in one folder outside the repo
The watchlist, the daily tables, the briefs and the filings live in `~/.finterminal`. Tests, evals, examples and issues use public symbols only.

### 7. In the cloud, the last day is worked out again, not stored
With the PC off, a scheduled Claude Code cloud session runs the same brief (`npm run brief:cloud`). Its machine starts empty every time, so there's no table from the last day to compare with.
- **The last weekday's table is rebuilt from prices.** Every row comes from daily closes, so dropping the closes from that day on gives the table as it stood that morning. For the 21 symbols on a real watchlist, the rebuilt table had the same zone, trend, side of the 40-week line and latest signal as the one the PC had saved that day, and led to the same changes.
- **We rejected storing it,** in a private repo or gist. That would put someone's positions in one more place, and need a key that can write there.
- **We rejected hosting FinTerminal** for a scheduled Claude to call. It has no sign-in, Yahoo's data is for personal use, and a host would need a database for the watchlist. A cloud session is private, and gone when the brief is done.
- **If a symbol's last day can't be rebuilt, the report says so** under `notChecked`, so a failure doesn't read as "no change".

## What the check doesn't catch

We altered Claude's part of the [sample brief](../sample-brief.md) one detail at a time, to see which changes the check notices:

| What was altered | Caught |
|---|---|
| A word or a figure in a quote | 168 of 168 |
| A date | 7 of 7 |
| A DCA zone | 24 of 32 |
| A filing's link | 6 of 8 |
| A trend, or the side of the 40-week line | 0 of 15 |

The sample gives no percentages outside quotes. In six other briefs from the same data, the check caught 7 of 7 that were off by 2 points, and 4 of 7 with the wrong sign.

- **Dates were a gap that mattered.** The first version didn't read them, and we noted that as a risk that hadn't come up. Then a live brief dated Coca-Cola's filing 2023 instead of 2026, and was saved with no warning. Looking back, one of the earlier test briefs had the same slip. With dates checked, that brief is the only one flagged among the 218 saved from testing, and a wrong year planted in a live draft was caught and corrected.
- **It doesn't read trends, or the side of the 40-week line.** A change could name the wrong one, though the table above it has both right. The evals do check that each planted change is told, with both trends or the side.
- **A zone passes if the symbol has it now or had it on the last day,** so a change told the wrong way round would pass.
- **It can't tell whether a quote is the right one.** It proves the words are in the filing, not that they're the sentence that matters.

## Consequences

- **CI can't judge the prompt,** because that needs Claude. CI runs the unit tests of the check, the search and the graders. The evals are run by hand before merging a change to the prompt or the tools, as `CLAUDE.md` says.
- **The first run is slow:** it waits for the filings to be indexed, a minute or two. Claude Code gives up on a tool after 60 seconds by default, so the brief's runs allow five minutes.
- **Changing how filings are split means reading them all again,** by raising `VERSION` in `src/lib/filingIndex.ts`.
- **If EDGAR or the index fails, the brief still comes out,** with links instead of quotes, and its footer says no filings were searched.
- **The brief isn't advice.** It reports what the tools and filings say, and every one ends with "Not investment advice."
