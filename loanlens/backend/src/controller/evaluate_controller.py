from src.controller.upload_controller import upload_documents
from src.service.evaluator_service.evaluator import evaluate


def evaluate_docs(case):
    documents = upload_documents(case)
    return evaluate(case["asOf"], documents)
