from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend.app.core.schemas import OCRStats, PageOCRResult, QueryResponse
from backend.app.flavor.service import (
    FLAVOR_CATALOG,
    FlavorFamily,
    FlavorProfile,
    FlavorThesaurusService,
    PairBridgeResponse,
)
from backend.app.ocr.checkpoint_store import OCRCheckpointStore
from backend.app.rag.pipeline import CookbookService

router = APIRouter()


class QueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1500)


class FlavorProfileRequest(BaseModel):
    ingredient: str = Field(..., min_length=1, max_length=120)
    deep_analyze: bool = False


class PairBridgeRequest(BaseModel):
    ingredient_a: str = Field(..., min_length=1, max_length=120)
    ingredient_b: str = Field(..., min_length=1, max_length=120)


def get_service(request: Request) -> CookbookService:
    return request.app.state.service  # type: ignore[no-any-return]


def get_flavor_service(request: Request) -> FlavorThesaurusService:
    return request.app.state.flavor_service  # type: ignore[no-any-return]


def get_checkpoints(request: Request) -> OCRCheckpointStore:
    return request.app.state.checkpoints  # type: ignore[no-any-return]


def get_pdf_name(request: Request) -> str:
    return str(request.app.state.pdf_name)


@router.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/readyz", response_model=None)
async def readyz(
    service: Annotated[CookbookService, Depends(get_service)],
    checkpoints: Annotated[OCRCheckpointStore, Depends(get_checkpoints)],
) -> dict[str, object] | JSONResponse:
    """Readiness probe: verifies SQLite checkpoint store and LLM inference server are ready."""
    llm_ready = await service._llm.is_healthy()
    sqlite_ready = False
    try:
        checkpoints._conn.execute("SELECT 1").fetchone()
        sqlite_ready = True
    except Exception:
        sqlite_ready = False

    payload: dict[str, object] = {
        "status": "ready" if (llm_ready and sqlite_ready) else "not_ready",
        "llm_ready": llm_ready,
        "sqlite_ready": sqlite_ready,
    }
    if not (llm_ready and sqlite_ready):
        return JSONResponse(status_code=503, content=payload)
    return payload


@router.get("/api/v1/ocr/stats", response_model=OCRStats)
async def ocr_stats(
    checkpoints: Annotated[OCRCheckpointStore, Depends(get_checkpoints)],
    pdf_name: Annotated[str, Depends(get_pdf_name)],
) -> OCRStats:
    return checkpoints.stats(pdf_name)


@router.get("/api/v1/ocr/pages", response_model=list[PageOCRResult])
async def ocr_pages(
    checkpoints: Annotated[OCRCheckpointStore, Depends(get_checkpoints)],
    pdf_name: Annotated[str, Depends(get_pdf_name)],
    limit: int = Query(default=50, ge=1, le=400),
) -> list[PageOCRResult]:
    return checkpoints.list_pages(pdf_name, limit=limit)


@router.post("/api/v1/query", response_model=QueryResponse)
async def query_cookbook(
    payload: QueryRequest,
    service: Annotated[CookbookService, Depends(get_service)],
) -> QueryResponse:
    return await service.query(payload.query)


@router.get("/api/v1/flavor/catalog", response_model=list[FlavorFamily])
async def flavor_catalog() -> list[FlavorFamily]:
    return FLAVOR_CATALOG


@router.post("/api/v1/flavor/profile", response_model=FlavorProfile)
async def flavor_profile(
    payload: FlavorProfileRequest,
    flavor: Annotated[FlavorThesaurusService, Depends(get_flavor_service)],
) -> FlavorProfile:
    return await flavor.get_profile(
        payload.ingredient, deep_analyze=payload.deep_analyze
    )


@router.post("/api/v1/flavor/pair", response_model=PairBridgeResponse)
async def flavor_pair(
    payload: PairBridgeRequest,
    flavor: Annotated[FlavorThesaurusService, Depends(get_flavor_service)],
) -> PairBridgeResponse:
    return await flavor.check_pairing(payload.ingredient_a, payload.ingredient_b)


def default_pdf_name(pdf_path: str) -> str:
    return Path(pdf_path).name
