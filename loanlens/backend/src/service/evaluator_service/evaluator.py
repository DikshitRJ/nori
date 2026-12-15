"""LoanLens evaluator with ephemeral, case-local evidence retrieval."""
from ..loan_core.document_kpi_logic.bank_statement_kpi import BankStatementKPIs
from ..loan_core.document_kpi_logic.credit_report_kpi import CreditReportKPIs
from ..loan_core.document_kpi_logic.identity_verification_kpi import calculate_identity_verification_kpis
from ..loan_core.document_kpi_logic.salary_kpi import PaystubSimpleKPIs
from ..loan_core.document_kpi_logic.tax_statement_1040_kpi import IncomeKPI
from ..loan_core.document_kpi_logic.utility_bill_kpi import UtilityKPI
from ..loan_core.utils import ratio, indicator
from ..loan_core.fraud_engine import FraudDetectionEngine
from ..loan_core.loan_metrics import DocumentScorer
from ..loan_core.decision import DecisionEngine
from ..rag_service.chunker import EvidenceIndex
from ..summary_service.report_summarizer import Summarizer


def evaluate(as_of, docs):
    processors = {
        "bank": BankStatementKPIs().calculate,
        "income": lambda d: PaystubSimpleKPIs().calculate(d, as_of),
        "credit": CreditReportKPIs().calculate,
        "tax": IncomeKPI().calculate,
        "identity": lambda d: calculate_identity_verification_kpis(d, as_of),
        "utility": lambda d: UtilityKPI().calculate(d, as_of),
    }
    rows = []
    for key, process in processors.items():
        if docs[key] is not None:
            rows.extend(process(docs[key]))

    income, bank, credit = docs["income"], docs["bank"], docs["credit"]
    evidence = EvidenceIndex({"asOf": as_of, "documents": docs})
    if income and bank and income["subject"] == bank["subject"]:
        credits = evidence.numeric_series("/documents/bank/creditsCents")
        rows.append(indicator("depositMatches", "Credits equal to net pay",
                              sum(c == income["netCents"] for c in credits.values()), "matches",
                              "Count exact amounts only. A match does not prove origin.",
                              "/documents/income/netCents",
                              *credits))
    if income and credit and income["subject"] == credit["subject"]:
        dti = ratio(100 * credit["monthlyDebtCents"], income["grossCents"])
        rows.append(indicator("dti", "Debt to gross income", dti, "%",
                              "100 × monthly debt / gross monthly pay. Half up to 2 decimals, undefined at zero.",
                              "/documents/credit/monthlyDebtCents", "/documents/income/grossCents"))
    findings = FraudDetectionEngine().check(docs, {r["id"]: r["value"] for r in rows})
    status = DecisionEngine().make_decision(findings)
    rows.extend(DocumentScorer().score(rows, findings))
    for row in [*rows, *findings]:
        row["sources"] = list(evidence.retrieve(row["sources"]))
    return dict(status=status, summary=Summarizer().summarize_json(status, findings),
                indicators=rows, findings=findings)
