import json

from pydantic import BaseModel, Field

from backend.app.core.schemas import Citation
from backend.app.rag.pipeline import ChatLLMProtocol
from backend.app.rag.store import CookbookVectorStore, EmbedderProtocol

FLAVOR_PROFILE_PROMPT = """You are a culinary flavor scientist building a Flavor Thesaurus
strictly from The CookBook of Ingredients passages below.
Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "ingredient": "<name>",
  "flavor_notes": ["<note1>", "<note2>", "<note3>"],
  "classic_pairings": [
    {"ingredient": "<name>", "affinity": 0.9, "bridge": "<shared flavor note or culinary reason>"}
  ],
  "surprising_pairings": [
    {"ingredient": "<name>", "affinity": 0.78, "bridge": "<why this contrast works>"}
  ],
  "substitutes": ["<sub1>", "<sub2>"],
  "culinary_tip": "<1 concise sentence grounded in the passages>"
}"""

PAIR_BRIDGE_PROMPT = """You are a culinary flavor scientist explaining why two ingredients
pair together, grounded in The CookBook of Ingredients passages below.
Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "ingredient_a": "<A>",
  "ingredient_b": "<B>",
  "compatibility_score": 0.88,
  "shared_notes": ["<note1>", "<note2>"],
  "explanation": "<2 concise sentences explaining the flavor bridge and technique>",
  "suggested_dish": "<1 concise dish or preparation idea>"
}"""


class PairingItem(BaseModel):
    ingredient: str
    affinity: float = Field(ge=0.0, le=1.0)
    bridge: str


class FlavorProfile(BaseModel):
    ingredient: str
    flavor_notes: list[str] = Field(default_factory=list)
    classic_pairings: list[PairingItem] = Field(default_factory=list)
    surprising_pairings: list[PairingItem] = Field(default_factory=list)
    substitutes: list[str] = Field(default_factory=list)
    culinary_tip: str = ""
    citations: list[Citation] = Field(default_factory=list)


class PairBridgeResponse(BaseModel):
    ingredient_a: str
    ingredient_b: str
    compatibility_score: float = Field(ge=0.0, le=1.0)
    shared_notes: list[str] = Field(default_factory=list)
    explanation: str
    suggested_dish: str
    citations: list[Citation] = Field(default_factory=list)


def _extract_json(raw: str) -> dict[str, object]:
    stripped = raw.strip()
    if stripped.startswith("```"):
        lines = [ln for ln in stripped.splitlines() if not ln.strip().startswith("```")]
        stripped = "\n".join(lines).strip()
    start = stripped.find("{")
    end = stripped.rfind("}")
    if start != -1 and end != -1 and end > start:
        stripped = stripped[start : end + 1]
    parsed = json.loads(stripped)
    if not isinstance(parsed, dict):
        raise ValueError("Expected JSON object from LLM")
    return parsed


class FlavorThesaurusService:
    """Extracts structured flavor profiles and ingredient pairing bridges from Qdrant."""

    def __init__(
        self,
        embedder: EmbedderProtocol,
        vector_store: CookbookVectorStore,
        llm: ChatLLMProtocol,
        top_k: int = 6,
    ) -> None:
        self._embedder = embedder
        self._store = vector_store
        self._llm = llm
        self._top_k = top_k

    def _retrieve_context(self, query: str) -> tuple[str, list[Citation]]:
        q_dense = self._embedder.embed_dense([query])[0]
        q_sparse = self._embedder.embed_sparse([query])[0]
        hits = self._store.hybrid_search(
            query_dense=q_dense,
            query_sparse=q_sparse,
            top_k=self._top_k,
        )
        blocks: list[str] = []
        citations: list[Citation] = []
        for idx, (chunk, score) in enumerate(hits, start=1):
            blocks.append(f"[{idx}] (Page {chunk.page_number})\n{chunk.text}")
            citations.append(
                Citation(
                    index=idx,
                    page_number=chunk.page_number,
                    ocr_tier=chunk.ocr_tier,
                    ocr_confidence=chunk.ocr_confidence,
                    score=score,
                    excerpt=chunk.text[:200] + ("..." if len(chunk.text) > 200 else ""),
                )
            )
        return "\n\n---\n\n".join(blocks), citations

    async def get_profile(self, ingredient: str) -> FlavorProfile:
        cleaned = ingredient.strip()
        ctx, citations = self._retrieve_context(
            f"{cleaned} flavor profile pairings substitutes cooking"
        )
        if not ctx:
            return FlavorProfile(
                ingredient=cleaned,
                culinary_tip="No indexed cookbook pages found for this ingredient yet.",
                citations=[],
            )

        raw = await self._llm.chat(
            system_prompt=FLAVOR_PROFILE_PROMPT,
            user_prompt=f"Context:\n{ctx}\n\nIngredient: {cleaned}",
        )
        try:
            data = _extract_json(raw)
            data["citations"] = [c.model_dump() for c in citations]
            if not data.get("ingredient"):
                data["ingredient"] = cleaned
            return FlavorProfile.model_validate(data)
        except Exception:
            return FlavorProfile(
                ingredient=cleaned,
                culinary_tip=raw[:300],
                citations=citations,
            )

    async def check_pairing(self, ingredient_a: str, ingredient_b: str) -> PairBridgeResponse:
        a = ingredient_a.strip()
        b = ingredient_b.strip()
        ctx, citations = self._retrieve_context(f"{a} and {b} flavor pairing")
        if not ctx:
            return PairBridgeResponse(
                ingredient_a=a,
                ingredient_b=b,
                compatibility_score=0.0,
                explanation="No indexed cookbook passages found for these ingredients yet.",
                suggested_dish="",
                citations=[],
            )

        raw = await self._llm.chat(
            system_prompt=PAIR_BRIDGE_PROMPT,
            user_prompt=f"Context:\n{ctx}\n\nPair: {a} + {b}",
        )
        try:
            data = _extract_json(raw)
            data["citations"] = [c.model_dump() for c in citations]
            data.setdefault("ingredient_a", a)
            data.setdefault("ingredient_b", b)
            return PairBridgeResponse.model_validate(data)
        except Exception:
            return PairBridgeResponse(
                ingredient_a=a,
                ingredient_b=b,
                compatibility_score=0.5,
                explanation=raw[:300],
                suggested_dish="",
                citations=citations,
            )
