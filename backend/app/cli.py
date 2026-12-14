from pathlib import Path

import typer
from qdrant_client import QdrantClient
from rich.console import Console
from rich.table import Table

from backend.app.core.config import get_settings
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.ocr.engine import MultiTierOCRPipeline
from backend.app.rag.pipeline import CookbookService, OllamaChatClient
from backend.app.rag.store import CookbookVectorStore, FastEmbedder

app = typer.Typer(help="Resumable 3-tier OCR + Hybrid RAG ingestion CLI for scanned PDFs.")
console = Console()


@app.command()
def ingest(
    pdf_path: Path = typer.Argument(..., help="Path to scanned PDF"),  # noqa: B008
    start_page: int = typer.Option(1, help="1-based start page"),
    end_page: int | None = typer.Option(None, help="1-based end page (default: all pages)"),
    force: bool = typer.Option(False, help="Re-OCR already checkpointed pages"),
) -> None:
    """Ingest PDF pages with 3-tier OCR fallback and SQLite checkpointing."""
    if not pdf_path.exists():
        console.print(f"[red]PDF not found: {pdf_path}[/red]")
        raise typer.Exit(code=1)

    settings = get_settings()
    store_db = OCRCheckpointStore(db_path=settings.state_db)
    if settings.qdrant_in_memory:
        q_client = QdrantClient(":memory:")
    elif settings.qdrant_url:
        q_client = QdrantClient(url=settings.qdrant_url)
    else:
        q_client = QdrantClient(path=settings.qdrant_path)
    service = CookbookService(
        settings=settings,
        ocr_pipeline=MultiTierOCRPipeline(settings=settings),
        checkpoint_store=store_db,
        embedder=FastEmbedder(settings.dense_model, settings.sparse_model),
        vector_store=CookbookVectorStore(
            client=q_client,
            collection=settings.collection,
            dense_dim=settings.dense_dimension,
            rrf_k=settings.rrf_k,
        ),
        llm=OllamaChatClient(settings.ollama_base_url, settings.ollama_model),
    )

    console.print(
        f"Ingesting [cyan]{pdf_path.name}[/cyan] (pages {start_page}..{end_page or 'end'})..."
    )
    stats = service.ingest_pdf(
        pdf_path=pdf_path, start_page=start_page, end_page=end_page, force=force
    )

    table = Table(title="OCR Fallback & Ingestion Summary")
    table.add_column("Metric", style="cyan")
    table.add_column("Value", style="green")
    table.add_row("Total Pages Processed", str(stats.total_pages_processed))
    table.add_row("Avg Confidence", f"{stats.avg_confidence:.3f}")
    table.add_row("Fallbacks Triggered", str(stats.fallback_count))
    for tier, count in stats.by_tier.items():
        table.add_row(f"Tier: {tier}", str(count))
    console.print(table)
    store_db.close()


if __name__ == "__main__":
    app()
