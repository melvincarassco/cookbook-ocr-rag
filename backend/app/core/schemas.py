from enum import StrEnum

from pydantic import BaseModel, Field


class OCRTier(StrEnum):
    TEXT_LAYER = "text_layer"
    RAPIDOCR = "rapidocr"
    RAPIDOCR_LOW_CONF = "rapidocr_low_conf"
    OLLAMA_VISION = "ollama_vision"
    TESSERACT = "tesseract"
    FAILED = "failed"


class PageOCRResult(BaseModel):
    page_number: int
    tier_used: OCRTier
    confidence: float
    char_count: int
    text: str
    duration_ms: float
    fallback_triggered: bool = False
    error: str | None = None


class OCRStats(BaseModel):
    total_pages_processed: int = 0
    by_tier: dict[str, int] = Field(default_factory=dict)
    avg_confidence: float = 0.0
    fallback_count: int = 0


class IngredientChunk(BaseModel):
    chunk_id: str
    page_number: int
    chunk_index: int
    ocr_tier: str
    ocr_confidence: float
    text: str


class Citation(BaseModel):
    index: int
    page_number: int
    ocr_tier: str
    ocr_confidence: float
    score: float
    excerpt: str


class QueryResponse(BaseModel):
    query: str
    answer: str
    abstained: bool = False
    citations: list[Citation] = Field(default_factory=list)
    timings_ms: dict[str, float] = Field(default_factory=dict)
