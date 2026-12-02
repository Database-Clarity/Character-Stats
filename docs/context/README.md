# Working Context & Living Reference Docs

This directory holds compact, separated reference documents so future sessions and post-compaction wakeups can recover current project state, settled design decisions, mechanics specs, and open verification questions without losing context or re-litigating past work.

## Files

| File | Purpose | Update when... |
| --- | --- | --- |
| [STATE.md](STATE.md) | Current branch status, uncommitted work, recent merged PRs, and active blockers | Starting/finishing a branch, merging a PR, or pausing mid-task |
| [DECISIONS.md](DECISIONS.md) | Settled scope, schema, identity, and calculation conventions | A non-trivial product, scope, or data-model decision is made |
| [MECHANICS_SPEC.md](MECHANICS_SPEC.md) | Formulas, hash mappings, passive item census, and stat/movement mechanics | Adding or revising formulas, overrides, curves, or verified item lists |
| [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) | Unresolved mechanics questions, conflicting evidence, and in-game stopwatch tests | A new ambiguity appears or an open question is verified and closed |

## Maintenance rules

- **Keep these files public-safe.** This repository is public; cite only neutral sources (`live game data`, `Bungie Manifest`, `Destiny Data Compendium`, `Clarity`, `community testing`, `in-game testing`) and never include private tooling names or internal binary identifiers.
- **Keep facts separated from hypotheses.** Mark unverified or conflicting mechanics clearly in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) with concrete in-game verification targets rather than stating guesses as settled facts in [MECHANICS_SPEC.md](MECHANICS_SPEC.md).
- **Keep consumer-facing docs in sync.** [docs/DEVELOPMENT.md](../DEVELOPMENT.md), [docs/EDITOR.md](../EDITOR.md), [src/editor/README.md](../../src/editor/README.md), and [README.md](../../README.md) remain the canonical developer/consumer docs; files here are working context and decision memory.
