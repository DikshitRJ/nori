"""LoanLens intake adapted to six exact JSON schemas. No files or live data."""
import re
from datetime import date


class Invalid(ValueError):
    pass


SCHEMA = {
    "bank": "creditsCents balancesCents",
    "income": "grossCents netCents date tenureMonths",
    "credit": "score monthlyDebtCents late30 late60 late90 collections bankruptcies",
    "tax": "incomeCents wagesCents taxableCents",
    "identity": "expires",
    "utility": "date dueCents unpaidCents",
}


def shape(value, fields, path):
    if not isinstance(value, dict) or set(value) != set(fields):
        raise Invalid(f"{path} requires exactly {', '.join(fields)}.")


def check_date(value, path):
    if isinstance(value, str):
        try:
            if date.fromisoformat(value).isoformat() == value:
                return
        except ValueError:
            pass
    raise Invalid(f"{path} must be a calendar date in YYYY-MM-DD format.")


def number(value, path, minimum=0, maximum=10**10):
    if type(value) is not int or not minimum <= value <= maximum:
        raise Invalid(f"{path} requires an integer from {minimum} to {maximum}.")


def upload_documents(case):
    shape(case, ["asOf", "documents"], "Case")
    check_date(case["asOf"], "/asOf")
    docs = case["documents"]
    shape(docs, SCHEMA, "/documents")
    for key, fields in SCHEMA.items():
        doc = docs[key]
        if doc is None:
            continue
        root = "/documents/" + key
        shape(doc, ["subject", *fields.split()], root)
        if not isinstance(doc["subject"], str) or not re.fullmatch("[a-zA-Z0-9]{1,32}", doc["subject"]):
            raise Invalid(root + "/subject requires a synthetic alphanumeric token of 1 to 32 characters.")
        for field in fields.split():
            path = root + "/" + field
            value = doc[field]
            if key == "bank":
                if not isinstance(value, list) or not 1 <= len(value) <= 12:
                    raise Invalid(f"{path} requires 1 to 12 observations.")
                for i, item in enumerate(value):
                    number(item, f"{path}/{i}", -(10**10) if field == "balancesCents" else 0)
            elif field in ("expires", "date"):
                check_date(value, path)
            elif field == "score":
                number(value, path, 300, 850)
            elif field.endswith("Cents"):
                number(value, path)
            else:
                number(value, path, 0, 1200)
    return docs
