class Summarizer:
    def summarize_json(self, status, findings):
        if not findings:
            return "The packet passed the document checks. A human can now review the evidence."
        prefix = "Packet incomplete." if status == "incomplete" else "Review the packet."
        return prefix + " " + " ".join(f["reason"] for f in findings)
