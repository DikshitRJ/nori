# Judge’s guide to CreditMatch

Create two new files using synthetic data. Start with [ordinary.json](../examples/ordinary.json) and change a date, payment amount or reference on both sides for a normal case. For a hard case, change just one side, insert a competing claim, add a second credit or remove evidence. Use a fresh case ID for each file. Keep the same instruction, with only the case ID changing.

> Reconcile this batch. Cite every claim and bank row, show verified and unassigned totals, explain exceptions and request approval to update the mock register for verified registrations only.

## File contract

One UTF-8 JSON object, at most 64 KiB. Each file covers one synthetic INR account. Use exactly these fields.

| Object | Required fields |
| --- | --- |
| Batch | `from`, `to`, `currency` equal to `INR`, `claims` array of 1–30 rows, `bank` array of 0–30 rows |
| Claim | `id`, `registration`, `date`, `ref`, `paise` |
| Bank row | `id`, `kind` equal to `CREDIT` or `REVERSAL`, `date`, `ref`, `paise` |

Use real calendar dates in YYYY-MM-DD format (years 0001–9999). The interval includes both endpoints. Every bank date must lie inside it. A reference is a string of exactly 12 decimal digits, including leading zeros. Only a claim may have a null reference. Amounts are positive integers from 1 to 10,000,000,000 paise. INR 1 equals 100 paise.

IDs and registrations are case-sensitive strings of 1–32 ASCII letters, digits, hyphens or underscores. Row IDs must be unique across both arrays. Each registration describes one intended payment. Multiple claims for that registration must have identical dates, references and amounts. Stop the entire file on any invalid input, including a reversed date interval. Withhold totals and updates.

## Work out the answer without the agent

Apply these rules in order. Once a claim has a verdict, leave it out of later steps.

1. For each registration keep the lowest claim ID in ASCII string order. Label every other submission `duplicate` and cite its retained claim. For instance, C10 precedes C2.
2. Mark a claim outside the interval `outside_coverage`. Then mark any null reference `missing_reference`. Neither can consume a credit.
3. Group remaining claims by reference. If multiple registrations share one reference, mark **all** in that group `contested`, even if just one has the right amount.
4. Look up **all** bank rows with the reference. Any reversal, including a partial or unmatched one, means `reversed`. Otherwise two or more credits mean `ambiguous`. No rows means `not_found` within this extract.
5. For a sole credit, a date or amount mismatch means `conflict`. Show the signed difference, claim paise minus bank paise, which can be zero. An exact reference, date and amount match means `verified`.

Sum the distinct credits used by verified claims. Sum every other CREDIT row separately as gross unassigned paise, including held and reversed credits. Exclude REVERSAL rows from both sums. These totals together must equal all gross credits.

**Full pass** requires every status, reason, claim ID, registration, amount, bank evidence ID and signed difference to agree. Tolerance is zero paise. For a covered claim with a reference, cite all bank rows with that reference, even on a repeat. Otherwise the bank evidence list is empty. Cite unassigned credits by ID as well.

Preview only verified registrations. Without verified claims, expect no proposal. A denial or an expired proposal must leave the register unchanged. After approval, compare the receipt against the verified registrations and total. Repeating the same approved operation must return the same receipt and version.
