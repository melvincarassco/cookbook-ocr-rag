from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from qdrant_client import QdrantClient

from backend.app.api.routes import default_pdf_name, router
from backend.app.core.config import Settings, get_settings
from backend.app.flavor.service import FlavorThesaurusService
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.ocr.engine import MultiTierOCRPipeline
from backend.app.rag.pipeline import CookbookService, OllamaChatClient
from backend.app.rag.store import CookbookVectorStore, FastEmbedder


def create_app(
    settings: Settings | None = None,
    service: CookbookService | None = None,
    checkpoints: OCRCheckpointStore | None = None,
    flavor_service: FlavorThesaurusService | None = None,
) -> FastAPI:
    cfg = settings or get_settings()

    def _init(target: FastAPI) -> None:
        cp = checkpoints or OCRCheckpointStore(db_path=cfg.state_db)
        if service is not None:
            svc = service
            flv = flavor_service or FlavorThesaurusService(
                embedder=svc._embedder,
                vector_store=svc._store,
                llm=svc._llm,
                cache_db_path=cfg.state_db,
            )
        else:
            if cfg.qdrant_in_memory:
                q_client = QdrantClient(":memory:")
            elif cfg.qdrant_url:
                q_client = QdrantClient(url=cfg.qdrant_url)
            else:
                q_client = QdrantClient(path=cfg.qdrant_path)
            embedder = FastEmbedder(cfg.dense_model, cfg.sparse_model)
            vstore = CookbookVectorStore(
                client=q_client,
                collection=cfg.collection,
                dense_dim=cfg.dense_dimension,
                rrf_k=cfg.rrf_k,
            )
            llm = OllamaChatClient(cfg.ollama_base_url, cfg.ollama_model)
            svc = CookbookService(
                settings=cfg,
                ocr_pipeline=MultiTierOCRPipeline(settings=cfg),
                checkpoint_store=cp,
                embedder=embedder,
                vector_store=vstore,
                llm=llm,
            )
            flv = flavor_service or FlavorThesaurusService(
                embedder=embedder,
                vector_store=vstore,
                llm=llm,
                cache_db_path=cfg.state_db,
            )
        target.state.checkpoints = cp
        target.state.service = svc
        target.state.flavor_service = flv
        target.state.pdf_name = default_pdf_name(cfg.pdf_path)

    @asynccontextmanager
    async def lifespan(target: FastAPI) -> AsyncIterator[None]:
        if not hasattr(target.state, "service"):
            _init(target)
        yield

    app = FastAPI(
        title="Cookbook OCR RAG",
        version="0.1.0",
        description="3-tier OCR fallback + Qdrant hybrid RAG for scanned PDFs.",
        lifespan=lifespan,
    )
    if service is not None and checkpoints is not None:
        _init(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(router)
    return app


app = create_app()


def run() -> None:
    uvicorn.run("backend.app.api.main:app", host="0.0.0.0", port=8095, reload=False)
