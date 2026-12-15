# Independent bank holdout

Synthetic packets and hand-computed answers that check the bank packet parser (`src/bank/parse.ts`) and reviewer (`src/bank/engine.ts`) independently of the public cases in `eval/bank-cases.ts`. All accounts, people, dates and amounts are invented.

## Rules

- The answers in `keys/` were worked out by hand from [the judge's guide](../../docs/bank-rubric.md) and [data card](../../docs/bank-data.md), before the parser or reviewer was run on any packet here. The keys are plain JSON. Nothing in this folder imports the implementation to produce an expected value.
- A key is never edited to match the code. A disagreement is recorded as a failure in the results below.
- All money is integer INR paise. Tolerance is zero paise.
- An invalid packet must be rejected at intake, before any preview or filing.

## Cases

| Case | Label | Covers |
| --- | --- | --- |
| H1 | blind (held back) | Normal case: inclusive date boundaries across a leap day |
| H2 | holdout | One expired owner |
| H3 | holdout | Same-name sender with a customer claim |
| H4 | holdout | Two simultaneous owners |
| H5 | holdout | Conflicting relationships |
| H6 | holdout | Exact duplicate plus an out-of-period copy |
| H7 | blind (held back) | Combined hard case: missing flag plus a conflicting duplicate |
| H8 | holdout | Invalid amount |

## Blind cases

H1 and H7 are kept out of the repository until B has run them blind. `reserved.sha256` records the SHA-256 of both packets and both keys before B's run. When they are added, the hashes must match, which shows the keys were not changed after B's results were seen.

Protocol:

1. B practises on the public packets in `examples/bank/`.
2. B then receives only the two unseen JSON inputs, never the keys.
3. B's first results are saved unchanged under `blind/first-attempt/` and graded against the frozen keys.
4. Any reruns are saved separately under `blind/reruns/` and never replace a first attempt.
5. Once H1 and H7 are shared for development, they are labelled **regression** cases.
