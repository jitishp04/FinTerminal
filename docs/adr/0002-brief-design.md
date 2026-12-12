# ADR 0002: How Claude writes a daily brief that can be trusted

**Status:** accepted, 12 December 2026 · **Issues:** #131 to #139 (milestone M9, Phases 1 to 3)

## Context

Every weekday, `npm run brief` gives one page on every symbol in the watchlist: a table of the thesis check (`THS`) and the DCA optimizer (`DCA`), and what changed since the last day, with the SEC filings behind it. A language model is good at reading filings and writing a few clear lines. Three things make it risky here:
- **It can state a wrong figure with confidence,** and someone may act on it before the market opens.
- **No one watches it run.** It starts from Windows Task Scheduler, so a mistake has to be caught by code.
- **The watchlist is private,** and the repo is public.

The project's rules also apply. Data is free, the app never calls a hosted model, and Claude comes in only through FinTerminal's MCP tools, on the user's subscription.

A [sample brief](../sample-brief.md) shows the result.

## Decisions

### 1. Code works out the facts; Claude explains them
`watchlist_report` returns the whole table, and the list of changes, from the same code as the `THS` and `DCA` panels. Claude makes one call, then writes.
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
- **Figures:** a line that names a symbol may state only that symbol's percentages, close and DCA zones. Dollar amounts may appear only inside a quote, unless they're a close.
- **Quotes:** each must be word for word in a passage Claude was given, with that passage's link on its line, under its own company.

If something doesn't match, Claude writes the brief again, told what was wrong. If it still doesn't, the brief is saved with a warning at the top naming each problem. A flagged brief is more use than none.
- **The check is generic on purpose.** It knows what a percentage, a zone and a quote look like, not how a brief is worded. So the wording can change without breaking it, and the same function grades the evals.
- **We rejected a second model as the checker:** it costs a run, can't be unit-tested, and can be wrong in the same way as the first.

### 5. The prompt is judged on recorded reports
The `brief` eval set gives Claude a recorded report with changes planted in it, and recorded filings, in the question itself. So every run grades the same input, with no server and no market data. Claude Haiku 5.5 writes all nine briefs right, each asked three times.

It has caught a regression already. A prompt that added quotes made one quiet-day brief in three talk about "no latest results" without saying that nothing had changed.

### 6. Private data stays in one folder outside the repo
The watchlist, the daily tables, the briefs and the filings live in `~/.finterminal`. Tests, evals, examples and issues use public symbols only.

## What the check doesn't catch

We altered the sample brief one detail at a time, to see which changes the check notices:

| What was altered | Caught |
|---|---|
| A word or a figure in a quote | 127 of 127 |
| A close, by 1% | 8 of 8 |
| A percentage, by 2 points | 26 of 32 |
| A percentage's sign | 21 of 32 |
| A filing's link | 6 of 8 |
| A DCA zone | 28 of 64 |
| A trend, a date, or the side of the 40-week line | 0 of 40 |

- **It checks rows, not columns.** A percentage passes if it's anywhere in the symbol's row, and a zone passes if the symbol has it now or had it on the last day.
- **It doesn't read trends, dates or the side of the 40-week line.**
- **It can't tell whether a quote is the right one.** It proves the words are in the filing, not that they're the sentence that matters.

In practice none of this has gone wrong yet: in the 137 briefs saved while testing, every cell of the 978 table rows matches its report. But Claude still copies the table by hand. The stronger fix is decision 1 again: have the script write the table, and leave Claude the changes.

## Consequences

- **CI can't judge the prompt,** because that needs Claude. CI runs the unit tests of the check, the search and the graders. The evals are run by hand before merging a change to the prompt or the tools, as `CLAUDE.md` says.
- **The first run is slow:** it waits for the filings to be indexed, a minute or two. Claude Code gives up on a tool after 60 seconds by default, so the brief's runs allow five minutes.
- **Changing how filings are split means reading them all again,** by raising `VERSION` in `src/lib/filingIndex.ts`.
- **If EDGAR or the index fails, the brief still comes out,** with links instead of quotes, and its footer says no filings were searched.
- **The brief isn't advice.** It reports what the tools and filings say, and every one ends with "Not investment advice."
