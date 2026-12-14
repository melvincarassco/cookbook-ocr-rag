from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from COOKBOOK_* environment variables."""

    model_config = SettingsConfigDict(
        env_prefix="COOKBOOK_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: Literal["dev", "prod", "test"] = "dev"
    pdf_path: str = "/Users/melvin.carassco/LEARN/TheCookBookofIngredients.pdf"
    state_db: str = "cookbook_ocr_state.db"
    qdrant_path: str = "qdrant_storage"
    qdrant_url: str | None = None
    qdrant_in_memory: bool = False
    collection: str = "cookbook_ingredients"

    # 3-Tier OCR Fallback settings
    min_text_chars: int = 50
    min_ocr_confidence: float = 0.55
    ocr_dpi: int = 200
    enable_vision_fallback: bool = True

    # Chunking & retrieval
    chunk_size: int = 700
    chunk_overlap: int = 120
    top_k_retrieval: int = 12
    top_k_context: int = 5
    rrf_k: int = 60

    # Local embeddings & Ollama
    dense_model: str = "BAAI/bge-small-en-v1.5"
    dense_dimension: int = 384
    sparse_model: str = "Qdrant/bm25"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen3:latest"
    ollama_vision_model: str = "qwen2.5vl:latest"
    ollama_timeout_seconds: float = 120.0


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
