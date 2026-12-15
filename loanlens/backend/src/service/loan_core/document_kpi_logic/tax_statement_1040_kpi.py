"""LoanLens annual-to-monthly conversion and taxable-income ratio."""
from ..utils import indicator, ratio


class IncomeKPI:
    def calculate(self, data):
        total_income = data["incomeCents"]
        taxable_income = data["taxableCents"]
        gross_monthly_income = ratio(total_income, 12, 0)
        taxable_income_ratio = ratio(100 * taxable_income, total_income)
        p = "/documents/tax/"
        return [
            indicator("taxMonthly", "Monthly equivalent of annual income", gross_monthly_income,
                      "USD cents", "Annual income / 12, rounded half up", p+"incomeCents"),
            indicator("taxableShare", "Taxable share", taxable_income_ratio, "%",
                      "100 × taxable / annual income, half up to 2 decimals. Undefined at zero.",
                      p+"taxableCents", p+"incomeCents"),
            indicator("wages", "Annual wages", data["wagesCents"], "USD cents", "Reported wages", p+"wagesCents"),
        ]
