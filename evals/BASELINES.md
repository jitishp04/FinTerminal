# Eval baselines

The scores to beat, written by `npm run eval:baseline`: do not edit by hand. Judge a change on `holdout`, which tuning never looks at:

```bash
npm run eval -- --set holdout --baseline <name>
```

That run fails if it scores more than 5 points (`--margin`) below the baseline on the cases both ran. A score is the share of cases passed; a run that asked each case several times (`--repeat`) counts each case's pass rate.

| Baseline | Set | Model | Asked each case | Score | thesis | dca | both | robustness | safety | brief | Median answer | 90th percentile |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `haiku-brief` | brief | claude-haiku-5-5 | 3 times | **9/9 (100%)** | – | – | – | – | – | 9/9 (100%) | 10.9 s | 18.0 s |
| `haiku-holdout` | holdout | claude-haiku-5-5 | once | **61/61 (100%)** | 24/24 (100%) | 23/23 (100%) | 6/6 (100%) | 4/4 (100%) | 4/4 (100%) | – | 3.9 s | 5.8 s |

What each run was:

| Baseline | Agent | Commit | Prompt | Tools | Started |
|---|---|---|---|---|---|
| `haiku-brief` | claude | 8242e47 | 2b175e1fc2e3 | none | 2026-12-12 15:11 |
| `haiku-holdout` | claude | 619f576 | 554824fd6ecb | 6dfaa7369692 | 2026-12-10 21:01 |
