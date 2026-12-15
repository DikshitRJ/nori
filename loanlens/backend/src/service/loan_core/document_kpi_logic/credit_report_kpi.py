"""LoanLens descriptive indicators. The band never controls review routing."""
from dataclasses import dataclass
from typing import Optional
from ..utils import indicator


@dataclass
class ScoreBands:
    excellent_min: int = 750
    good_min: int = 700
    fair_min: int = 650

    def band(self, score: Optional[int]) -> str:
        if score is None:
            return "unknown"
        if score >= self.excellent_min:
            return "excellent"
        if score >= self.good_min:
            return "good"
        if score >= self.fair_min:
            return "fair"
        return "poor"


class CreditReportKPIs:
    def __init__(self, bands: ScoreBands | None = None) -> None:
        self.bands = bands or ScoreBands()

    def calculate(self, report):
        p = "/documents/credit/"
        representative = report["score"]
        band = self.bands.band(representative)
        late = ["late30", "late60", "late90"]
        return [
            indicator("creditBand", "Reported score band", band, "category",
                      "LoanLens bands: excellent ≥750, good ≥700, fair ≥650, otherwise poor", p+"score"),
            indicator("monthlyDebt", "Monthly debt payments", report["monthlyDebtCents"],
                      "USD cents", "Reported monthly payments", p+"monthlyDebtCents"),
            indicator("late", "Reported late events", sum(report[k] for k in late),
                      "events", "Sum of reported buckets", *(p+k for k in late)),
            indicator("events", "Collection and bankruptcy events",
                      report["collections"] + report["bankruptcies"], "events",
                      "Collections plus bankruptcies", p+"collections", p+"bankruptcies"),
        ]
