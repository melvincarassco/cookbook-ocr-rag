import sqlite3
from pathlib import Path

from backend.app.core.schemas import OCRStats, OCRTier, PageOCRResult


class OCRCheckpointStore:
    """Durable SQLite WAL store tracking per-page OCR results for resumable ingestion."""

    def __init__(self, db_path: str = "cookbook_ocr_state.db") -> None:
        if db_path != ":memory:":
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.execute("PRAGMA journal_mode=WAL;")
        self._init_schema()

    def _init_schema(self) -> None:
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS ocr_pages (
                    pdf_name TEXT NOT NULL,
                    page_number INTEGER NOT NULL,
                    tier_used TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    char_count INTEGER NOT NULL,
                    duration_ms REAL NOT NULL,
                    fallback_triggered INTEGER NOT NULL,
                    text TEXT NOT NULL,
                    error TEXT,
                    PRIMARY KEY (pdf_name, page_number)
                )
                """
            )

    def get_completed_pages(self, pdf_name: str) -> set[int]:
        cur = self._conn.execute(
            "SELECT page_number FROM ocr_pages WHERE pdf_name = ? AND tier_used != ?",
            (pdf_name, OCRTier.FAILED.value),
        )
        return {int(row[0]) for row in cur.fetchall()}

    def save_page(self, pdf_name: str, res: PageOCRResult) -> None:
        with self._conn:
            self._conn.execute(
                """
                INSERT INTO ocr_pages (
                    pdf_name, page_number, tier_used, confidence, char_count,
                    duration_ms, fallback_triggered, text, error
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(pdf_name, page_number) DO UPDATE SET
                    tier_used = excluded.tier_used,
                    confidence = excluded.confidence,
                    char_count = excluded.char_count,
                    duration_ms = excluded.duration_ms,
                    fallback_triggered = excluded.fallback_triggered,
                    text = excluded.text,
                    error = excluded.error
                """,
                (
                    pdf_name,
                    res.page_number,
                    res.tier_used.value,
                    res.confidence,
                    res.char_count,
                    res.duration_ms,
                    1 if res.fallback_triggered else 0,
                    res.text,
                    res.error,
                ),
            )

    def list_pages(self, pdf_name: str, limit: int = 400) -> list[PageOCRResult]:
        cur = self._conn.execute(
            """
            SELECT page_number, tier_used, confidence, char_count, text,
                   duration_ms, fallback_triggered, error
            FROM ocr_pages WHERE pdf_name = ?
            ORDER BY page_number ASC LIMIT ?
            """,
            (pdf_name, limit),
        )
        return [
            PageOCRResult(
                page_number=int(r[0]),
                tier_used=OCRTier(str(r[1])),
                confidence=float(r[2]),
                char_count=int(r[3]),
                text=str(r[4]),
                duration_ms=float(r[5]),
                fallback_triggered=bool(r[6]),
                error=r[7],
            )
            for r in cur.fetchall()
        ]

    def stats(self, pdf_name: str) -> OCRStats:
        pages = self.list_pages(pdf_name, limit=1000)
        if not pages:
            return OCRStats()
        by_tier: dict[str, int] = {}
        for p in pages:
            by_tier[p.tier_used.value] = by_tier.get(p.tier_used.value, 0) + 1
        avg_conf = sum(p.confidence for p in pages) / len(pages)
        fallbacks = sum(1 for p in pages if p.fallback_triggered)
        return OCRStats(
            total_pages_processed=len(pages),
            by_tier=by_tier,
            avg_confidence=round(avg_conf, 4),
            fallback_count=fallbacks,
        )

    def close(self) -> None:
        self._conn.close()
