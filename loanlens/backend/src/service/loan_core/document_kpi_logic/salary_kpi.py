"""LoanLens PaystubSimpleKPIs with an explicit as-of day and monthly units."""
from ..utils import age, indicator


class PaystubSimpleKPIs:
    def calculate(self, data, as_of):
        gross_cur, net_cur = data["grossCents"], data["netCents"]
        days_old = age(as_of, data["date"])
        p = "/documents/income/"
        return [
            indicator("gross", "Monthly gross pay", gross_cur, "USD cents", "Reported gross", p+"grossCents"),
            indicator("deductions", "Monthly deductions", gross_cur-net_cur, "USD cents",
                      "Gross pay minus net pay", p+"grossCents", p+"netCents"),
            indicator("payAge", "Pay statement age", days_old, "days", "As of minus pay date", "/asOf", p+"date"),
            indicator("tenure", "Employment tenure", data["tenureMonths"], "months",
                      "Reported tenure", p+"tenureMonths"),
        ]
