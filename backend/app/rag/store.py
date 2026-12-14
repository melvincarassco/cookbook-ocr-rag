from typing import Protocol, runtime_checkable

from fastembed import SparseTextEmbedding, TextEmbedding
from qdrant_client import QdrantClient, models

from backend.app.core.schemas import IngredientChunk

DENSE_NAME = "dense"
SPARSE_NAME = "sparse"


@runtime_checkable
class EmbedderProtocol(Protocol):
    def embed_dense(self, texts: list[str]) -> list[list[float]]: ...

    def embed_sparse(self, texts: list[str]) -> list[tuple[list[int], list[float]]]: ...


class FastEmbedder(EmbedderProtocol):
    """Local ONNX dense + BM25 sparse embedder."""

    def __init__(self, dense_model: str, sparse_model: str) -> None:
        self._dense_name = dense_model
        self._sparse_name = sparse_model
        self._dense: TextEmbedding | None = None
        self._sparse: SparseTextEmbedding | None = None

    def embed_dense(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        if self._dense is None:
            self._dense = TextEmbedding(model_name=self._dense_name)
        return [v.tolist() for v in self._dense.embed(texts)]

    def embed_sparse(self, texts: list[str]) -> list[tuple[list[int], list[float]]]:
        if not texts:
            return []
        if self._sparse is None:
            self._sparse = SparseTextEmbedding(model_name=self._sparse_name)
        return [(v.indices.tolist(), v.values.tolist()) for v in self._sparse.embed(texts)]


class CookbookVectorStore:
    """Qdrant hybrid store (dense + BM25 sparse + RRF) for cookbook ingredient chunks."""

    def __init__(
        self,
        client: QdrantClient,
        collection: str,
        dense_dim: int = 384,
        rrf_k: int = 60,
    ) -> None:
        self._client = client
        self._collection = collection
        self._dense_dim = dense_dim
        self._rrf_k = rrf_k

    def ensure_collection(self) -> None:
        existing = {c.name for c in self._client.get_collections().collections}
        if self._collection in existing:
            return
        self._client.create_collection(
            collection_name=self._collection,
            vectors_config={
                DENSE_NAME: models.VectorParams(
                    size=self._dense_dim,
                    distance=models.Distance.COSINE,
                )
            },
            sparse_vectors_config={
                SPARSE_NAME: models.SparseVectorParams(modifier=models.Modifier.IDF)
            },
        )

    def count_chunks(self) -> int:
        self.ensure_collection()
        return int(self._client.count(collection_name=self._collection, exact=True).count)

    def upsert(
        self,
        chunks: list[IngredientChunk],
        dense_vecs: list[list[float]],
        sparse_vecs: list[tuple[list[int], list[float]]],
    ) -> None:
        if not chunks:
            return
        self.ensure_collection()
        points = [
            models.PointStruct(
                id=chunk.chunk_id,
                vector={
                    DENSE_NAME: d,
                    SPARSE_NAME: models.SparseVector(indices=s[0], values=s[1]),
                },
                payload=chunk.model_dump(),
            )
            for chunk, d, s in zip(chunks, dense_vecs, sparse_vecs, strict=True)
        ]
        self._client.upsert(collection_name=self._collection, points=points, wait=True)

    def hybrid_search(
        self,
        query_dense: list[float],
        query_sparse: tuple[list[int], list[float]],
        top_k: int = 5,
    ) -> list[tuple[IngredientChunk, float]]:
        self.ensure_collection()
        limit = max(top_k * 3, 15)
        dense_hits = self._client.query_points(
            collection_name=self._collection,
            query=query_dense,
            using=DENSE_NAME,
            limit=limit,
            with_payload=True,
        ).points
        sparse_hits = self._client.query_points(
            collection_name=self._collection,
            query=models.SparseVector(indices=query_sparse[0], values=query_sparse[1]),
            using=SPARSE_NAME,
            limit=limit,
            with_payload=True,
        ).points

        scores: dict[str, float] = {}
        chunks: dict[str, IngredientChunk] = {}

        for rank, pt in enumerate(dense_hits, start=1):
            c = IngredientChunk.model_validate(pt.payload)
            chunks[c.chunk_id] = c
            scores[c.chunk_id] = scores.get(c.chunk_id, 0.0) + 1.0 / (self._rrf_k + rank)

        for rank, pt in enumerate(sparse_hits, start=1):
            c = IngredientChunk.model_validate(pt.payload)
            chunks[c.chunk_id] = c
            scores[c.chunk_id] = scores.get(c.chunk_id, 0.0) + 1.0 / (self._rrf_k + rank)

        ranked_ids = sorted(scores.keys(), key=lambda cid: scores[cid], reverse=True)[:top_k]
        return [(chunks[cid], round(scores[cid], 4)) for cid in ranked_ids]
