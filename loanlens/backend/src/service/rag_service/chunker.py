"""LoanLens TextChunker with per-scalar provenance in place of embeddings."""
import re
from dataclasses import dataclass
from typing import Iterable, List


@dataclass
class RawDocument:
    path: str
    text: str


@dataclass
class DocumentChunk:
    source: str
    index: int
    text: str


@dataclass
class ChunkingConfig:
    """Holds chunking hyperparameters.

    Controls size, overlap, normalisation, and base strategies."""

    chunk_size: int = 800
    chunk_overlap: int = 160


class TextChunker:
    """Simple whitespace-normalising chunker for RawDocuments.

    Uses deterministic chunk IDs and minimal dependencies."""

    def __init__(self, *, config: ChunkingConfig | None = None) -> None:
        """Initialise the chunker and validate configuration."""
        self.config = config or ChunkingConfig()
        if self.config.chunk_size <= 0:
            raise ValueError("chunk_size must be positive")
        if self.config.chunk_overlap < 0:
            raise ValueError("chunk_overlap cannot be negative")
        if self.config.chunk_overlap >= self.config.chunk_size:
            raise ValueError("chunk_overlap must be smaller than chunk_size")

    def chunk_documents(self, documents: Iterable[RawDocument]) -> List[DocumentChunk]:
        """Split each RawDocument into DocumentChunks.

        Returns a flat list ready for pointer retrieval."""
        chunks: List[DocumentChunk] = []
        for document in documents:
            chunks.extend(self._chunk_single_document(document))
        return chunks

    # ------------------------------------------------------------------ #
    def _chunk_single_document(self, document: RawDocument) -> List[DocumentChunk]:
        """Chunk a single document according to the configured window."""
        cleaned = self._normalise_text(document.text)
        if not cleaned:
            return []

        results: List[DocumentChunk] = []
        cursor = 0
        index = 0
        size = self.config.chunk_size
        overlap = self.config.chunk_overlap

        while cursor < len(cleaned):
            end = min(len(cleaned), cursor + size)
            snippet = cleaned[cursor:end].strip()
            if snippet:
                results.append(DocumentChunk(document.path, index, snippet))
            index += 1
            if end >= len(cleaned):
                break
            cursor = max(0, end - overlap)
        return results

    def _normalise_text(self, text: str) -> str:
        """Collapse whitespace so chunk boundaries stay predictable."""
        return re.sub(r"\s+", " ", text).strip()


def leaves(value, path=""):
    if isinstance(value, dict):
        for key, item in value.items():
            yield from leaves(item, path + "/" + key)
    elif isinstance(value, list):
        for i, item in enumerate(value):
            yield from leaves(item, f"{path}/{i}")
    else:
        yield RawDocument(path, "null" if value is None else str(value))


class EvidenceIndex:
    """The input schema only allows short scalar values and fixed field names."""

    def __init__(self, case):
        self.index = {c.source: c.text for c in TextChunker().chunk_documents(leaves(case))}

    def retrieve(self, paths):
        return {p: self.index[p] for p in paths}

    def numeric_series(self, path):
        # Use exact scalar addresses. Prefixes always end at a path boundary.
        return {p: int(value) for p, value in self.index.items() if p.startswith(path + "/")}
