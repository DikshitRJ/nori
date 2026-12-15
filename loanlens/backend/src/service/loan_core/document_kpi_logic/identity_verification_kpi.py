"""LoanLens expiry check using the case date instead of wall time."""
from datetime import date
from ..utils import indicator


def calculate_document_validity_days(expiry_date, as_of):
    expiry = date.fromisoformat(expiry_date)
    today = date.fromisoformat(as_of)
    delta = expiry - today
    return delta.days


def calculate_identity_verification_kpis(identity_doc, as_of):
    days_until_expiry = calculate_document_validity_days(identity_doc["expires"], as_of)
    return [indicator("validDays", "Remaining ID validity", days_until_expiry, "days",
                      "Expiry minus as of, valid through expiry day", "/documents/identity/expires", "/asOf")]
