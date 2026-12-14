# Implementation plan: running your own copy in one command

Tracked as GitHub issue #164 in milestone **M10 Run your own copy**. Written 14 December 2026. The previous plan, for the daily brief, is `tasks/plan-daily-brief.md` (M9, done).

## Overview
After `git clone`, one command, `npm run setup`, gets anyone a working FinTerminal with their own keys:
- It checks Node and installs.
- It asks for the three free keys, with where to get each, and checks that they work.
- It writes `.env.local`, then builds and starts.

Each person's keys stay on their own PC, and FinTerminal stays a localhost app: CLAUDE.md's "Never deployed" rule is unchanged.

## What was dropped
A public demo was planned too: the app on made-up prices and real SEC and FRED snapshots, hosted on Vercel, with links from each panel to its code. It was dropped on 14 December 2026, before any of it was built. Its issues, #165 to #169, are closed as not planned and keep its design, if it ever comes back.

## Architecture decisions
- **Plain Node with no dependencies**, so it runs before `npm ci`, on Windows, macOS and Linux.
- **The parts that decide things are pure functions with tests:** merging `.env.local`, reading a key check's answer, and picking a free port. The prompts and commands are a thin layer over them.
- **Keys are never printed.** A key already in `.env.local` shows as "set", and Enter keeps it.
- **Each key is checked with one request:**
  - FRED: a series lookup;
  - Finnhub: a quote;
  - SEC: its company list, with the User-Agent.

  A key that fails is still saved if you want it, and the reason is shown. A check that can't connect says so, rather than calling the key wrong.
- **It starts on the first free port from 3000.** The background server may already hold 3000.

## Task list
- [ ] **Task 1: `npm run setup`** (#164)
  - **Acceptance:**
    - From a fresh clone, `npm run setup` checks for Node 22 or later and installs dependencies.
    - It asks for `SEC_USER_AGENT`, `FRED_API_KEY` and `FINNHUB_API_KEY` one at a time, with what each unlocks and where to get it. Enter skips one.
    - It checks each key with one request and says whether it works. It writes `.env.local`, keeping values already there unless you replace them.
    - It builds and starts, and prints the address and how to connect Claude Code to `/api/mcp`.
    - The README's Setup section leads with it; the manual steps stay below as the alternative.
  - **Verification:** tests for the env merge, the key checks with `fetch` stubbed, and the port choice. A fresh clone in a temporary folder on this PC, run start to finish with real keys. The keys are not printed, and the folder is deleted afterwards. Lint, typecheck, build.
  - **Files:** `scripts/setup.mjs`, `scripts/setup.test.mjs`, `package.json`, `README.md`, `CLAUDE.md`.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| It breaks on macOS or Linux, which nobody here runs | Medium | Plain Node, with npm run the same way on each. CI (Linux) runs its tests. The README says it's tested on Windows |
| A key is printed or logged | High | Keys are never echoed. A test checks that the output holds no key |
