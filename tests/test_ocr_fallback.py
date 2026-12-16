from pathlib import Path

import fitz
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from backend.app.api.main import create_app
from backend.app.core.config import Settings
from backend.app.core.schemas import OCRTier
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.ocr.engine import FallbackOCRProtocol, MultiTierOCRPipeline, RapidOCREngine
from backend.app.rag.pipeline import ChatLLMProtocol, CookbookService
from backend.app.rag.store import CookbookVectorStore, EmbedderProtocol


class StubRapidOCR(RapidOCREngine):
    def __init__(self, text: str, conf: float, fail: bool = False) -> None:
        super().__init__()
        self._text = text
        self._conf = conf
        self._fail = fail

    def run(self, image_bytes: bytes) -> tuple[str, float]:
        if self._fail:
            raise RuntimeError("rapidocr crash")
        return self._text, self._conf


class StubFallbackOCR(FallbackOCRProtocol):
    def __init__(self, text: str, conf: float, fail: bool = False) -> None:
        self._text = text
        self._conf = conf
        self._fail = fail
        self.calls = 0

    def extract(self, image_bytes: bytes, page_number: int) -> tuple[str, float, OCRTier]:
        self.calls += 1
        if self._fail:
            raise RuntimeError("fallback unavailable")
        return self._text, self._conf, OCRTier.OLLAMA_VISION


class FakeEmbedder(EmbedderProtocol):
    def __init__(self, dim: int = 16) -> None:
        self._dim = dim

    def embed_dense(self, texts: list[str]) -> list[list[float]]:
        out: list[list[float]] = []
        for t in texts:
            v = [0.0] * self._dim
            for tok in t.lower().split():
                v[sum(ord(c) for c in tok) % self._dim] += 1.0
            norm = sum(x * x for x in v) ** 0.5 or 1.0
            out.append([x / norm for x in v])
        return out

    def embed_sparse(self, texts: list[str]) -> list[tuple[list[int], list[float]]]:
        out: list[tuple[list[int], list[float]]] = []
        for t in texts:
            counts: dict[int, float] = {}
            for tok in t.lower().split():
                idx = sum(ord(c) for c in tok) % 5000
                counts[idx] = counts.get(idx, 0.0) + 1.0
            keys = sorted(counts.keys())
            out.append((keys, [counts[k] for k in keys]))
        return out


class FakeLLM(ChatLLMProtocol):
    async def is_healthy(self) -> bool:
        return True

    async def chat(self, system_prompt: str, user_prompt: str) -> str:
        return "Saffron threads are harvested from Crocus sativus and steeped in warm liquid [1]."


def _create_blank_pdf(path: Path, pages: int = 2) -> None:
    doc = fitz.open()
    for _ in range(pages):
        doc.new_page()
    doc.save(str(path))
    doc.close()


def test_ocr_fallback_triggers_on_low_confidence_and_resumes(tmp_path: Path) -> None:
    pdf_path = tmp_path / "scanned.pdf"
    _create_blank_pdf(pdf_path, pages=2)

    settings = Settings(
        env="test",
        pdf_path=str(pdf_path),
        state_db=str(tmp_path / "state.db"),
        qdrant_in_memory=True,
        dense_dimension=16,
        min_text_chars=20,
        min_ocr_confidence=0.60,
    )
    # Primary returns low confidence (0.35 < 0.60) -> triggers Tier-2 fallback!
    fallback = StubFallbackOCR(
        text="Saffron Crocus sativus spice notes and culinary uses.", conf=0.82
    )
    ocr = MultiTierOCRPipeline(
        settings=settings,
        primary_ocr=StubRapidOCR(text="noisy text", conf=0.35),
        fallback_ocr=fallback,
    )
    cp = OCRCheckpointStore(db_path=settings.state_db)
    svc = CookbookService(
        settings=settings,
        ocr_pipeline=ocr,
        checkpoint_store=cp,
        embedder=FakeEmbedder(16),
        vector_store=CookbookVectorStore(QdrantClient(":memory:"), "test", dense_dim=16),
        llm=FakeLLM(),
    )

    stats = svc.ingest_pdf(pdf_path, start_page=1, end_page=2)
    assert stats.total_pages_processed == 2
    assert stats.fallback_count == 2
    assert stats.by_tier[OCRTier.OLLAMA_VISION.value] == 2
    assert fallback.calls == 2

    # Second run resumes and skips already-completed pages
    svc.ingest_pdf(pdf_path, start_page=1, end_page=2)
    assert fallback.calls == 2
    cp.close()


async def test_api_query_and_ocr_stats(tmp_path: Path) -> None:
    pdf_path = tmp_path / "scanned.pdf"
    _create_blank_pdf(pdf_path, pages=1)
    settings = Settings(
        env="test",
        pdf_path=str(pdf_path),
        state_db=str(tmp_path / "api.db"),
        qdrant_in_memory=True,
        dense_dimension=16,
        min_text_chars=20,
    )
    cp = OCRCheckpointStore(db_path=settings.state_db)
    ocr = MultiTierOCRPipeline(
        settings=settings,
        primary_ocr=StubRapidOCR(
            text="Saffron threads are harvested from Crocus sativus.", conf=0.91
        ),
        fallback_ocr=StubFallbackOCR("", 0.0, fail=True),
    )
    svc = CookbookService(
        settings=settings,
        ocr_pipeline=ocr,
        checkpoint_store=cp,
        embedder=FakeEmbedder(16),
        vector_store=CookbookVectorStore(QdrantClient(":memory:"), "test", dense_dim=16),
        llm=FakeLLM(),
    )
    svc.ingest_pdf(pdf_path, start_page=1, end_page=1)

    app = create_app(settings=settings, service=svc, checkpoints=cp)
    client = TestClient(app)

    assert client.get("/healthz").status_code == 200
    ready = client.get("/readyz")
    assert ready.status_code == 200
    assert ready.json() == {"status": "ready", "llm_ready": True, "sqlite_ready": True}
    assert client.get("/api/v1/ocr/stats").json()["total_pages_processed"] == 1
    assert len(client.get("/api/v1/ocr/pages").json()) == 1

    resp = client.post("/api/v1/query", json={"query": "How is saffron harvested?"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["citations"][0]["page_number"] == 1
    assert body["citations"][0]["ocr_tier"] == "rapidocr"
    cp.close()


def test_garbled_text_layer_falls_back_to_rapidocr(tmp_path: Path) -> None:
    pdf_path = tmp_path / "garbled_layer.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "1OOg S@ffr0n 2OOml cr3am w@rm st0ck")
    doc.save(pdf_path)
    doc.close()

    settings = Settings(env="test", min_text_chars=20, min_ocr_confidence=0.6)
    pipeline = MultiTierOCRPipeline(
        settings=settings,
        primary_ocr=StubRapidOCR(
            text="100g Saffron 200ml cream warm stock", conf=0.93
        ),
        fallback_ocr=StubFallbackOCR("", 0.0, fail=True),
    )

    doc_read = fitz.open(pdf_path)
    result = pipeline.process_page(doc_read[0], page_number=1)
    doc_read.close()

    assert result.tier_used == OCRTier.RAPIDOCR
    assert "Saffron" in result.text


class UnhealthyLLM(FakeLLM):
    async def is_healthy(self) -> bool:
        return False


def test_readyz_returns_503_when_llm_unavailable(tmp_path: Path) -> None:
    pdf_path = tmp_path / "empty.pdf"
    _create_blank_pdf(pdf_path, pages=1)
    settings = Settings(
        env="test",
        pdf_path=str(pdf_path),
        state_db=str(tmp_path / "readyz.db"),
        qdrant_in_memory=True,
        dense_dimension=16,
    )
    cp = OCRCheckpointStore(db_path=settings.state_db)
    svc = CookbookService(
        settings=settings,
        ocr_pipeline=MultiTierOCRPipeline(
            settings=settings,
            primary_ocr=StubRapidOCR("ok", 0.9),
            fallback_ocr=StubFallbackOCR("", 0.0, fail=True),
        ),
        checkpoint_store=cp,
        embedder=FakeEmbedder(16),
        vector_store=CookbookVectorStore(QdrantClient(":memory:"), "test", dense_dim=16),
        llm=UnhealthyLLM(),
    )
    client = TestClient(create_app(settings=settings, service=svc, checkpoints=cp))
    assert client.get("/healthz").status_code == 200
    resp = client.get("/readyz")
    assert resp.status_code == 503
    assert resp.json() == {"status": "not_ready", "llm_ready": False, "sqlite_ready": True}
    cp.close()
