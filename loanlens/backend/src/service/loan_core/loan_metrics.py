"""LoanLens weighted averaging, repurposed exclusively for evidence freshness and agreement."""
from .utils import indicator


class DocumentScorer:
    def _score_income(self, days_old):
        """
        Scores income recency (how recent the paystub is).
        More recent = higher score.
        """
        if days_old is None or days_old < 0:
            return None
        if days_old <= 45:
            return 100
        if days_old <= 90:
            return 100 - (days_old - 45) * (40 / 45)   # 100 → 60
        if days_old <= 180:
            return 60 - (days_old - 90) * (30 / 90)    # 60 → 30
        if days_old <= 365:
            return 30 - (days_old - 180) * (20 / 185)  # 30 → 10
        return 0

    def score(self, rows, findings):
        blocked = {"ambiguousDeposit", "subjectMismatch", "payConflict", "taxConflict", "billConflict"}
        if any(f["id"] in blocked or f["id"].startswith("missing_") for f in findings):
            return []
        metrics = {r["id"]: r for r in rows}
        scores = {
            "payAge": self._score_income(metrics["payAge"]["value"]),
            "billAge": self._score_income(metrics["billAge"]["value"]),
            "depositMatches": 100 if metrics["depositMatches"]["value"] else 0,
            "validDays": 100 if metrics["validDays"]["value"] >= 0 else 0,
        }
        if None in scores.values():
            return []
        weights = {"payAge": 40, "billAge": 30, "depositMatches": 20, "validDays": 10}
        total_w = 0
        total_s = 0
        for name, score in scores.items():
            w = weights[name]
            total_w += w
            total_s += w * score
        paths = dict.fromkeys(p for name in scores for p in metrics[name]["sources"])
        formula = ("40% pay freshness + 30% bill freshness + 20% deposit match + 10% valid ID. "
                   "Checks score 100 or 0. Freshness is 100 through day 45, then linear through "
                   "(90,60), (180,30), (365,10), then 0. Round final to two decimals.")
        return [indicator("documentScore", "Document quality only", round(total_s / total_w, 2),
                          "points", formula, *paths)]
