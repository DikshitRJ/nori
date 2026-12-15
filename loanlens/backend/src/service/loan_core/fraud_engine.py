"""Cross-document consistency checks on synthetic identifiers and exact cents."""
from .utils import finding
from ...controller.upload_controller import SCHEMA


class FraudDetectionEngine:
    def check(self, docs, kpi):
        findings = []
        subjects = []
        for key in SCHEMA:
            if docs[key] is None:
                findings.append(finding("missing_" + key, f"Missing {key} record.",
                                        f"Request the {key} record.", "/documents/" + key))
            else:
                subjects.append(key)
        if len({docs[key]["subject"] for key in subjects}) > 1:
            findings.append(finding("subjectMismatch", "Subject tokens disagree.",
                                    "Separate records by subject and verify the correct packet.",
                                    *(f"/documents/{key}/subject" for key in subjects)))
        if "validDays" in kpi and kpi["validDays"] < 0:
            findings.append(finding("expiredId", "Identity record expired.", "Request a current record.",
                                    "/documents/identity/expires", "/asOf"))
        for key, tag in (("income", "payAge"), ("utility", "billAge")):
            if tag in kpi and not 0 <= kpi[tag] <= 90:
                findings.append(finding(tag + "Issue", f"The {key} date is future or too old.",
                                        "Request a current dated record.", f"/documents/{key}/date", "/asOf"))
        income = docs["income"]
        if income and not 0 < income["netCents"] <= income["grossCents"]:
            findings.append(finding("payConflict", "Monthly pay is zero or net exceeds gross.",
                                    "Check gross and net amounts.", "/documents/income/netCents",
                                    "/documents/income/grossCents"))
        if "depositMatches" in kpi:
            credit_fields = [f"/documents/bank/creditsCents/{i}" for i in range(len(docs["bank"]["creditsCents"]))]
            if kpi["depositMatches"] == 0:
                findings.append(finding("depositMismatch", "No credit equals monthly net pay.",
                                        "Request a matching deposit record.",
                                        "/documents/income/netCents", *credit_fields))
            elif kpi["depositMatches"] > 1:
                findings.append(finding("ambiguousDeposit", "Several credits equal monthly net pay.",
                                        "Request a payment reference before linking a credit.",
                                        "/documents/income/netCents", *credit_fields))
        tax = docs["tax"]
        if tax and (not tax["incomeCents"] or max(tax["wagesCents"], tax["taxableCents"]) > tax["incomeCents"]):
            findings.append(finding("taxConflict", "Annual income is zero or less than wages or taxable income.",
                                    "Check the annual figures.", "/documents/tax/incomeCents",
                                    "/documents/tax/wagesCents", "/documents/tax/taxableCents"))
        bill = docs["utility"]
        if bill and bill["unpaidCents"] > bill["dueCents"]:
            findings.append(finding("billConflict", "Outstanding amount exceeds total due.",
                                    "Check the utility statement.", "/documents/utility/dueCents",
                                    "/documents/utility/unpaidCents"))
        return findings
