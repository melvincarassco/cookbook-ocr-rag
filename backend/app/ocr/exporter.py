import json
import sqlite3
from pathlib import Path

import typer
from rich.console import Console

from backend.app.core.config import get_settings

app = typer.Typer(
    help="Export extracted OCR pages from SQLite into clean JSONL for cloud training."
)
console = Console()


def export_ocr_jsonl(
    db_path: str,
    out_path: Path,
    min_chars: int = 40,
    min_confidence: float = 0.0,
) -> int:
    """Export completed, non-empty OCR pages from SQLite WAL store to JSONL."""
    if not Path(db_path).exists():
        raise FileNotFoundError(f"SQLite checkpoint DB not found: {db_path}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        cur = conn.execute(
            """
            SELECT pdf_name, page_number, tier_used, confidence, char_count, text
            FROM ocr_pages
            WHERE tier_used != 'failed'
              AND char_count >= ?
              AND confidence >= ?
            ORDER BY page_number ASC
            """,
            (min_chars, min_confidence),
        )
        rows = cur.fetchall()
    finally:
        conn.close()

    count = 0
    with out_path.open("w", encoding="utf-8") as fh:
        for pdf_name, page_number, tier_used, confidence, char_count, text in rows:
            cleaned = str(text).strip()
            if len(cleaned) < min_chars:
                continue
            record = {
                "pdf_name": str(pdf_name),
                "page_number": int(page_number),
                "tier_used": str(tier_used),
                "confidence": round(float(confidence), 4),
                "char_count": int(char_count),
                "text": cleaned,
            }
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
            count += 1
    return count


@app.command()
def export(
    output: Path = typer.Option(  # noqa: B008
        Path("data/ocr_pages.jsonl"), "--output", "-o", help="Destination JSONL path"
    ),
    db_path: str | None = typer.Option(None, "--db", help="Override SQLite checkpoint DB path"),
    min_chars: int = typer.Option(40, help="Minimum characters per page to include"),
    min_confidence: float = typer.Option(0.0, help="Minimum OCR confidence threshold"),
) -> None:
    """Export checkpointed OCR pages into a clean JSONL file for Google Colab."""
    settings = get_settings()
    resolved_db = db_path or settings.state_db
    written = export_ocr_jsonl(
        db_path=resolved_db,
        out_path=output,
        min_chars=min_chars,
        min_confidence=min_confidence,
    )
    console.print(
        f"[green]Exported {written} pages[/green] from "
        f"[cyan]{resolved_db}[/cyan] -> [cyan]{output}[/cyan]"
    )


def main() -> None:
    app()


if __name__ == "__main__":
    main()
