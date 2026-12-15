from decimal import Decimal, ROUND_HALF_UP
from datetime import date


def ratio(n, d, digits=2):
    if not d:
        return None
    value = (Decimal(n) / d).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    return float(value) if digits else int(value)


def age(as_of, issued):
    return (date.fromisoformat(as_of) - date.fromisoformat(issued)).days


def indicator(key, label, value, unit, formula, *sources):
    return dict(id=key, label=label, value=value, unit=unit, formula=formula, sources=list(sources))


def finding(key, reason, next_step, *sources):
    return dict(id=key, reason=reason, next=next_step, sources=list(sources))
