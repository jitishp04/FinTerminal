# ADR 0001: How FinTerminal evaluates ASK

**Status:** accepted, 10 December 2026 · **Issues:** #115, #116, #117 (milestone M8, Phase 1)

> **Amended, 11 December 2026 (#141):** ASK and its local model were removed, because Claude now writes a daily brief through MCP (milestone M9). The evals are Claude-only. The decisions below stand. The local model's baselines are gone, and the prompt moved to `evals/agent-prompt.json` unchanged.

## Context

`ASK` answers questions about the thesis check (`THS`) and the DCA optimizer (`DCA`) with a 2-billion-parameter model on this PC. Before changing its prompt, tools or model, or fine-tuning it, we need to measure whether an answer is right. Three things make that hard:
- **The data moves.** Quotes, zones and returns change every day, so an answer can't be checked against a fixed expected answer.
- **Small models are inconsistent.** One run can't tell a real change from luck.
- **Tuning overfits.** Looking at the same questions while changing the prompt rewards whatever suits those questions.

The project also has hard rules. Data is free, and the app never calls a hosted model. Claude may be called in only through MCP or `npm run eval`, on the user's subscription.

## Decisions

### 1. Deterministic graders, not an AI grader
Each question has a grader in code (`evals/grade.mjs`, `evals/templates.mjs`).
- **It reads the tools' results from the same run** and checks the answer against them: the right tool for the right symbol, the figures within a rounding tolerance, the zone named, the side of the line, yes or no first, and declining advice. Because the expected values come from the same run, a grade holds however the market moves.
- **We rejected an AI grader:**
  - it would be a hosted model, or a second local model that is no more reliable than the one being graded;
  - it costs money or time on every run;
  - it can't be unit-tested.

  Code graders can be unit-tested: each template has a right and a wrong answer recorded in `evals/templates.test.mjs`.
- **The cost:** a grader can be wrong.
  - Building the baselines found four such bugs: a ticker ending a sentence, "whether X is in a zone" taken for a made-up zone, a signed gap without the word "above", and a gap of 0%.
  - Graders are fixed like code, with a test for each bug.
  - Saving a baseline regrades its saved answers with the current graders, so a grader fix never looks like the model getting better.

### 2. A split on two axes: symbol and wording
`dev` and `holdout` are generated from 12 templates, three wordings each, across 60 symbols.
- **A case is held out if its symbol or its wording is held out.** So `holdout` asks about symbols `dev` never mentions, in words `dev` never uses.
- **Tune on `dev` only.** A gain on `holdout` then means the change generalises, rather than fitting the questions that were looked at.
- **Why both axes:** splitting by symbol alone would leave the wordings shared, and splitting by wording alone would leave the symbols shared.
- **The split is deterministic:** the same cases every time, and `--limit` takes the same sample every time.

### 3. Local results files and reports, not LangSmith
Each run is a JSON file in `evals/results/` (gitignored), recording:
- the commit;
- fingerprints of the prompt and of the tools the agent saw;
- the model and the date;
- every answer and tool call.

`npm run eval:compare` reports on two runs the way an experiment tracker would: scores per category, cases fixed and broken, tool calls and latency.

We rejected LangSmith and other hosted trackers:
- they would send the questions, answers and market data off this PC;
- they add a paid tier to watch;
- the app turns LangChain's tracing off on purpose (`src/lib/agent.ts`).

Local tracing such as Phoenix or Langfuse, which runs on this PC, is a separate, later decision.

### 4. Baselines check the score, with a margin
Baselines live in git (`evals/baselines/`, listed in `evals/BASELINES.md`).
- **What a baseline keeps:** each case's pass rate and time, not the answers or the market data in them.
- **The check:** `npm run eval -- --set holdout --baseline <name>` fails a run that scores more than 5 points below the baseline, on the cases both ran.
- **Why the score and not each case:** some cases fail in any run of a hard set, so a check that every case passes would always fail.
- **Why 5 points:** about three cases in 61, near the run-to-run noise.
- **Repeats:** local baselines ask each question 3 times (`--repeat 3`), so a case's pass rate shows whether a miss is consistent.

## Consequences

- **CI can't run the evals:** they need the local model and live market data. The regression check is run by hand before merging a change to `ASK`'s prompt, tools or model, as `CLAUDE.md` says. CI does run the graders' and reports' unit tests.
- **Claude's answers can't go into training data** for the local model: Claude's terms forbid it. The local model's own answers can. Graders that only read tool results keep a later fine-tuning reward (GRPO) free of any model's output.
- **Every grader needs care:** a new template needs a right and a wrong recorded answer in its tests.
