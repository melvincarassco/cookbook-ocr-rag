import uuid

from backend.app.core.schemas import IngredientChunk, PageOCRResult

_NS = uuid.UUID("a2d81f19-4c8b-4a31-9e12-5592b0c82e11")


def chunk_page(
    page: PageOCRResult,
    pdf_name: str,
    chunk_size: int = 700,
    chunk_overlap: int = 120,
) -> list[IngredientChunk]:
    """Split OCR page text into overlapping chunks with page & OCR provenance."""
    cleaned = page.text.strip()
    if not cleaned:
        return []

    pieces: list[str] = []
    if len(cleaned) <= chunk_size:
        pieces = [cleaned]
    else:
        start = 0
        while start < len(cleaned):
            end = min(start + chunk_size, len(cleaned))
            if end < len(cleaned):
                split_at = cleaned.rfind("\n", start + chunk_size // 3, end)
                if split_at == -1:
                    split_at = cleaned.rfind(" ", start + chunk_size // 3, end)
                if split_at != -1:
                    end = split_at
            seg = cleaned[start:end].strip()
            if seg:
                pieces.append(seg)
            if end >= len(cleaned):
                break
            start = max(end - chunk_overlap, start + 1)

    return [
        IngredientChunk(
            chunk_id=str(uuid.uuid5(_NS, f"{pdf_name}:{page.page_number}:{idx}")),
            page_number=page.page_number,
            chunk_index=idx,
            ocr_tier=page.tier_used.value,
            ocr_confidence=page.confidence,
            text=piece,
        )
        for idx, piece in enumerate(pieces)
    ]
