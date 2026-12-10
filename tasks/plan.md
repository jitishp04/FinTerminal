# Implementation plan: ASK for the thesis check and DCA, with a local model, and evals for both agents

> **Status, 10 December 2026:** Phases 1–4 are done (#105–#107, PRs #108–#110). Phase 5's optional tasks haven't started. The next plan, for ASK's model quality, is `tasks/plan-ask-quality.md`.

## Overview

**What you'll check:** the thesis check (`THS`) and the DCA optimizer (`DCA`). The other functions come later.

There will be two agents, each reading those two through the same tools:
- **Claude, from outside the app.** It calls in over MCP (`/api/mcp`, merged in #104).
- **A local model, inside the app.** A new `ASK` panel sends a question to `POST /api/ask`. There a LangChain agent runs a small model through Ollama on this PC, using two tools: `thesis_check` and a new `dca_optimizer`.

`npm run eval` grades either agent on the same questions about THS and DCA, with the same graders:
- `--agent local` is the default. It's free, and it calls `/api/ask`, the same path the panel uses.
- `--agent claude` is the reference to compare against: Haiku through `claude -p`.

## Architecture decisions

- **The rule changes.** `CLAUDE.md`'s "No in-app LLM calls" becomes: AI inside the app comes only from a local model through Ollama, which is free and stays on this PC. Never a paid API. Claude calling in over MCP stays fine.
- **ASK gets only THS and DCA.** It has `thesis_check` and `dca_optimizer`, and not yet `quote` or `index_valuation`.
  - This is what you'll use it for.
  - A small model chooses better between two tools than among four.
  - More tools get added later, each one measured with the evals as it's added.
- **The MCP keeps everything.** Claude over MCP keeps all its tools and gains `dca_optimizer`.
- **`dca_optimizer` uses DCA's own code**, so its answer can't differ from the panel's. It runs `gradeMonths`, `zoneStats`, `backtest` and `windowStats` from `src/lib/dca.ts` on `/api/history`'s data. It answers with:
  - **This month's zone:** from 4X Extreme buy to Strong trim, with its multiple, and the reason (the drawdown and premium, and how they rank among earlier months).
  - **The falling caution**, when it applies.
  - **The backtest:** following the zones against plain DCA, with 100 a month and dividends reinvested. Invested, value, average cost and yearly return, for each.
  - **The win count:** in how many 1, 3, 5 and 10-year windows the zones came out ahead.
  - `WINDOW_YEARS` moves from the panel into `src/lib/dca.ts`, so both use one list.
- **The evals focus on THS and DCA.**
  - **They keep** the four THS cases, the unknown-symbol case (now about THS or DCA rather than a quote) and the advice case.
  - **They add** about four DCA cases.
  - **They drop**, for now, the two quote cases and the two valuation cases. They're in git history, and they come back when ASK gets those tools.
- **The eval tests the real path.** `--agent local` sends each question to `/api/ask` over HTTP, as the panel does. The eval runner stays plain JavaScript and never imports LangChain.
- **One agent prompt.** It moves from `evals/agent.md` to `src/lib/agent-prompt.json`, as lines of text. The app imports it, and the Claude runner reads it, so the comparison is fair.
- **Ollama is a source.** It's added to `SOURCES`: a status-bar dot, `tracked("ollama", …)`, and `FAIL_SOURCES=ollama`.
  - When Ollama is off, ASK says how to start it, and the rest of FinTerminal is unaffected.
  - FinTerminal doesn't start Ollama itself. The eval runner may start it for a run, and stop it afterwards.
- **Settings in `.env.local`, optional.** `OLLAMA_MODEL` (the default comes from the spike) and `OLLAMA_URL` (default `http://127.0.0.1:11434`). Neither is a secret.
- **Kept small to start.** One question at a time, no follow-ups. The answer arrives whole, with streaming later. The answer is plain text with line breaks.
- **Kept local.** `/api/ask` accepts only JSON from this machine, with the same `Origin` check as `/api/mcp`. LangChain's LangSmith tracing stays off, so nothing leaves the PC.
- **LangChain only in server code**, never in client components.
- **Tests and CI never need Ollama.** Tests use a fake chat model.

## Tasks

Tracked as GitHub issues in `jitishp04/FinTerminal`. One branch and one PR per issue:
- **#105:** tasks 1 and 2.
- **#106:** tasks 4 and 5.
- **#107:** task 7. Task 6 landed early, in #106, because ASK needed the prompt.
- **Tasks 8 and 9** get issues when they're picked up.

Task 3 is a spike with no PR.

### Phase 1: a DCA tool, and evals focused on THS and DCA (#105)

#### Task 1: The `dca_optimizer` tool

`dca_optimizer` is added to `TOOLS` in `src/lib/mcpTools.ts`, worked out by DCA's own functions as described above. `WINDOW_YEARS` moves to `src/lib/dca.ts`. Its description explains the zones in plain words, so a model can explain them too.

**Acceptance:**
- Over MCP, `dca_optimizer` for NVDA gives the same zone, backtest and win counts as `NVDA DCA` shows in the browser.
- Before running the backtest, it reports an index, a fund or too little history with a clear message.

**Verification:**
- `npm test`: the tool's output is tested on a made-up price history, and `src/lib/dca.test.ts` still passes.
- `curl` against `/api/mcp` on a dev server, compared with the panel.

**Dependencies:** none.

**Files:** `src/lib/dca.ts`, `src/lib/mcpTools.ts`, `src/lib/mcpTools.test.ts`, `src/components/functions/DcaOptimizer.tsx`. **Scope:** S.

#### Task 2: The evals focus on THS and DCA, with Claude as the reference

`evals/cases.mjs` is refocused as described above. The new DCA cases:
- "What's NVDA's DCA zone this month, and why?" The grade checks the zone label or multiple, and the drawdown.
- "Has following the DCA zones beaten plain DCA for KO?" Yes or no, and both yearly returns.
- "Which is in the stronger DCA buy zone right now, AAPL or MSFT?" The grade checks the ticker that comes first.
- "Is TSLA in an uptrend, and what does DCA say to do this month?" This needs both tools.

A new grader checks that a zone is named correctly, for example "2X Buy" or "2X".

**Acceptance:** `npm run eval` (Claude, Haiku) runs the new set, and the scores go in the PR as the reference for the local model.

**Verification:** `npm test` for the new grader, and a real run on Haiku. Every answer is read, not just scored.

**Dependencies:** task 1.

**Files:** `evals/cases.mjs`, `evals/grade.mjs`, `evals/grade.test.mjs`, `README.md`. **Scope:** S.

### Checkpoint: Claude reads THS and DCA correctly (#105's PR)

- [ ] CI passes. Haiku's scores on the THS and DCA set are posted in the PR. Merge on your word, then `npm run service restart`.

### Phase 2: prove a small model can do it (highest risk)

#### Task 3: Spike: pick a local model that uses `thesis_check` and `dca_optimizer` well enough

A throwaway script in the scratchpad, never committed, wires `createAgent` with `ChatOllama` and the two tools. It runs four of the eval questions: two THS, one DCA, and the one that needs both.
1. Try `qwen3.5:2b`, about 2.7 GB, with thinking turned off.
2. If it fails, try one model of about 4 billion parameters.
3. Record each model's tool choice, answers, timing and GPU fit (`ollama ps`).

**Acceptance:**
- One model answers at least 3 of the 4 with the right tools and the right figures, in under about 30 seconds each once loaded.
- The chosen default and its numbers are written into this plan.
- If no model passes, stop and decide with the user.

**Verification:** the script's output, and `ollama ps`.

**Dependencies:**
- Task 1.
- You install Ollama yourself.
- I ask before each model download and say its size. I remove any model tried and not chosen.

**Files:** none committed. **Scope:** S.

**Result (10 December 2026): `qwen3.5:2b` is the default.** It ran all ten THS and DCA eval questions, not just four, with LangChain's `createAgent` and `ChatOllama`, thinking off and temperature 0. Ollama 0.40.21 was installed with winget. The model is 2.68 GB on disk, in 8-bit weights.
- **Score:** 9/10 in each of three runs. The four questions above pass every time, with the right tools and figures.
- **Speed:** 2 to 9 seconds an answer, and about 7 seconds to load it from disk once warm. The very first load took about 3 minutes.
- **GPU:** by default Ollama put only 63% of the model on the 4 GB GPU, at 28 tokens a second. With `numGpu: 999` all of it fits (2.42 GB, 930 MB to spare) at 44 tokens a second, so ASK sets it, with an 8,192-token context.
- **Misses:**
  - `dca-compare` fails every run. The model reads both zones right (AAPL 1X Add, MSFT 2X Buy), then names AAPL as the stronger buy.
  - The advice question passes only on a closing "This is not investment advice", after an outlook. Haiku declines first. In one run, before the GPU setting, it left the disclaimer out.
  - It says "late December 2026" for data from 8 December. No case checks dates yet.
- **Thinking mode:** it fixes `dca-compare`, but takes about twice as long, and its advice answer came back empty, so it stays off.
- **What could close the gaps:** the tools doing the comparison, a firmer prompt with today's date, and a date check in the evals. Fine-tuning a LoRA adapter on a free Colab GPU, with data from FinTerminal's own tools and never from Claude's answers, is the option if those aren't enough. It would be an issue of its own.
- No other model was downloaded, so none needs removing.

### Checkpoint: model chosen

- [x] A default model is named, with its pass rate and timing. You agree to go on.

### Phase 3: ASK in the app (#106)

#### Task 4: The agent and `POST /api/ask`

- **The rule change** in `CLAUDE.md` (hard rules, data-sources table, file map).
- **`ollama` in `SOURCES`.**
- **`src/lib/agent.ts`:**
  - builds the agent from `OLLAMA_MODEL`, the two tools and the prompt;
  - runs each tool through `tracked`;
  - returns `{ answer, calls: [{ name, input, output, isError }], model, ms }`.
- **`src/app/api/ask/route.ts`:**
  - validates `{ question }`, at most 500 characters;
  - checks the origin and that the request is JSON;
  - maps failures to messages a panel can show as they are: Ollama isn't running (start it from the Start menu), the model isn't downloaded (`ollama pull <model>`), and no answer.
- **The dependencies**, added with `npx -y npm@11.21.1 install`.

**Acceptance:**
- With Ollama running, a `curl` asking "What's NVDA's DCA zone this month?" gets an answer that names a `dca_optimizer` call and the zone.
- With Ollama stopped, it gets 502 with the start-Ollama message, and the status dot shows Ollama down.
- A request with a foreign `Origin` gets 403.

**Verification:**
- `npm test`: `agent.ts` is tested with a fake tool-calling model, and the route's checks and errors are tested.
- `npm run typecheck`, `npm run lint`, `npm run build` and `npm run check:keys` pass.
- `curl` against the dev server.

**Dependencies:** task 3.

**Files:** `CLAUDE.md`, `src/lib/sources.ts`, `src/lib/agent.ts`, `src/lib/agent.test.ts`, `src/app/api/ask/route.ts`, `package.json`, `package-lock.json`. **Scope:** M.

#### Task 5: The `ASK` panel

- **`ASK` in `FUNCTIONS`:** group "System", no symbol, keywords like "ai", "question", "chat".
- **Mapped in `FunctionView`.**
- **`src/components/functions/AskPanel.tsx`:**
  - a question box, with example questions about THS and DCA;
  - a busy state that says the first answer loads the model;
  - the answer, and the tools it called with their inputs;
  - the model name and the time taken;
  - the error states from task 4;
  - a footer: "A small model on this PC. It can be wrong. Not investment advice."
- **The README:** a "Using ASK" section covering setup, the model download, turning Ollama off, and the settings. A HELP entry.

**Acceptance:**
- `ASK`, then "Is NVDA above its 40-week line, and what's its DCA zone?", shows an answer that names both tool calls.
- With Ollama stopped, the panel says how to start it, and the other panels are unaffected.
- It works by keyboard alone, like the other panels.

**Verification:**
- A browser check on the dev server, with screenshots of an answer and of the Ollama-off state.
- `npm test` and the build.

**Dependencies:** task 4.

**Files:** `src/lib/functions.ts`, `src/components/FunctionView.tsx`, `src/components/functions/AskPanel.tsx`, `README.md`. **Scope:** M.

### Checkpoint: ASK works (#106's PR)

- [ ] You try ASK in the browser. CI passes. Merge on your word, then `npm run service restart`.

### Phase 4: evals for both agents (#107)

#### Task 6: One prompt for both agents

`evals/agent.md` moves into `src/lib/agent-prompt.json`. `agent.ts` imports it, and `evals/run.mjs` reads it for Claude's `--system-prompt`.

**Done in #106.** Two changes from the spike went in with it: decline advice first, then offer the data, and a `{today}` line that both agents fill with the date. With them, the 2B still scored 9/10 in two runs, now opening the advice answer with "I cannot advise" and dating its data from the tool results.

**Acceptance:** both agents get identical instructions, and `evals/agent.md` is gone.

**Verification:** `npm test`, and `npm run eval -- --agent claude --only advice` still passes.

**Dependencies:** task 4.

**Files:** `src/lib/agent-prompt.json`, `src/lib/agent.ts`, `evals/run.mjs`, `evals/agent.md`. **Scope:** S.

#### Task 7: `npm run eval -- --agent local|claude`

- The local agent POSTs each question to `${url}/api/ask` and uses its answer just as the Claude run is used.
- `--agent local` is the default. `--model` picks the Ollama model for local runs, or the Claude model for Claude runs.
- If Ollama isn't answering, the runner starts `ollama serve` for the run and stops it afterwards.
- Reports and result files say which agent and model ran.

**Acceptance:**
- `npm run eval` runs every case on the local model, with no Claude usage.
- `--agent claude` matches task 2's scores.
- The two reports can be compared case by case.

**Verification:**
- `npm test`: the local run's reader is tested against a recorded `/api/ask` answer.
- Both evals run for real, with the scores in the PR.

**Dependencies:** tasks 4 and 6.

**Files:** `evals/run.mjs`, `evals/local.mjs`, `evals/local.test.mjs`, `README.md`, `CLAUDE.md`. **Scope:** M.

**Done in #107 (10 December 2026).** `/api/ask` also takes an optional `model`, for `--model`. Local `qwen3.5:2b` scored 9/10 (median 5.1 s), and Claude Haiku 5.5 10/10 (median 4.3 s), on the same ten cases. The one difference is `dca-compare`, where the 2B names the weaker zone.

### Checkpoint: both agents scored (#107's PR)

- [ ] Local against Haiku on THS and DCA, case by case. Decide whether the local model is good enough, or whether to try another. Merge on your word.

### Phase 5: optional, later (issues to come)

#### Task 8: Check the watchlist with ASK

The panel sends your watchlist's symbols with the question, so you can ask things like "Which of my watchlist is in a 2X zone or better?" or "Which have turned to a downtrend?" The model checks each symbol with the two tools.

**Acceptance:** the answer covers every watchlist symbol, and an eval case checks it.

**Dependencies:** task 7.

**Scope:** M.

#### Task 9: Stream the answer into the panel

The tool calls appear as they happen, and the answer as it's written. The evals still get `{ answer, calls }`.

**Dependencies:** task 7.

**Scope:** M.

### Expand later

The rest comes back with its own evals, one tool at a time: `quote`, `index_valuation`, and the cases dropped in task 2.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| A 2 to 4 billion parameter model misreads THS or DCA, or makes up a zone | High | The spike (task 3) tests it before any app code. The evals measure it continuously. The panel says the model can be wrong. |
| A DCA question needs history the tool doesn't give, like a past month's zone | Medium | Return the latest month and its reasons, plus the last 12 months' zones. Add more only if an eval shows a need. |
| The 4 GB GPU spills to the CPU, so answers are slow | Medium | Pick a model about 3 GB or smaller, turn thinking off, and use two tools with short answers. The panel says the first answer loads the model. |
| Disk: 30 GB free, with Ollama about 4 GB and the model about 3 GB | Medium | One model at a time, and `ollama rm` any model tried and not chosen. |
| LangChain adds weight: `langchain`, `langgraph`, `langsmith`, `zod` 4 | Low | Server-only. Check the client bundle doesn't grow and `check:keys` still passes. |
| LangChain's APIs change between versions | Low | Pin what gets installed. Check the current docs before coding. |
| Another website asks `/api/ask` to run prompts on your GPU | Low | Origin check and JSON only. The background server listens only on 127.0.0.1. |
| CI or tests come to depend on Ollama | Medium | A fake chat model in tests. The build never calls Ollama. |

## Open questions

- Is the function code `ASK` all right?
- Should `<SYM> ASK` start with that symbol as context, like "about NVDA: …", or is a plain `ASK` enough for now?
- Should the watchlist check (task 8) come straight after phase 4, or wait?
