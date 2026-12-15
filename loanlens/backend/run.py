"""Single-request CLI boundary for structured, synthetic case review."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from src.controller.evaluate_controller import evaluate_docs
from src.controller.upload_controller import Invalid


def unique_pairs(items):
    result = dict(items)
    if len(result) != len(items):
        raise Invalid("Duplicate JSON key.")
    return result


def main():
    try:
        raw = sys.stdin.buffer.read(65537)
        if len(raw) > 65536:
            raise Invalid("Case exceeds 64 KiB.")
        result = evaluate_docs(json.loads(raw.decode("utf8"), object_pairs_hook=unique_pairs))
    except Invalid as exc:
        result = {"error": str(exc)}
    except (ValueError, RecursionError):
        result = {"error": "Invalid UTF-8 JSON case."}
    print(json.dumps(result, separators=(",", ":"), allow_nan=False))


if __name__ == "__main__":
    main()
