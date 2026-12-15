# LoanLens backend adaptation

[Source snapshot](https://github.com/rrahul1011/loanlens_ai/tree/52914547077dce5580da46e0ae15050522fec4e7/backend/src) · [MIT license](../LICENSE) · [Project scope](../ORIGIN.md)

## Live review path

[Nori's case loader](../../src/loan.js) sends the original JSON to [run.py](run.py) once per case. The controller validates it, then the evaluator runs the six document processors for all records present. A null record remains visible as missing evidence. Each worker reads a single request from standard input. It makes no model calls, loads no applicant files and stores no cases.

The evaluator passes the validated scalar fields and their JSON pointers through the LoanLens text chunker. Each field fits a single chunk. The resulting case-local index supplies the exact credit observations for the deposit comparison and resolves every emitted citation. Its keys are full paths, including array indices. A missing pointer fails the evaluation. The Node side independently maps the same pointers back to the uploaded text so reviewers can open the cited line and column.

## Source map

Paths in the first column are relative to `backend/src` in both versions. Line ranges refer to the linked upstream snapshot.

| Module | Reuse and changes |
| --- | --- |
| [controller/upload_controller.py](src/controller/upload_controller.py) | Replaced file upload and case-directory handling with a closed synthetic JSON schema and typed ranges. |
| [controller/evaluate_controller.py](src/controller/evaluate_controller.py) | Retains the evaluation entry point. Passes validated data and a fixed date directly into the evaluator. |
| [service/evaluator_service/evaluator.py](src/service/evaluator_service/evaluator.py) | Rebuilt the six-document merge as an ordered indicator list. Cross-document checks skip comparisons between different subjects. |
| [service/rag_service/chunker.py](src/service/rag_service/chunker.py) | Retains the window configuration, bounds validation, overlapping window loop and text normalization from lines 47–54, 59–99 and 115–123. Replaces disk identifiers, embedding search and model follow-up with exact scalar lookup. |
| [service/summary_service/report_summarizer.py](src/service/summary_service/report_summarizer.py) | Replaces the hosted model prompt with a deterministic summary of the same findings the reviewer sees. |

The following paths sit under `service/loan_core`. The six KPI processors live in its `document_kpi_logic` directory.

| Module | Reuse and changes |
| --- | --- |
| [bank_statement_kpi.py](src/service/loan_core/document_kpi_logic/bank_statement_kpi.py) | Adapts monthly averages from lines 132–138 and 169–183 to individual credits and monthly balances in integer cents. No missing periods are filled in. |
| [salary_kpi.py](src/service/loan_core/document_kpi_logic/salary_kpi.py) | Adapts current gross, net and pay age from lines 35–47. Derives deductions by subtraction and uses the supplied as-of date. |
| [credit_report_kpi.py](src/service/loan_core/document_kpi_logic/credit_report_kpi.py) | Retains the ScoreBands thresholds and method from lines 9–27 and constructor from lines 39–40. Reports debt and event totals separately. |
| [tax_statement_1040_kpi.py](src/service/loan_core/document_kpi_logic/tax_statement_1040_kpi.py) | Adapts annual income divided by twelve and the taxable share from lines 23–53. The denominator must be positive. Removes assumed tax rates. |
| [identity_verification_kpi.py](src/service/loan_core/document_kpi_logic/identity_verification_kpi.py) | Adapts lines 83–99 and 178–188. Keeps the expiry-day difference, with validity inclusive through the last day. |
| [utility_bill_kpi.py](src/service/loan_core/document_kpi_logic/utility_bill_kpi.py) | Adapts balance and billing age from lines 54–73. Does not infer a payment history from one statement. |
| [fraud_engine.py](src/service/loan_core/fraud_engine.py) | Replaces approximate name matching with exact token consistency and checks dates and amounts. No fraud verdict. |
| [loan_metrics.py](src/service/loan_core/loan_metrics.py) | Keeps the recency curve from lines 59–74 and adapts the weighted average at lines 233–245. Document-quality weights are new. No credit-risk model is used. |
| [decision.py](src/service/loan_core/decision.py) | Routes missing records first, then discrepancies, then complete packets without findings. Removes lending thresholds and all credit decisions. |
| [utils.py](src/service/loan_core/utils.py) | Replaces local file helpers with decimal rounding, date differences and source-linked output constructors. |

## Interpreting the optional indicator

The document score puts most weight on the freshness of the two dated statements. A separate comparison checks whether exactly one observed monthly credit equals net pay. Multiple matches require a payment reference and trigger review. Equal amounts alone do not identify the payment's origin. The ID check covers expiry only. Pay freshness contributes 40%, bill freshness 30%, the exact match 20% and current ID validity 10%. These are illustrative weights. The status is calculated independently before scoring. Credit bands, employment tenure, debt and event counts never determine that status.

The score is omitted for incomplete records, ambiguous deposits, conflicting subjects, future issue dates or inconsistent pay, tax or bill amounts. The evaluator preserves the individual findings even when no score is available.

From the repository root, run `python3 -I -B -m unittest discover -s loanlens/backend/tests` to check the CLI, dates, exact arithmetic, missing records, subject isolation and pointer resolution.
