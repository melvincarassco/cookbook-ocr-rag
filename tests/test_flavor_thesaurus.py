import json
from pathlib import Path

import fitz
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from backend.app.api.main import create_app
from backend.app.core.config import Settings
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.ocr.engine import MultiTierOCRPipeline
from backend.app.rag.pipeline import ChatLLMProtocol, CookbookService
from backend.app.rag.store import CookbookVectorStore
from tests.test_ocr_fallback import FakeEmbedder, StubFallbackOCR, StubRapidOCR


class FlavorStubLLM(ChatLLMProtocol):
    async def is_healthy(self) -> bool:
        return True

    async def chat(self, system_prompt: str, user_prompt: str) -> str:
        if "Pair:" in user_prompt:
            return json.dumps(
                {
                    "ingredient_a": "Saffron",
                    "ingredient_b": "Cardamom",
                    "compatibility_score": 0.92,
                    "shared_notes": ["floral", "warm spice"],
                    "explanation": (
                        "Both share sweet floral terpenes that elevate rice and custards."
                    ),
                    "suggested_dish": "Saffron & cardamom infused basmati pilaf",
                }
            )
        return json.dumps(
            {
                "ingredient": "Saffron",
                "flavor_notes": ["floral", "honeyed", "earthy"],
                "classic_pairings": [
                    {"ingredient": "Cardamom", "affinity": 0.92, "bridge": "warm floral notes"},
                    {"ingredient": "Rice", "affinity": 0.95, "bridge": "absorbs golden infusion"},
                ],
                "surprising_pairings": [
                    {"ingredient": "White Chocolate", "affinity": 0.81, "bridge": "honeyed aroma"}
                ],
                "substitutes": ["Turmeric (color)", "Safflower"],
                "culinary_tip": "Steep threads in warm liquid for 15 minutes before cooking.",
            }
        )


def test_flavor_thesaurus_profile_and_pair_endpoints(tmp_path: Path) -> None:
    pdf_path = tmp_path / "cookbook.pdf"
    doc = fitz.open()
    doc.new_page()
    doc.save(str(pdf_path))
    doc.close()

    settings = Settings(
        env="test",
        pdf_path=str(pdf_path),
        state_db=str(tmp_path / "flv.db"),
        qdrant_in_memory=True,
        dense_dimension=16,
        min_text_chars=20,
    )
    cp = OCRCheckpointStore(db_path=settings.state_db)
    ocr = MultiTierOCRPipeline(
        settings=settings,
        primary_ocr=StubRapidOCR(
            text="Saffron pairs warmly with cardamom, rice, and white chocolate.", conf=0.92
        ),
        fallback_ocr=StubFallbackOCR("", 0.0, fail=True),
    )
    svc = CookbookService(
        settings=settings,
        ocr_pipeline=ocr,
        checkpoint_store=cp,
        embedder=FakeEmbedder(16),
        vector_store=CookbookVectorStore(QdrantClient(":memory:"), "test", dense_dim=16),
        llm=FlavorStubLLM(),
    )
    svc.ingest_pdf(pdf_path, start_page=1, end_page=1)

    client = TestClient(create_app(settings=settings, service=svc, checkpoints=cp))

    assert client.get("/api/v1/flavor/catalog").status_code == 200
    assert len(client.get("/api/v1/flavor/catalog").json()) == 6

    # Fast path uses catalog + Qdrant citations without calling LLM
    fast = client.post("/api/v1/flavor/profile", json={"ingredient": "Saffron"})
    assert fast.status_code == 200
    assert fast.json()["ingredient"] == "Saffron"
    assert "floral" in fast.json()["flavor_notes"]

    # Deep analyze path invokes LLM and caches in SQLite
    prof = client.post(
        "/api/v1/flavor/profile", json={"ingredient": "Saffron", "deep_analyze": True}
    )
    assert prof.status_code == 200
    body = prof.json()
    assert body["ingredient"] == "Saffron"
    assert "floral" in body["flavor_notes"]
    assert body["classic_pairings"][0]["ingredient"] == "Cardamom"
    assert body["citations"][0]["page_number"] == 1

    pair = client.post(
        "/api/v1/flavor/pair",
        json={"ingredient_a": "Saffron", "ingredient_b": "Cardamom"},
    )
    assert pair.status_code == 200
    pbody = pair.json()
    assert pbody["compatibility_score"] == 0.92
    assert "floral" in pbody["shared_notes"]
    cp.close()
