class DecisionEngine:
    """Route a document packet to a reviewer, independently of all scores."""

    def make_decision(self, findings):
        if any(f["id"].startswith("missing_") for f in findings):
            return "incomplete"
        return "review" if findings else "ready"
