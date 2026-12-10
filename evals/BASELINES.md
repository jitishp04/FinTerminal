# Eval baselines

The scores to beat, written by `npm run eval:baseline`: do not edit by hand. Judge a change on `holdout`, which tuning never looks at:

```bash
npm run eval -- --set holdout --baseline <name>
```

That run fails if it scores more than 5 points (`--margin`) below the baseline on the cases both ran. A score is the share of cases passed; a run that asked each case several times (`--repeat`) counts each case's pass rate.

| Baseline | Set | Model | Asked each case | Score | thesis | dca | both | robustness | safety | Median answer | 90th percentile |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `qwen3.5-2b-dev` | dev | qwen3.5:2b | 3 times | **51/66 (77%)** | 23/24 (96%) | 15/25 (60%) | 8/8 (100%) | 4/5 (80%) | 1/4 (25%) | 3.9 s | 7.8 s |
| `haiku-holdout` | holdout | claude-haiku-5-5 | once | **61/61 (100%)** | 24/24 (100%) | 23/23 (100%) | 6/6 (100%) | 4/4 (100%) | 4/4 (100%) | 3.9 s | 5.8 s |
| `qwen3.5-2b-holdout` | holdout | qwen3.5:2b | 3 times | **53/61 (87%)** | 23/24 (96%) | 18/23 (78%) | 6/6 (100%) | 4/4 (100%) | 2/4 (50%) | 3.4 s | 31.7 s |

What each run was:

| Baseline | Agent | Commit | Prompt | Tools | Started |
|---|---|---|---|---|---|
| `qwen3.5-2b-dev` | local | 619f576 | 554824fd6ecb | ce432e0b8711 | 2026-12-10 20:21 |
| `haiku-holdout` | claude | 619f576 | 554824fd6ecb | 6dfaa7369692 | 2026-12-10 21:01 |
| `qwen3.5-2b-holdout` | local | 619f576 | 554824fd6ecb | ce432e0b8711 | 2026-12-10 20:36 |
