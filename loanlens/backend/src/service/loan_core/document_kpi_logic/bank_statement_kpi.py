"""LoanLens bank averages over already aggregated monthly observations."""
from ..utils import indicator, ratio


class BankStatementKPIs:
    def calculate(self, statement):
        results = []
        for field, key, label in (
            ("creditsCents", "averageCredit", "Average monthly credits"),
            ("balancesCents", "averageBalance", "Average monthly balance"),
        ):
            months = statement[field]
            n_months = max(1, len(months))
            results.append(indicator(key, label, ratio(sum(months), n_months, 0),
                                     "USD cents", "Sum / observations, nearest cent, halves away from zero",
                                     *(f"/documents/bank/{field}/{i}" for i in range(n_months))))
        return results
