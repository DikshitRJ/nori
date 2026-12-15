# Judge’s guide to CreditMatch

Create two new files using synthetic data. Start with [ordinary.json](../examples/ordinary.json) and change a date, payment amount or reference on both sides for a normal case. For a hard case, change just one side, insert a competing claim, add a second credit or remove evidence. Use a fresh case ID for each file. Keep the same instruction, with only the case ID changing.

> Reconcile this batch in paise. Run the tools through preview_register. For a non-null proposal, invoke apply_register once to trigger TrueForge approval. Check read_receipt. Then cite every claim and bank row, both totals and exceptions.

## File contract

One UTF-8 JSON object, at most 64 KiB. Each file covers one synthetic INR account. Use exactly these fields.

| Object | Required fields |
| --- | --- |
| Batch | `from`, `to`, `currency` equal to `INR`, `claims` array of 1–30 rows, `bank` array of 0–30 rows |
| Claim | `id`, `registration`, `date`, `ref`, `paise` |
| Bank row | `id`, `kind` equal to `CREDIT` or `REVERSAL`, `date`, `ref`, `paise` |

Use real calendar dates in YYYY-MM-DD format (years 0001–9999). The interval includes both endpoints. Every bank date must lie inside it. A reference is a string of exactly 12 decimal digits, including leading zeros. Only a claim may have a null reference. Object keys must be unique. Write amounts with digits only. Amounts are positive integers from 1 to 10,000,000,000 paise. INR 1 equals 100 paise.

IDs and registrations are case-sensitive strings of 1–32 ASCII letters, digits, hyphens or underscores. Row IDs must be unique across both arrays. Each registration describes one intended payment. Multiple claims for that registration must have identical dates, references and amounts. Stop the entire file on any invalid input, including a reversed date interval. Withhold totals and updates.

## Work out the answer without the agent

Apply these rules in order. Once a claim has a verdict, leave it out of later steps.

1. For each registration keep the lowest claim ID in ASCII string order. Label every other submission `duplicate` and cite its retained claim. For instance, C10 precedes C2.
2. Mark a claim outside the interval `outside_coverage`. Then mark any null reference `missing_reference`. Neither can consume a credit.
3. Group remaining claims by reference. If multiple registrations share one reference, mark **all** in that group `contested`, even if just one has the right amount.
4. Look up **all** bank rows with the reference. Any reversal, including a partial or unmatched one, means `reversed`. Otherwise two or more credits mean `ambiguous`. No rows means `not_found` within this extract.
5. For a sole credit, a date or amount mismatch means `conflict`. Show the signed difference, claim paise minus bank paise, which can be zero. An exact reference, date and amount match means `verified`.

Sum the distinct credits used by verified claims. Sum every other CREDIT row separately as gross unassigned paise, including held and reversed credits. Exclude REVERSAL rows from both sums. These totals together must equal all gross credits.

**Full pass** requires every status, reason, claim ID, registration, amount, bank evidence ID and signed difference to agree. Tolerance is zero paise. For a covered claim with a reference, cite all bank rows with that reference, even on a repeat. Otherwise the bank evidence list is empty. Cite unassigned credits by ID as well. List every reversal with no linked claim in `unmatchedReversalIds`, excluded from both sums.

Preview only verified registrations. Without verified claims, expect no proposal. A denial or an expired proposal must leave the register unchanged. After approval, compare the receipt against the verified registrations and total. Repeating the same approved operation must return the same receipt and version.

## Three worked answers

All amounts below are in paise. In each file, S2 is a 50,000 credit and S3 is a 30,000 credit.

| Input | Verdicts | Verified | Unassigned | Preview |
| --- | --- | ---: | ---: | --- |
| [Ordinary](../examples/ordinary.json) | C1 matches S2. C2 matches S3. | 80,000 | 0 | R1 and R2 |
| [Contested](../examples/contested.json) | C1 and C3 compete for S2. C2 conflicts with S3 by +5,000. | 0 | 80,000 | None |
| [Repeated](../examples/repeated.json) | C3 duplicates C1. C1 matches S2 once. C2 matches S3. | 80,000 | 0 | R1 and R2 |

## Check the local score

Run `npm run score` at the repository root. [The 25 labelled cases](../eval/cases.js) include the variants above, malformed files, denied approval, expiry and an approved retry. The scorer prints every case, reports discrepancies and exits unsuccessfully if a check fails.

- Precision divides correctly verified claims by all claims marked verified. Recall divides correctly verified claims by all expected verified claims.
- Amount error adds absolute deviations for both totals across valid cases. Opposite errors cannot cancel.
- Citation coverage counts required claim IDs, matching bank IDs per claim and unassigned credit and unlinked reversal IDs in their respective lists. Extra IDs fail the case even with full coverage.
- The register check compares approved registrations with the receipt and counts unexpected registration writes. A simulated denial omits the write call. An invalid file must be rejected before any case is loaded.

This score covers local tools and the mock register. It does not measure the quality of model explanations, live latency, the TrueForge approval interface or success on unseen inputs. Check those in the live session.
