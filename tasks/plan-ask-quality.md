# Implementation plan: make ASK's 2B model reliable, and show how (evals, agent design, post-training)

Tasks are tracked as GitHub issues in milestone **M8 Local model quality**. Each issue links back here, and this file keeps the design, the order, the risks and the open questions. Written 10 December 2026. The previous plan, for ASK itself, is `tasks/plan.md`.

> **Closed, 11 December 2026:** Phase 1 (#115–#117) and Task 4 (#118) were done. The rest (#119–#126) was closed as not planned, and ASK and its local model were removed (#141), because Claude now writes a daily brief through MCP: see `tasks/plan-daily-brief.md` (milestone M9). The eval platform from Phase 1 stays, for Claude.

## Overview
ASK answers questions about THS and DCA with `qwen3.5:2b` through Ollama on this PC. It scores 9/10 on the eval's ten questions, Claude Haiku 10/10. This plan makes the small model measurably more reliable, in three phases that each end in a number:

1. **An eval platform.** Generated question sets with a held-out split, experiment reports that compare two runs case by case, recorded baselines and a local regression check. Everything after this is judged on the held-out set.
2. **Agent design.** ASK becomes an explicit LangGraph graph, with a check step that compares the answer's figures with the tools' results, and tools that do comparisons in code.
3. **Post-training.** A LoRA adapter for the 2B model: supervised fine-tuning (SFT) on its own answers that passed the graders, then GRPO, a reinforcement-learning method, with the graders as the reward. It is loaded into Ollama and judged on the held-out set.

It's also a portfolio piece: each phase lands with its results in the README and a decision record in `docs/adr/` that says what was tried, what won and why.

## Architecture decisions
- **Everything stays free and local, as CLAUDE.md requires.** The evals, the agent and the model run on this PC. Training runs in a free notebook (Google Colab or Kaggle), because the laptop's 4 GB GPU can't train the model: Unsloth puts a full-precision LoRA of the 2B model at about 5 GB. Only public market data and generated questions go to the notebook, never anything from `.env.local`.
- **No Claude output in training data.** Anthropic's terms don't allow using it to train other models. Claude (Haiku) is only the reference score in the evals. Training data comes from FinTerminal's tools, from generated questions, and from the 2B model's own answers that pass the graders.
- **The graders stay deterministic.** Expected values come from the tools' results in the same run, as today, so a grade holds whatever the market does. An AI grader isn't needed for figures and zones, and would make results noisier.
- **A held-out split, on two axes.** A case is held out if its symbol or its wording is held out. Training and tuning only ever see the dev symbols with the dev wordings, so a held-out gain means the model generalises rather than memorising. The existing ten cases stay as the quick `core` set.
- **The runtime check is generic.** ASK's check step only asks whether the answer's figures and zones are in the tool results. It never knows the question's expected answer, so it can't teach to the test. The graders stay in `evals/` and aren't imported by the app.
- **The adapter loads on Ollama's own model** (`FROM qwen3.5:2b` and `ADAPTER`), which keeps Ollama's tool-calling template for Qwen3.5. Exporting a whole new GGUF model is the fallback, but reports show Qwen3.5 tool calls break with a wrong template.
- **GRPO trains the answer step only.** The prompt is a question plus recorded tool calls and results, the completion is the answer, and the reward is the graders. Choosing the tools is learned in SFT. This keeps RL single-turn, which Unsloth and TRL support on a free GPU. Unsloth can't use vLLM for Qwen3.5, so runs stay small.

## Tasks

### Phase 1: an eval platform

#### Task 1 (#115): Generated eval sets with a held-out split
**Description:** Turn each kind of question in `evals/cases.mjs` into a template with several wordings, and generate cases across about 40 symbols. These are US stocks, ETFs, an index, Swedish shares, a young listing, a currency for DCA to refuse, and unknown tickers. Each case is marked `dev` or `holdout` by a fixed list of held-out symbols and wordings. The ten hand-written cases stay as `core`.

**Acceptance criteria:**
- [x] `npm run eval -- --set core|dev|holdout` runs that set. `core` stays the default, so a plain run still takes about a minute. `--limit N` runs a sample picked the same way every time.
- [x] Generation is deterministic: the same cases each time, about 150–250 in all. Built: 127, with dev 66 and holdout 61, so a local run of each takes about 5 minutes and a Haiku holdout run about 60 conversations. The run prints the count per set and category.
- [x] No held-out symbol or wording appears in a dev case.

**Verification:**
- [ ] Unit tests (off the network) cover the split, the determinism, and each template grading a recorded tool result.
- [ ] A real `--set dev --limit 20` run against :3000.

**Dependencies:** None. **Files:** `evals/cases.mjs`, `evals/templates.mjs` (new), `evals/run.mjs`, tests. **Scope:** M.

#### Task 2 (#116): Experiment reports: compare two runs
**Description:** Record what each run was, and compare two runs case by case, as LangSmith's experiments do, locally.

**Acceptance criteria:**
- [x] Results files also record the set, the git commit, the model, a hash of the prompt and the tools' descriptions, and the date.
- [x] `npm run eval:compare <a> <b>` (by default the last two runs of one set) prints and saves a Markdown report:
  - the score per category;
  - the cases fixed and broken;
  - tool-call accuracy;
  - median and p90 latency.
- [x] `--repeat N` asks each case N times and reports each case's pass rate, to spot flaky cases.

**Verification:**
- [ ] Unit tests compare two recorded runs.
- [ ] A report from two real runs is attached to the PR.

**Dependencies:** Task 1. **Files:** `evals/compare.mjs` (new), `evals/run.mjs`, `package.json`, tests. **Scope:** S–M.

#### Task 3 (#117): Baselines and a regression check
**Description:** Record the scores to beat, and let a run fail when the held-out score drops.

**Acceptance criteria:**
- [x] `evals/BASELINES.md` (committed) gives, for each baseline, the date, commit, model, and score per set and category, with latency.
- [x] Baselines recorded:
  - `qwen3.5:2b` on dev and holdout;
  - Claude Haiku on holdout, about one short conversation per case, on the subscription;
  - optionally `qwen3.5:4b` (see open questions): not recorded, as it needs a 3.3 GB download.
- [x] `npm run eval -- --baseline <file>` exits 1 if the held-out score falls more than a set margin below the baseline. It's a local check: CI can't run the model or reach Yahoo, which the README says.

**Verification:** a real run passes against its own baseline, and fails against a raised one.

**Dependencies:** Tasks 1–2. **Files:** `evals/BASELINES.md`, `evals/run.mjs`, README. **Scope:** S.

### Checkpoint: the platform (Phase 1)
- [ ] CI passes.
- [x] Baselines are in `evals/BASELINES.md`.
- [x] The README's Evals section explains sets, splits and reports.
- [x] `docs/adr/0001-eval-design.md` records the choice of deterministic graders over an AI grader, the two-axis split, and local rather than LangSmith.
- [ ] Review with you before Phase 2.

### Phase 2: agent design

#### Task 4 (#118): ASK as an explicit LangGraph graph, at parity
**Description:** Replace `createAgent` with a `StateGraph` (model ⇄ tools), keeping the tools, prompt, step limit, 4-minute timeout, cancel handling and `/api/ask`'s answer as they are. This is the base for Tasks 5–7, and shows the graph rather than a black box.

**Acceptance criteria:**
- [x] `src/lib/agent.test.ts` passes, with only internals changed.
- [x] The panel works as before.

**Verification:**
- [x] The compare report shows dev and holdout within noise of the Task 3 baseline.
- [x] Checked in the browser.

**Dependencies:** Phase 1. **Files:** `src/lib/agent.ts`, `src/lib/agent.test.ts`, `package.json` (`@langchain/langgraph` as a direct dependency). **Scope:** M.

#### Task 5 (#119): A check step: figures must come from the tools
**Description:** After the model answers, a graph node checks generically that each DCA zone it names and each percentage it states appears in a tool result, within rounding. On a mismatch it retries once, telling the model what didn't match. If the retry still mismatches, the answer is returned flagged.

**Acceptance criteria:**
- [ ] `/api/ask` returns `check: { passed, issues }`. The panel shows a quiet "Figures checked against the tools", or names an unchecked figure.
- [ ] The check's parsing lives in `src/lib`, separate from the graders.

**Verification:**
- [ ] Unit tests: a matched answer, a mismatch then a fixed retry, and a mismatch flagged.
- [ ] The compare report against Task 4 on holdout, including the time the retries cost.
- [x] Checked in the browser.

**Dependencies:** Task 4. **Files:** `src/lib/agent.ts`, `src/lib/grounding.ts` (new), `AskPanel.tsx`, `types.ts`, tests. **Scope:** M.

#### Task 6 (#120): Comparisons done in code
**Description:** `dca_optimizer` and `thesis_check` accept up to three symbols. They return each symbol's result plus a ranking worked out in code: by zone multiple for DCA, by 12-month return for THS. This removes the reasoning the 2B model gets wrong (its one `core` miss). The MCP tools change too, so Claude benefits.

**Acceptance criteria:**
- [ ] A one-symbol call answers exactly as now.
- [ ] Rankings handle ties and failed symbols.
- [ ] The compare templates in Task 1 cover two and three symbols.

**Verification:**
- [ ] Unit tests.
- [ ] The compare category improves on holdout, and `core`'s `dca-compare` passes.

**Dependencies:** Task 4. **Files:** `src/lib/mcpTools.ts`, tests, `evals/templates.mjs`. **Scope:** M.

#### Task 7 (an experiment) (#121): structured answers
**Description:** The model writes its final answer into a JSON schema (Ollama's `format`): figures, zone, yes/no and text. Code then renders it into the panel's answer.

**Acceptance criteria:**
- [ ] Kept only if holdout improves without hurting the answer's wording. Otherwise the branch is closed.
- [ ] Either way, the result is recorded in an ADR. A measured negative result is worth showing too.

**Verification:** the compare report against Tasks 5–6.

**Dependencies:** Tasks 5–6. **Scope:** S–M.

### Checkpoint: agent design (Phase 2)
- [ ] The README has a table of holdout scores: baseline, graph, check step, comparisons in code, and structured answers if kept.
- [ ] `docs/adr/0002-ask-agent-graph.md` is written.
- [ ] Review with you before Phase 3.

### Phase 3: post-training (do Task 8 first: it's the riskiest)

#### Task 8 (#122): Spike: prove the LoRA pipeline end to end
**Description:** Run a tiny SFT (about 50 examples) of `Qwen/Qwen3.5-2B` with Unsloth in a free notebook, as a full-precision LoRA, not 4-bit. Then:
- convert the adapter to GGUF with llama.cpp's `convert_lora_to_gguf.py`;
- `ollama create finterminal-ask:spike` from a Modelfile with `FROM qwen3.5:2b` and `ADAPTER`;
- run it through ASK with `npm run eval -- --model finterminal-ask:spike`.

**Acceptance criteria:**
- [ ] Tool calls still work through ASK.
- [ ] `core` scores within 1 of the base model.
- [ ] The notebook (`training/spike.ipynb`) runs top to bottom on a free GPU.
- [ ] If `ADAPTER` fails, try the fallback (a merged GGUF with a tool-aware template, checked with `ollama show --modelfile`). Record go or no-go in the issue.

**Verification:** the eval output, and `ollama show` for the adapter model.

**Dependencies:** Phase 1 (Phase 2 can run alongside). **Needs you:** to run the notebook signed in to Colab or Kaggle. Claude prepares it and the data. **Scope:** M.

#### Task 9 (#123): Training data from FinTerminal
**Description:** `npm run train:data` asks the base model each dev question (never a held-out symbol or wording) K times at a temperature above 0. It keeps the runs whose tool calls and answer pass every grader, and writes them as chat-format JSONL with the tool calls and results. It also writes the answer-step prompts for GRPO: a question with its recorded tool results.

**Acceptance criteria:**
- [ ] `/api/ask` accepts an optional `temperature` from local tools, validated as `model` is.
- [ ] Stats are printed: kept against asked, per category.
- [ ] The data goes to `training/data/`, which git ignores.
- [ ] There's no Claude output in it.

**Verification:**
- [ ] A unit test that no held-out symbol or wording reaches the data.
- [ ] A real run of about 300 examples.

**Dependencies:** Tasks 1 and 8. **Files:** `evals/train-data.mjs` (new), `src/lib/agent.ts`, `.gitignore`, tests. **Scope:** M.

#### Task 10 (#124): SFT
**Description:** `training/sft.ipynb` trains a LoRA on Task 9's data. The adapter becomes `finterminal-ask:sft`.

**Acceptance criteria:**
- [ ] The notebook records its settings (rank, alpha, epochs, learning rate), the training loss and the time it took.
- [ ] The adapter is evaluated on dev and holdout and compared with the base and with Phase 2's best.

**Verification:** compare reports attached to the PR.

**Dependencies:** Tasks 8–9. **Needs you:** to run the notebook. **Scope:** M.

#### Task 11 (#125): GRPO on the answer step, with the graders as the reward
**Description:** `training/grpo.ipynb` starts from the SFT adapter. Its prompts are questions with recorded tool results, and its rewards are the graders' checks (figures, zones, yes/no, refusals) ported to Python. Shared test vectors make the JavaScript and Python graders agree. The result is `finterminal-ask:grpo`.

**Acceptance criteria:**
- [ ] The reward curve and settings are recorded.
- [ ] The JavaScript and Python graders agree on every shared test vector.
- [ ] Evaluated on holdout against SFT, Phase 2's best and the base.

**Verification:**
- [ ] The test vectors in CI on the JavaScript side.
- [ ] Compare reports.

**Dependencies:** Task 10. **Needs you:** to run the notebook. **Scope:** M–L. If it grows, split the Python port of the graders into its own issue.

#### Task 12 (#126): Results and write-up
**Description:** A README section, "Making a 2B model reliable", with a holdout table for each step:
- the base model;
- the graph;
- the check step;
- comparisons in code;
- SFT;
- GRPO.

It also gives latency, GPU memory and size on disk, plus `docs/adr/0003-post-training.md`.

**Acceptance criteria:**
- [ ] Every number links to a saved run.
- [ ] You decide whether a tuned model becomes ASK's default (`OLLAMA_MODEL`).

**Dependencies:** Tasks 10–11. **Scope:** S.

### Checkpoint: complete
- [ ] All results are in the README and the ADRs.
- [ ] CI passes.
- [ ] `npm run service restart` serves the chosen model.

## Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| A fine-tuned Qwen3.5 loses tool calling in Ollama (reports of template and parser mismatches) | High | Task 8 first. Load the adapter on Ollama's own `qwen3.5:2b` to keep its template. Fall back to a merged GGUF with a checked template, and record a no-go if neither works. |
| Free notebook GPUs (T4, P100) lack bf16, and Unsloth advises against 4-bit for Qwen3.5 | Medium | Task 8 checks a full-precision LoRA in fp16 on a T4. If it fails, try Kaggle or a smaller batch. |
| GRPO is slow without vLLM (not supported for Qwen3.5) | Medium | Train the answer step only, with short completions, a few hundred steps, and one run per session. |
| Teaching to the test | High | The two-axis held-out split, a check step that never sees expected answers, and training data only from dev. Report holdout, not dev. |
| Free GPUs are rationed and sessions end | Medium | The notebooks save checkpoints, and runs fit in one session. Kaggle gives about 30 GPU hours a week. |
| Yahoo rate limits on 200+ cases | Medium | FinTerminal's cache (daily history kept 4 hours), dev and holdout runs kept apart, and `--limit`. |
| Market data changes daily | Low | Graders read the same run's tool results, and the model learns to read tool results, not numbers. Report the date with each run. |
| A tuned model must be retrained when the tools or prompt change | Medium | The prompt and tool hash in each run (Task 2) shows when a model is stale. The notebooks rerun from the data script. |
| Claude usage for Haiku baselines | Low | Haiku only on holdout, and only at checkpoints. |

## Open questions
- Pull `qwen3.5:4b` (3.3 GB) as an extra baseline? It shows what a bigger model buys against tuning a small one.
- Google Colab or Kaggle for the notebooks? Both are free and need you to sign in.
- Publish the adapter and notebooks on Hugging Face for the CV? The base model is Apache 2.0. The training data holds Yahoo-derived figures, so publish the adapter and code, not the data.
- If a tuned model wins, make it ASK's default?
