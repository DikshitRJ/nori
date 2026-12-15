"""LoanLens UtilityKPI with reproducible billing recency."""
from ..utils import age, indicator


class UtilityKPI:
    def calculate(self, data, as_of):
        unpaid_balance = data["unpaidCents"]
        days_old = age(as_of, data["date"])
        p = "/documents/utility/"
        return [
            indicator("billAge", "Utility bill age", days_old, "days", "As of minus bill date", "/asOf", p+"date"),
            indicator("billPaid", "Utility amount covered", data["dueCents"] - unpaid_balance,
                      "USD cents", "Total due minus outstanding", p+"dueCents", p+"unpaidCents"),
        ]
