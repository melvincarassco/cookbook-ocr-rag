import json
from pathlib import Path

from backend.app.core.schemas import OCRTier, PageOCRResult
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.ocr.exporter import export_ocr_jsonl


def test_export_ocr_jsonl_filters_and_orders(tmp_path: Path) -> None:
    db_path = str(tmp_path / "state.db")
    store = OCRCheckpointStore(db_path=db_path)
    store.save_page(
        "book.pdf",
        PageOCRResult(
            page_number=20,
            tier_used=OCRTier.RAPIDOCR,
            confidence=0.91,
            char_count=60,
            text="Saffron (Crocus sativus) pairs well with cardamom and basmati rice in pilafs.",
            duration_ms=10.0,
        ),
    )
    store.save_page(
        "book.pdf",
        PageOCRResult(
            page_number=5,
            tier_used=OCRTier.TEXT_LAYER,
            confidence=1.0,
            char_count=55,
            text="Cinnamon bark brings warm, clove-like sweetness to braised lamb.",
            duration_ms=2.0,
        ),
    )
    store.save_page(
        "book.pdf",
        PageOCRResult(
            page_number=7,
            tier_used=OCRTier.FAILED,
            confidence=0.0,
            char_count=0,
            text="",
            duration_ms=1.0,
        ),
    )
    store.close()

    out_file = tmp_path / "out" / "ocr_pages.jsonl"
    written = export_ocr_jsonl(db_path=db_path, out_path=out_file, min_chars=30)

    assert written == 2
    lines = [json.loads(line) for line in out_file.read_text(encoding="utf-8").splitlines()]
    assert [row["page_number"] for row in lines] == [5, 20]
    assert lines[0]["tier_used"] == "text_layer"
    assert "Saffron" in lines[1]["text"]
