"""Run with python3 -I -B -m unittest discover -s loanlens/backend/tests."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.controller.evaluate_controller import evaluate_docs
from src.controller.upload_controller import Invalid
from src.service.rag_service.chunker import ChunkingConfig, RawDocument, TextChunker


def sample(name="complete"):
    return json.loads((ROOT.parent / "examples" / (name + ".json")).read_text())


def values(report):
    return {item["id"]: item["value"] for item in report["indicators"]}


class ReviewTest(unittest.TestCase):
    def setUp(self):
        self.case = sample()
        self.docs = self.case["documents"]

    def test_input_to_indicators(self):
        report = evaluate_docs(self.case)
        self.assertEqual(report["status"], "ready")
        self.assertEqual(report["findings"], [])
        self.assertEqual(values(report), dict(
            averageCredit=229700, averageBalance=165000, gross=420000, deductions=84000,
            payAge=15, tenure=36, creditBand="good", monthlyDebt=105000, late=0, events=0,
            taxMonthly=420000, taxableShare=83.33, wages=5040000, validDays=603, billAge=16,
            billPaid=6400, depositMatches=1, dti=25, documentScore=100))

    def test_traceability(self):
        for name in ("complete", "missing", "conflict"):
            case = sample(name)
            report = evaluate_docs(case)
            for row in report["indicators"] + report["findings"]:
                self.assertTrue(row["sources"])
                for ptr in row["sources"]:
                    self.assertTrue(ptr.startswith("/"))
                    value = case
                    for field in ptr[1:].split("/"):
                        value = value[int(field)] if isinstance(value, list) else value[field]
                    self.assertNotIsInstance(value, (dict, list))

    def test_review_collects_all_issues(self):
        report = evaluate_docs(sample("conflict"))
        self.assertEqual(report["status"], "review")
        self.assertEqual([f["id"] for f in report["findings"]],
                         ["subjectMismatch", "expiredId", "depositMismatch"])
        self.assertNotIn("documentScore", values(report))

    def test_one_cent_gap_survives_rounded_average(self):
        self.docs["bank"]["creditsCents"][1] -= 1
        report = evaluate_docs(self.case)
        self.assertEqual(report["status"], "review")
        self.assertEqual(values(report)["averageCredit"], 229700)
        self.assertEqual(values(report)["documentScore"], 80)

    def test_missing_records(self):
        for key in self.docs:
            case = sample()
            case["documents"][key] = None
            report = evaluate_docs(case)
            self.assertEqual(report["status"], "incomplete")
            self.assertNotIn("documentScore", values(report))
            self.assertEqual(report["findings"][0]["sources"], ["/documents/" + key])
        self.case["documents"] = dict.fromkeys(self.docs)
        self.assertEqual(evaluate_docs(self.case)["indicators"], [])

    def test_identifiers_are_exact(self):
        self.docs["credit"]["subject"] = "test01"
        report = evaluate_docs(self.case)
        self.assertNotIn("dti", values(report))
        self.assertEqual(report["findings"][0]["id"], "subjectMismatch")

    def test_date_boundaries(self):
        self.docs["identity"]["expires"] = self.case["asOf"]
        self.docs["income"]["date"] = "2026-09-17"
        report = evaluate_docs(self.case)
        self.assertEqual(report["status"], "ready")
        self.assertEqual(values(report)["documentScore"], 84)
        self.docs["income"]["date"] = "2026-09-16"
        self.assertEqual(evaluate_docs(self.case)["status"], "review")
        self.docs["utility"]["date"] = "2026-12-17"
        self.assertNotIn("documentScore", values(evaluate_docs(self.case)))

    def test_inconsistent_figures(self):
        self.docs["income"]["grossCents"] = 0
        self.docs["tax"]["incomeCents"] = 0
        self.docs["utility"]["unpaidCents"] = 6401
        report = evaluate_docs(self.case)
        self.assertEqual([f["id"] for f in report["findings"]], ["payConflict", "taxConflict", "billConflict"])
        self.assertIsNone(values(report)["dti"])
        self.assertIsNone(values(report)["taxableShare"])
        self.assertNotIn("documentScore", values(report))

    def test_credit_history_cannot_change_document_status_or_score(self):
        self.docs["credit"].update(score=300, late30=50, bankruptcies=3, collections=4)
        report = evaluate_docs(self.case)
        self.assertEqual(report["status"], "ready")
        self.assertEqual(values(report)["documentScore"], 100)
        self.assertEqual(values(report)["events"], 7)

    def test_invalid_fields(self):
        for key, field, value in [
                ("bank", "creditsCents", [True]), ("income", "date", "2026-02-29"),
                ("bank", "balancesCents", [1] * 13), ("tax", "incomeCents", "100"),
                ("credit", "score", 851), ("identity", "subject", "A B"),
                ("utility", "dueCents", -1), ("tax", "extra", 5)]:
            case = sample()
            case["documents"][key][field] = value
            with self.assertRaises(Invalid):
                evaluate_docs(case)

    def test_chunked_provenance(self):
        chunks = TextChunker(config=ChunkingConfig(5, 2)).chunk_documents([RawDocument("/x", "abcdefgh")])
        self.assertEqual([c.text for c in chunks], ["abcde", "defgh"])
        self.assertEqual([c.source for c in chunks], ["/x", "/x"])

    def test_cli_one_response_per_input(self):
        for raw in (b'{"x":1,"x":2}', b'null', b'[]', b'{', b'x' * 65537, b'\xff'):
            proc = subprocess.run([sys.executable, "-I", "-B", str(ROOT / "run.py")],
                                  input=raw, capture_output=True, check=True)
            self.assertEqual(proc.stderr, b"")
            self.assertEqual(list(json.loads(proc.stdout)), ["error"])

    def test_foreign_bank_subject_cannot_supply_payment_match(self):
        self.docs["bank"]["subject"] = "OTHER"
        result = evaluate_docs(self.case)
        self.assertNotIn("depositMatches", values(result))
        self.assertNotIn("documentScore", values(result))
        self.assertEqual(result["status"], "review")

    def test_duplicate_net_credits_are_ambiguous_even_if_other_amounts_differ(self):
        self.docs["bank"]["creditsCents"].append(336000)
        result = evaluate_docs(self.case)
        self.assertEqual(result["status"], "review")
        self.assertEqual(values(result)["depositMatches"], 2)
        self.assertNotIn("documentScore", values(result))
        self.assertEqual([f["id"] for f in result["findings"]], ["ambiguousDeposit"])
        self.assertEqual(result["findings"][0]["sources"], [
            "/documents/income/netCents", "/documents/bank/creditsCents/0",
            "/documents/bank/creditsCents/1", "/documents/bank/creditsCents/2",
        ])

    def test_foreign_income_suppresses_both_cross_document_indicators(self):
        self.docs["income"]["subject"] = "OTHER"
        result = evaluate_docs(self.case)
        self.assertEqual([f["id"] for f in result["findings"]], ["subjectMismatch"])
        self.assertFalse({"dti", "depositMatches", "documentScore"} & values(result).keys())
