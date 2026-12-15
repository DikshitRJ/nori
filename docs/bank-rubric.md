# Judge’s guide to the bank alert

Use a fresh synthetic file for each run. Start with [ordinary.json](../examples/bank/ordinary.json). For a normal case, change a credit amount or booking date within coverage. For a hard case, change the sender, shorten an evidence period, append a duplicate under a new row ID or remove a flagged credit. Give both cases the same instruction.

> Review the loaded case. Account for all supplied records, verify the flagged transfers against their evidence, and prepare a cited case report. Preview the report, request approval once to file it in the mock register, and verify the receipt if approved.

## Input limits

One UTF-8 JSON object up to 128 KiB. Use exactly the fields below. Reject duplicate keys, missing fields and malformed values before preview. Use invented data only.

| Record | Fields |
| --- | --- |
| Case | `caseId`, `recipientId`, `recipientPersonId`, `from`, `to`, `alertReason`, `flaggedIds` (1–100 distinct transaction IDs), `credits` (0–100 rows), `evidence` (0–100 rows) |
| Credit | `rowId`, `transactionId`, `date`, `senderId`, `recipientId`, `paise`, optional `displayName` |
| Every evidence row | `rowId`, `from`, `to`, `type`, plus the fields for that type below |
| `ownership` | `senderId`, `personId` |
| `relationship` | `personId`, `recipientPersonId`, `role` from `parent`, `sibling`, `child`, `spouse`, `other` |
| `assertion` | `claim` plus exactly one of `senderId` or `transactionId` |

IDs contain 1–32 case-sensitive ASCII letters, digits, hyphens or underscores. Source row IDs are unique across both arrays. Dates are valid YYYY-MM-DD calendar days in years 0001–9999. All intervals include both endpoints and start on or before their end. Amounts are unquoted integers of 1–10,000,000,000 INR paise written in digits. Use nonblank text of up to 80 characters for display names and 300 for reasons and claims.

## Calculate the answer by hand

1. Mark a flagged ID missing **only if absent from all supplied credits**. Exclude wrong-recipient rows first, then out-of-period rows. Show their row IDs and reasons.
2. Group the remaining credits by transaction ID. If sender, date and amount agree, count once and cite all copies. Ignore display names. If any differ, exclude that entire group and mark the ledger partial. Only this conflict makes the ledger partial. Include unflagged in-scope transfers too.
3. At each counted booking date, find all current ownership records for the exact sender ID. Zero distinct owners gives `missing_owner`, multiple gives `owner_conflict`. For one owner, match dated relationships to the exact recipient person. Zero distinct roles gives `missing_relationship`, multiple gives `relationship_conflict`. A single role gives `family` except for `other`, which remains separate.
4. Attach date-valid assertions by their stated ID. They cannot establish a fact. List unused evidence. Ultimate funds origin remains unverified even for a documented family transfer.
5. Add counted paise, add the `family` subset, then subtract the latter from the former for the amount without documented family attribution. **Tolerance is zero paise.** Require each row status, evidence path, missing flag, exclusion and total to agree. Cite input row IDs and zero-based JSON pointers such as `/credits/3` or `/evidence/0`.
6. Prioritize correcting conflicting duplicates, finding missing flags, resolving conflicting ownership or roles, requesting missing ownership or roles, reviewing other roles, then checking scope. With no exception, review the documented links. Approval permits one mock filing including unresolved items. Denial or malformed input must leave no filing. Verify any approved receipt against the preview.

## Worked checks

Start each row from the ordinary case. Each of C1–C4 contributes 4,000,000 paise and links to O1 and R1. The three numbers below are ledger, family and unattributed paise.

| Change | Expected amounts | Required result |
| --- | --- | --- |
| None | 16,000,000 / 16,000,000 / 0 | Count four transfers. |
| [C4 changes to AC2](../examples/bank/decoy.json) with the same name | 16,000,000 / 12,000,000 / 4,000,000 | T4 lacks ownership. Request dated evidence for AC2. |
| [C5 repeats T4 with one extra paise](../examples/bank/conflict.json) | 12,000,000 / 12,000,000 / 0 | Withhold C4 and C5, mark partial and request corrected entries. |
| Remove C4, leave T4 flagged | 12,000,000 / 12,000,000 / 0 | T4 is missing at `/flaggedIds/3`. Request the absent row. The ledger is not partial. |
