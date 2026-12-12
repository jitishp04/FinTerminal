# Implementation plan: a daily brief of the watchlist, written by Claude from FinTerminal's data

Tasks are tracked as GitHub issues in milestone **M9 Daily brief**. Each issue links back here, and this file keeps the design, the order, the risks and the open questions. Written 11 December 2026. The previous plan, for ASK's local model, is `tasks/plan-ask-quality.md`: it was closed, and ASK removed, in #141.

## Overview
Every weekday before the market opens, you get one table for every symbol on your watchlist: the thesis check (trend, gap to the 40-week line, 12-month return against the market) and the DCA zone. Under it, Claude writes a few lines on what changed since the day before, with the filings behind it. It runs by itself, on your Claude subscription, through FinTerminal's MCP server.

Four phases, each ending in something you use:

1. **The table.** The watchlist moves to the server. One MCP tool builds the whole table in code, and saves each day's, so the changes are worked out in code too. You can ask Claude for the brief from here on.
2. **The brief, automated.** `npm run brief` has Claude write it on a schedule, and a `BRIEF` panel shows it. Every figure Claude writes is checked against the table.
3. **Context from filings (RAG).** The watched companies' SEC filings are indexed on this PC and searched by keyword. Claude cites the passages behind each change. Retrieval gets its own evals.
4. **In the cloud (optional).** The same brief runs in a scheduled cloud session, so it arrives when the PC is off.

It's also a portfolio piece. It shows tool design for LLM agents (MCP), agent automation, RAG with measured retrieval, checking an LLM's output against its sources, and a cloud workflow. Each phase ends with its results in the README.

## Architecture decisions
- **Code builds the table; Claude explains it.** Figures, zones and changes come from FinTerminal's own code, the same as the `THS` and `DCA` panels, so the table is right by construction. Claude only selects, explains and cites. This is cheaper and steadier than having Claude call `thesis_check` and `dca_optimizer` 40 times a morning.
- **One tool for the whole table.** `watchlist_report` returns a compact row per symbol, reusing `thesisOut` and `dcaOut`. A symbol that fails, such as a currency for DCA, gets its row's error rather than failing the whole report.
- **The watchlist and the daily data live in one folder outside the repo:** `FINTERMINAL_DATA`, by default `~/.finterminal`.
  - Your positions are private, so they never go into this public repo, an issue or a PR.
  - The home folder, not `%LOCALAPPDATA%`: the Claude app redirects AppData writes from its sessions into a private copy, so the background server and a session's dev server would see different files.
  - The background server and dev servers share the folder.
- **Each day's table is saved as JSON, and changes are computed against the last day before it.** Changes are zone moves, trend changes, crossings of the 40-week line, new BUY or VOL signals, new filings, and earnings coming up. Plain files, one a day, are enough for a watchlist of at most 50 symbols, with no database.
- **The report writes only to the data folder.** The tools stay read-only for your data. The report writes today's file, overwriting any earlier one from the same day, and brings the filing index up to date.
- **The brief is `claude -p`, as the evals already run it.** Its settings:
  - FinTerminal's MCP tools only (`--strict-mcp-config`, no built-in tools);
  - a prompt kept in the repo;
  - the model chosen by a setting.

  Its output is Markdown, saved beside the day's table. The logic lives in the repo, is tested, and is the same on this PC and in the cloud. The schedule only starts it.
- **Claude's figures are checked, not trusted.** Before the brief is saved, every zone and percentage in it must match the day's table or a cited passage. On a mismatch Claude retries once, told what didn't match. If it still doesn't match, the brief is saved flagged. This is M8's check step (#119), applied to Claude.
- **Retrieval is keyword search (BM25), run locally and free.** Task 7 measured it against search by meaning (two small embedding models) and both merged, on 20 questions about six filings:
  - **Merging finds at most two more answers of the 20** at any passage size, where the bar set beforehand was three. That isn't worth a 455 MB dependency, a 34 MB model and about a minute of embedding for six filings.
  - **Claude writes the query, so wording matters less.** Asked in words the filing doesn't use, keyword search alone finds 5 of 10 answers. With the queries Claude writes when told the search matches words, it finds 9 of 10.

  The index is a few files in the data folder. Indexing the filings of at most 50 companies doesn't need a vector database.
- **The app still never calls Claude.** Claude calls in through MCP, started by `npm run brief` or by you, as CLAUDE.md allows.
- **The brief isn't advice.** Its prompt keeps it to the tools' findings and filings, and every brief ends with "Not investment advice."

## Tasks

### Phase 1: the table

#### Task 1 (#131): The watchlist on the server
**Description:** The watchlist moves from the browser's storage to `watchlist.json` in the data folder, so the server and Claude read the same list as the `W` panel.
- **The route:** `GET` and `PUT /api/watchlist`, from this PC only, using the same `isLocalOrigin` check as `/api/ask`.
- **The panel:** reads and writes the list through the route, with TanStack Query.
- **The move:** the first time the server has no list, the panel uploads the one the browser has.

**Acceptance criteria:**
- [ ] Adding or removing a symbol in `W` changes `~/.finterminal/watchlist.json`. The list survives a restart and appears in another browser.
- [ ] Your current list moves over by itself, once, with nothing lost.
- [ ] Another site, or a page on another port, gets 403. A malformed list is refused with 400, and the 50-symbol limit holds.
- [ ] `FINTERMINAL_DATA` moves the folder.

**Verification:** tests for the route, the store and the move, with a temporary folder and no network. Checked in the browser: add, remove, reload, and a second browser.

**Dependencies:** none. **Files:** `src/lib/watchlist.ts`, `src/lib/dataDir.ts` (new), `src/app/api/watchlist/route.ts` (new), `src/components/functions/Watchlist.tsx`, tests, README. **Scope:** M.

#### Task 2 (#132): `watchlist_report`, the table as one MCP tool
**Description:** A new MCP tool returns one row per watchlist symbol, or per symbol it's given, built from the same code as `thesis_check` and `dca_optimizer`:
- **Thesis check:** price and its date, trend, the gap to the 40-week line and whether the line is rising, the 12-month return against the market, relative strength, the distance from the 52-week high, and the latest signal.
- **DCA:** the zone, its multiple, the reason, and whether the price is still falling.

Symbols are fetched a few at a time, so Yahoo isn't flooded. A row with no data, or a symbol DCA doesn't grade, carries its error instead.

**Acceptance criteria:**
- [ ] `tools/list` shows `watchlist_report`, with a description good enough for Claude to pick it for "my watchlist", "today's brief" or "my positions".
- [ ] Each row's figures equal what `thesis_check` and `dca_optimizer` give for that symbol.
- [ ] A currency, an unknown ticker or a listing too young to grade shows an error on its own row, and the rest of the table is unaffected.
- [ ] A 20-symbol watchlist answers within about 30 seconds from cold, and much faster from cache.

**Verification:**
- tests on recorded THS and DCA data: one equality check per field, and the failing rows;
- `npm run eval -- --agent claude` with two new core cases ("Give me today's table for my watchlist", and one for a symbol list), graded on the tool called and on every symbol's zone appearing;
- one real run against `:3001`, timed.

**Dependencies:** Task 1. **Files:** `src/lib/mcpTools.ts` (the report, `watchlistReport`, lives beside `thesisOut` and `dcaOut`: a separate `report.ts` would import them while `mcpTools.ts` imported it), `evals/cases.mjs`, `evals/templates.mjs`, tests. **Scope:** M.

#### Task 3 (#133): Each day's table saved, and what changed
**Description:** The report saves today's rows to `briefs/YYYY-MM-DD.json` in the data folder and compares them with the last saved day before today, in code. It returns the rows and a list of changes:
- a zone moved, e.g. 1X Add → 2X Buy;
- the trend changed;
- the close crossed the 40-week line;
- a new BUY or VOL signal;
- a 10-K, 10-Q or 8-K filed since the last day, from EDGAR, with its link;
- earnings within 7 days, where Yahoo gives a date.

**Acceptance criteria:**
- [ ] The first run of a day saves the day's file. A later run that day replaces it. Changes compare with the last day before today, so a weekend or a missed day still compares with the right one.
- [ ] Each kind of change is detected, and an unchanged day reports none.
- [ ] A symbol new to the watchlist reports "new", not a change.
- [ ] A symbol whose data failed today doesn't report false changes.
- [ ] The files hold only the rows, never the answers or anything from `.env.local`.

**Verification:** tests with two recorded days covering every kind of change, a gap over a weekend, a new symbol and a failed row. Then a real run on two days.

**Dependencies:** Task 2. **Files:** `src/lib/mcpTools.ts` (`watchlistReport`), `src/lib/briefStore.ts` (new), `src/lib/providers/sec.ts` (filings since a date), tests. **Scope:** M.

### Checkpoint: the table (Phase 1)
- [ ] CI passes.
- [ ] With FinTerminal's MCP added to Claude Code (README, "Using it with Claude"), asking "give me today's brief" returns the table and the changes.
- [ ] Review with you before Phase 2.

### Phase 2: the brief, automated

#### Task 4 (#134): `npm run brief`
**Description:** A script with FinTerminal running:
1. It runs `claude -p` with a brief prompt kept in the repo, FinTerminal's MCP tools only, and the model from a setting (`BRIEF_MODEL`, Haiku by default).
2. It saves the Markdown brief as `briefs/YYYY-MM-DD.md`.

The brief opens with the table. Then come the changes, grouped by symbol, with a line or two on each. It ends with the data's dates and "Not investment advice."

A schedule starts it on weekdays, at the time and by the means in the open questions. The README says how to set it up.

**Acceptance criteria:**
- [ ] A run writes the day's brief, and prints where it is and how long it took.
- [ ] FinTerminal not running, Claude Code signed out, and an empty watchlist each stop the run with what to do. No empty brief is saved.
- [ ] The prompt is in the repo, and its fingerprint is in the brief's footer, as the evals record theirs.
- [ ] Scheduled, it runs unattended on a weekday.

**Verification:**
- tests for the script, with `claude` and the server stubbed;
- one real run, whose brief goes in the PR, with your symbols replaced by public examples;
- the scheduled run checked the next weekday.

**Dependencies:** Tasks 2–3. **Files:** `scripts/brief.mjs` (new), `scripts/brief-prompt.json` (new; beside the script, as only it and the evals use it), `evals/claude.mjs` (new: `claude -p` shared with the evals), `package.json`, tests, README. **Scope:** M.

#### Task 5 (#135): The `BRIEF` panel
**Description:** A new function code. `BRIEF` shows the latest brief, with the earlier days a click away. It reads them through `GET /api/brief` from the data folder. Each symbol in the table links to its `THS` and `DCA` panels, as the watchlist's buttons do.

**Acceptance criteria:**
- [ ] `BRIEF` shows today's brief, or the latest one with its date. With none yet, it says how to make one.
- [ ] The earlier days open, and the symbol links work.
- [ ] The route answers this PC only.

Showing a flagged brief's warning moved to Task 6 (#136), which defines the flag. `react-markdown` with `remark-gfm` renders the brief (#135).

**Verification:** tests for the route and the panel. Checked in the browser: a real brief, an empty folder, keyboard use.

**Dependencies:** Task 4. **Files:** `src/app/api/brief/route.ts` (new), `src/components/functions/Brief.tsx` (new), `src/lib/functions.ts`, `src/lib/commands.ts`, tests. **Scope:** M.

#### Task 6 (#136): Checking Claude's figures against the table
**Description:** Before the brief is saved, a check finds every DCA zone and percentage in it and matches each against the day's table, within rounding. It reuses the eval graders' readers (`numbersIn`, `namesZone`), moved where the script can import them. On a mismatch, Claude gets one retry, told what didn't match. If the retry still doesn't match, the brief is saved with a warning naming each mismatch.

The evals get a `brief` set: recorded tables with planted changes. They're graded on every change being mentioned, every figure being traceable, and no advice. That gives the brief prompt a baseline, as `qwen3.5-2b-holdout` gave ASK's.

**Acceptance criteria:**
- [ ] A brief whose figures all match passes without a retry. A planted wrong zone or percentage is caught and retried. A brief still wrong after the retry is saved flagged.
- [ ] `BRIEF` shows a flagged brief's warning (moved here from Task 5).
- [ ] `npm run eval -- --set brief` runs and saves a baseline (`haiku-brief`).

As built (#136): the check is `scripts/briefCheck.mjs`, beside the script, which can't import TypeScript; it imports `namesZone` from `evals/grade.mjs` where it is. The brief set's report is in the question and Claude has no tools, so its runs grade the same input.

**Verification:**
- tests for the check, on right and wrong briefs;
- one real retry, provoked with a stubbed table;
- the `brief` baseline, in `evals/BASELINES.md`.

**Dependencies:** Task 4. **Files:** `src/lib/briefCheck.ts` (new), `src/components/functions/Brief.tsx`, `evals/grade.mjs`, `evals/cases.mjs` or `evals/brief.mjs` (new), `scripts/brief.mjs`, tests. **Scope:** M.

### Checkpoint: the brief (Phase 2)
- [ ] A week of scheduled briefs, each read in `BRIEF`, none flagged wrongly.
- [ ] Review with you before Phase 3.

### Phase 3: context from filings (do Task 7 first: it decides the stack)

#### Task 7 (#137): Spike: does retrieval find the right passage?
**Description:** A script, kept in `evals/`, not wired into the app:
1. It indexes the latest 10-K and 10-Q of three companies: the primary document from EDGAR, as text, split into passages of about 500 tokens within each Item.
2. It runs 20 hand-written questions whose answers sit in known sections, e.g. "What does Apple say about supply from Taiwan?" → 10-K Item 1A.
3. It measures how often the right passage is in the top 5 (recall@5), and how high (MRR), for keyword search alone, meaning alone, and both merged.

The embedding model is about 35–130 MB and downloads on first use, so ask first.

**Acceptance criteria:**
- [ ] A table of recall@5 and MRR for the three methods, with how long indexing and a search take.
- [ ] A recommendation: which method, which embedding model, and the passage size. If both merged doesn't clearly beat keyword search alone, keep keyword search and say so.
- [ ] transformers.js runs inside the Next server and passes `npm run build`, or the fallback is named: keyword search alone, which needs no model.

**Verification:** the numbers in the PR, run twice with the same results.

**Outcome:** keyword search alone, with passages of about 500 tokens and no embedding model. Right answers in the top 5, of 20, at 500 tokens:

| Method | The question as asked | Claude's query |
|---|---|---|
| Keywords | 14 | 18 |
| Meaning (bge-small-en-v1.5 / all-MiniLM-L6-v2) | 15 / 16 | 19 / 18 |
| Both merged (bge-small-en-v1.5 / all-MiniLM-L6-v2) | 15 / 15 | 19 / 19 |

transformers.js does run inside the Next server and passes `npm run build`, so it can be added later if a larger set shows it's worth it.

**Dependencies:** none (it can run beside Phase 2). **Files:** `evals/retrieval-spike.mjs` (since replaced by Task 8's eval; it's in commit f94ad1b), `evals/retrieval-questions.mjs` (new). **Scope:** M.

#### Task 8 (#138): The filing index and `search_filings`
**Description:** The method Task 7 chose, built for the watchlist:
- **Indexing:** each watched company's 10-K, 10-Qs and 8-Ks from the last year, indexed into the data folder. Only new filings are fetched, within SEC's 10 requests a second and with its User-Agent.
- **The tool:** a new MCP tool, `search_filings(query, symbols?, forms?)`, returns the best passages, each with its form, filing date, section and link. Its description tells Claude that the search matches words, not meaning, and to write the query in the filing's own words: Task 7's scores depend on it.
- **Evals:** retrieval gets its own set (`npm run eval:retrieval`), scored on recall@5 and MRR with a saved baseline. A change to splitting or to the search is judged on it, including adding search by meaning.

**Acceptance criteria:**
- [ ] A new symbol on the watchlist is indexed on the next report, and a new filing on the next run.
- [ ] `search_filings` returns cited passages, and an unknown symbol or empty index says so.
- [ ] The retrieval baseline is within noise of Task 7's recommendation.
- [ ] Tests and CI stay off the network, with recorded filings.

**Verification:** tests on recorded filings; one real index of the watchlist, with its size and time; the retrieval eval and its baseline.

**Outcome:** 19 companies' 432 filings took 86 seconds and 32 MB, once. What real filings added to the plan:
- **Press releases.** An 8-K on results says little more than "see the attached press release", so the index follows the link to it.
- **Repeats.** Each 10-Q repeats much of the last one, so a paragraph takes one place in the results, as the latest filing has it.
- **Layouts.** JPMorgan's reports aren't under Item headings, so their passages are cited as outside the Items rather than as "Exhibits".

The retrieval set has 60 questions over six companies' year of filings, three of them held out. With Claude's queries, a right passage is in the top 5 for 52 (87%): 27 of 30 on the companies tuned on, 25 of 30 held out. Task 7's was 18 of 20, over two filings a company.

**Dependencies:** Tasks 1 and 7. **Files:** `src/lib/filingIndex.ts` (new), `src/lib/filingText.ts` (new), `src/lib/search.ts` (new), `src/lib/mcpTools.ts`, `evals/retrieval.mjs` (new), tests. **Scope:** L, so split it if indexing and search don't land together.

#### Task 9 (#139): The brief cites filings for what changed
**Description:**
- **In the brief:** for each symbol with a change, the prompt has Claude call `search_filings` for the reason, such as the latest 10-Q's discussion of a drop or a new 8-K, and quote the passage with its link.
- **In the check:** Task 6's check also requires each quote to appear in the passage it cites.
- **In the evals:** the `brief` set gains cases graded on the citations.

**Acceptance criteria:**
- [ ] Briefs cite filings for changed names, and every quote is checked against its source.
- [ ] The `brief` baseline holds or improves.
- [ ] A brief still runs when the index is empty or EDGAR is down: it notes that no filings were searched.

**Verification:** tests for the citation check, the eval set with its new baseline, and one real brief.

**Outcome:** the first try searched a company's whole year of filings for "the reason", and its quotes were real but wrong for the job: a division's profit, a table's row, last winter's results. So:
- **New filings are read by their link.** `search_filings` takes a filing's link, and without a query shows how it begins, which is where an 8-K says what it's about.
- **Code finds the latest results.** For a company that moved with nothing new filed, the report links the 8-K that announced its latest results (Item 2.02). A search had the latest in its top 5 for only 4 of 7 companies.
- **Quotes are context, not causes.** The brief doesn't say a filing is why a price moved.
- **The check also keeps a filing's figures inside quotes,** and each quote under its own company.

Claude Code gives a tool 60 seconds by default, less than a first index takes, so the brief's runs allow five minutes.

**Dependencies:** Tasks 6 and 8. **Files:** `scripts/brief-prompt.json`, `scripts/briefCheck.mjs`, `scripts/brief.mjs`, `src/lib/changes.ts`, `src/lib/mcpTools.ts`, `evals/briefCases.mjs`, tests. **Scope:** M.

### Checkpoint: filings (Phase 3)
- [ ] The README's sections on the brief and retrieval give the retrieval numbers and a real, anonymised brief.
- [ ] `docs/adr/0002-brief-design.md` records: code builds the table, Claude only explains it; how retrieval was chosen; and why the checks are generic.
- [ ] Review with you before Phase 4.

As built: the sample is `docs/sample-brief.md`, from eight public symbols. Altering it one detail at a time showed what the check misses: trends, dates, the side of the 40-week line, and figures in the wrong column. The script now writes the table itself, so Claude writes only the changes, and the check reads dates (#155): one test brief had given a filing the wrong year.

### Phase 4: in the cloud (optional)

#### Task 10 (#140): A scheduled cloud brief
**Description:** A scheduled Claude Code cloud session, on weekdays:
1. It clones the repo and starts FinTerminal in its VM.
2. It runs `npm run brief`, with the watchlist from a private `WATCHLIST` environment setting in the cloud environment, never from the repo.

The brief is the session's last message, so you can read it in the Claude app on your phone. The data folder starts empty each time, so the cloud brief compares with the last day only if that day's file is kept somewhere private, which is an open question.

**Acceptance criteria:**
- [ ] A scheduled cloud run writes the brief with the PC off.
- [ ] Your symbols appear nowhere public: not the repo, a log or a PR.
- [ ] The README says how to set it up, and what the cloud brief can't do, such as earlier days if none are kept.

**Verification:** one scheduled run, read on the phone.

**Dependencies:** Tasks 4 and 6 (and Task 9 for filings). **Files:** `scripts/brief.mjs` (`WATCHLIST`), README, CLAUDE.md. **Scope:** S.

As built: a test session showed that Yahoo, EDGAR and headless Claude all work in a cloud VM, with the session's own sign-in. `npm run brief:cloud` (`scripts/brief-cloud.mjs`) does the whole run there. Nothing is kept between runs: `watchlist_report` works the last weekday's rows out again from the prices before it (decision 7 in the ADR).

### Checkpoint: complete
- [ ] All acceptance criteria met, CI passes, and the README shows the brief end to end.
- [ ] Review with you.

## Order and parallel work
Tasks 1 → 2 → 3 → 4 → 5 and 6 → 9 (#131 → #132 → #133 → #134 → #135 and #136 → #139). Task 7 (#137) can run beside Phase 2. Task 8 (#138) needs Tasks 1 and 7. Task 10 (#140) needs Phase 2.

## Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Yahoo throttles 20–50 symbols at once | Medium | A few symbols at a time, with the existing cache. The report shows a failed row rather than failing whole. |
| The Claude app redirects writes from its sessions | Medium | The data folder is in the home folder, not `%LOCALAPPDATA%`, and `FINTERMINAL_DATA` can move it. Task 1 checks that the background server and a session's dev server see the same file. |
| Keyword search misses an answer in other words | Medium | The tool's description has Claude write the filing's words. `npm run eval:retrieval` scores it, and search by meaning can be added if the score falls short: Task 7 showed it runs in Next's server. |
| Filings are large (a 10-K is often 300–500 KB) | Low | Index only the watched companies, a year back, fetching only new filings. The text lives in plain files. |
| A brief states a wrong figure, or misquotes a filing | Medium | The check against the table and the filings, one retry, then a flag. The table itself comes from code. |
| Your positions leak | High | They stay in the data folder and the cloud environment's settings. Examples in issues, PRs and the README use public symbols only. |
| Subscription usage | Low | One brief a day on Haiku by default. Evals with Claude are run by hand, not in CI. |
| The brief reads as advice | Medium | The prompt keeps to the tools and filings, the eval set grades "no advice", and every brief ends "Not investment advice." |

## Open questions
- ~~**Time, what starts it, and the model**~~ — answered 11 December 2026 (#134): 11:00 on weekdays, Windows Task Scheduler, Haiku (`BRIEF_MODEL` to change it).
- **Phone access:**
  - Task 10's cloud brief is readable in the Claude app.
  - Locally, the brief is in `BRIEF` on this PC.
  - Should a local brief also reach your phone?
- ~~**The cloud brief's history**~~ — answered 12 December 2026 (#140): neither. The last weekday's table is worked out again from prices, so nothing is stored.
