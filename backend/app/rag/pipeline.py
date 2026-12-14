import time
from pathlib import Path
from typing import Protocol, runtime_checkable

import fitz
import httpx

from backend.app.core.config import Settings
from backend.app.core.schemas import Citation, OCRStats, PageOCRResult, QueryResponse
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.ocr.engine import MultiTierOCRPipeline
from backend.app.rag.chunker import chunk_page
from backend.app.rag.store import CookbookVectorStore, EmbedderProtocol

SYSTEM_PROMPT = (
    "You are a culinary ingredients assistant answering questions strictly from "
    "The CookBook of Ingredients.\n"
    "Rules:\n"
    "1. Answer using ONLY the numbered context passages below.\n"
    "2. Cite page numbers inline as [1], [2], etc.\n"
    "3. If the context does not contain the answer, say: "
    '"I do not have enough information in the indexed cookbook pages to answer this."'
)


@runtime_checkable
class ChatLLMProtocol(Protocol):
    async def is_healthy(self) -> bool: ...

    async def chat(self, system_prompt: str, user_prompt: str) -> str: ...


class OllamaChatClient(ChatLLMProtocol):
    def __init__(self, base_url: str, model: str, timeout: float = 120.0) -> None:
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout

    async def is_healthy(self) -> bool:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                r = await client.get(f"{self._base_url}/api/tags")
                return r.status_code == 200
        except Exception:
            return False

    async def chat(self, system_prompt: str, user_prompt: str) -> str:
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(
                f"{self._base_url}/api/chat",
                json={
                    "model": self._model,
                    "stream": False,
                    "options": {"temperature": 0.1},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            resp.raise_for_status()
            return str(resp.json().get("message", {}).get("content", "")).strip()


class CookbookService:
    """Coordinates resumable 3-tier OCR ingestion and hybrid RAG querying."""

    def __init__(
        self,
        settings: Settings,
        ocr_pipeline: MultiTierOCRPipeline,
        checkpoint_store: OCRCheckpointStore,
        embedder: EmbedderProtocol,
        vector_store: CookbookVectorStore,
        llm: ChatLLMProtocol,
    ) -> None:
        self._settings = settings
        self._ocr = ocr_pipeline
        self._checkpoints = checkpoint_store
        self._embedder = embedder
        self._store = vector_store
        self._llm = llm

    def ingest_pdf(
        self,
        pdf_path: Path,
        start_page: int = 1,
        end_page: int | None = None,
        force: bool = False,
    ) -> OCRStats:
        pdf_name = pdf_path.name
        completed = set() if force else self._checkpoints.get_completed_pages(pdf_name)

        with fitz.open(pdf_path) as doc:
            total = len(doc)
            last_page = min(end_page or total, total)
            for page_num in range(max(1, start_page), last_page + 1):
                if page_num in completed:
                    continue
                page = doc[page_num - 1]
                res: PageOCRResult = self._ocr.process_page(page=page, page_number=page_num)
                self._checkpoints.save_page(pdf_name, res)

                chunks = chunk_page(
                    page=res,
                    pdf_name=pdf_name,
                    chunk_size=self._settings.chunk_size,
                    chunk_overlap=self._settings.chunk_overlap,
                )
                if chunks:
                    texts = [c.text for c in chunks]
                    dense = self._embedder.embed_dense(texts)
                    sparse = self._embedder.embed_sparse(texts)
                    self._store.upsert(chunks=chunks, dense_vecs=dense, sparse_vecs=sparse)

        return self._checkpoints.stats(pdf_name)

    async def query(self, query_text: str) -> QueryResponse:
        t0 = time.perf_counter()
        t_emb = time.perf_counter()
        q_dense = self._embedder.embed_dense([query_text])[0]
        q_sparse = self._embedder.embed_sparse([query_text])[0]
        embed_ms = round((time.perf_counter() - t_emb) * 1000, 2)

        t_ret = time.perf_counter()
        hits = self._store.hybrid_search(
            query_dense=q_dense,
            query_sparse=q_sparse,
            top_k=self._settings.top_k_context,
        )
        retrieve_ms = round((time.perf_counter() - t_ret) * 1000, 2)

        if not hits:
            return QueryResponse(
                query=query_text,
                answer=(
                    "I do not have enough information in the indexed cookbook pages to answer this."
                ),
                abstained=True,
                citations=[],
                timings_ms={
                    "embed_ms": embed_ms,
                    "retrieve_ms": retrieve_ms,
                    "total_ms": round((time.perf_counter() - t0) * 1000, 2),
                },
            )

        context_blocks: list[str] = []
        citations: list[Citation] = []
        for idx, (chunk, score) in enumerate(hits, start=1):
            context_blocks.append(
                f"[{idx}] (Page {chunk.page_number} | OCR: {chunk.ocr_tier})\n{chunk.text}"
            )
            citations.append(
                Citation(
                    index=idx,
                    page_number=chunk.page_number,
                    ocr_tier=chunk.ocr_tier,
                    ocr_confidence=chunk.ocr_confidence,
                    score=score,
                    excerpt=chunk.text[:220] + ("..." if len(chunk.text) > 220 else ""),
                )
            )

        user_prompt = (
            "Context:\n" + "\n\n---\n\n".join(context_blocks) + f"\n\nQuestion: {query_text}"
        )
        t_gen = time.perf_counter()
        answer = await self._llm.chat(system_prompt=SYSTEM_PROMPT, user_prompt=user_prompt)
        gen_ms = round((time.perf_counter() - t_gen) * 1000, 2)

        return QueryResponse(
            query=query_text,
            answer=answer,
            abstained=False,
            citations=citations,
            timings_ms={
                "embed_ms": embed_ms,
                "retrieve_ms": retrieve_ms,
                "generate_ms": gen_ms,
                "total_ms": round((time.perf_counter() - t0) * 1000, 2),
            },
        )
