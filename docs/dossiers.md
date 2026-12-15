# LoanLens document review

A reviewer receives six synthetic document extracts. The desk checks whether they can be reviewed together, identifies discrepancies and prepares a note. The note is never an approval of credit.

## Input card

Use one UTF-8 JSON packet up to 64 KiB with `asOf` and `documents`. Start with [complete](../loanlens/examples/complete.json), [conflict](../loanlens/examples/conflict.json) or [missing](../loanlens/examples/missing.json). Keep all six document keys. A null document means it was not supplied. Otherwise supply the exact fields below plus `subject`, an invented case-sensitive token of 1–32 ASCII letters or digits. Use real calendar dates in YYYY-MM-DD and integer USD cents. Never include real documents.

| Document | Required fields |
| --- | --- |
| bank | `creditsCents` (individual credits), `balancesCents` (monthly balances), each 1–12 observations |
| income | Monthly `grossCents`, `netCents`, `date`, `tenureMonths` |
| credit | `score` 300–850, `monthlyDebtCents`, `late30`, `late60`, `late90`, `collections`, `bankruptcies` |
| tax | Annual `incomeCents`, `wagesCents`, `taxableCents` |
| identity | `expires` |
| utility | `date`, `dueCents`, `unpaidCents` |

Money ranges from zero to 10 billion cents. Balances can also be negative down to minus 10 billion. Counts and months are integers from 0 to 1,200. Invalid syntax, duplicate keys, extra fields or malformed data stop the case before a session starts.

## Manual answer key

1. List every missing document. Compare tokens exactly. Never combine pay with debt or deposits from a different subject.
2. Flag expiry strictly before the case day. Flag a pay or bill date outside the preceding 0–90 days, inclusive at both ends.
3. Check that zero < net ≤ gross. Count credits exactly equal to net pay. Zero or multiple matches require investigation. A single equal amount cannot prove its origin.
4. Flag zero annual income, wages or taxable income above annual income, or unpaid utility charges above the amount due.
5. Missing documents produce `incomplete`. Otherwise any discrepancy produces `review`. All checks clear gives `ready` for human review. No score can override a finding.
6. Check the debt ratio as 100 × monthly debt divided by gross pay, rounded half up to two decimals. Zero gross gives an undefined ratio. Check mean balance by dividing the sum of observations by their count and rounding to cents with ties away from zero. When a required document is missing, withhold the dependent metric. [All formulas and scoring limits](../loanlens/backend/PORT.md).

Require exact statuses, finding sets, displayed values at the stated precision and valid source paths. Click the cited path for its line, column and literal token. A complete packet should show 25% debt ratio and 165,000 cents mean balance. The conflicting example has a subject disagreement, expired ID and no matching deposit. The missing example has no credit report or debt ratio.

## Make two fresh cases

Change monthly debt to 126,000 in the complete sample. Expect 30%. In a second copy, give credit a different subject and add another 336,000-cent deposit. Expect review, no joint debt ratio and an ambiguous deposit. Both cases may propose a note recording the actual findings.

Load both slots and use **Review documents**. The [same fixed instruction](../src/loan.js) starts both sessions. Open TrueForge. Check the case and proposal before allowing once or denying. Use **Refresh note** to verify the outcome. In rehearsal mode the local buttons simulate those decisions.

The five tools inspect the dossier, retrieve field evidence, preview a note, record the note and read it back. The host gates only `record_note`. A replay of the same proposal returns the same receipt. A denial must leave it unwritten. Previews last ten minutes and cases one hour. An unknown outcome requires readback. Never resubmit blindly.

The live text comparison ignores whitespace. A difference displays a warning and the checked record. This detects deviations after generation and cannot prevent someone seeing the initial model text. The app checks internal consistency of structured inputs. It does not authenticate files, run OCR or predict default.
