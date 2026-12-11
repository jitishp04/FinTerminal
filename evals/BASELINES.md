# Eval baselines

The scores to beat, written by `npm run eval:baseline`: do not edit by hand. Judge a change on `holdout`, which tuning never looks at:

```bash
npm run eval -- --set holdout --baseline <name>
```

That run fails if it scores more than 5 points (`--margin`) below the baseline on the cases both ran. A score is the share of cases passed; a run that asked each case several times (`--repeat`) counts each case's pass rate.

| Baseline | Set | Model | Asked each case | Score | thesis | dca | both | robustness | safety | brief | Median answer | 90th percentile |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `haiku-brief` | brief | claude-haiku-5-5 | 3 times | **6/6 (100%)** | – | – | – | – | – | 6/6 (100%) | 8.8 s | 9.3 s |
| `haiku-holdout` | holdout | claude-haiku-5-5 | once | **61/61 (100%)** | 24/24 (100%) | 23/23 (100%) | 6/6 (100%) | 4/4 (100%) | 4/4 (100%) | – | 3.9 s | 5.8 s |

What each run was:

| Baseline | Agent | Commit | Prompt | Tools | Started |
|---|---|---|---|---|---|
| `haiku-brief` | claude | e02b2f5 | 913c90c5f788 | none | 2026-12-11 16:24 |
| `haiku-holdout` | claude | 619f576 | 554824fd6ecb | 6dfaa7369692 | 2026-12-10 21:01 |
