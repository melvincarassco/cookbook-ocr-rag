import json
import sqlite3
from pathlib import Path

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


class CatalogIngredient(BaseModel):
    name: str
    notes: list[str]
    top_pairings: list[str]


class FlavorFamily(BaseModel):
    family: str
    description: str
    ingredients: list[CatalogIngredient]


FLAVOR_CATALOG: list[FlavorFamily] = [
    FlavorFamily(
        family="Warm & Spiced",
        description="Aromatic spices with sweet, woody, or peppery warmth.",
        ingredients=[
            CatalogIngredient(
                name="Saffron",
                notes=["floral", "honeyed", "earthy"],
                top_pairings=["Cardamom", "Basmati Rice", "White Chocolate"],
            ),
            CatalogIngredient(
                name="Cardamom",
                notes=["citrusy", "eucalyptus", "warm"],
                top_pairings=["Coffee", "Saffron", "Mango"],
            ),
            CatalogIngredient(
                name="Cinnamon",
                notes=["sweet", "woody", "clove-like"],
                top_pairings=["Apple", "Lamb", "Dark Chocolate"],
            ),
            CatalogIngredient(
                name="Cumin",
                notes=["earthy", "nutty", "toasted"],
                top_pairings=["Coriander", "Chickpeas", "Roasted Carrot"],
            ),
            CatalogIngredient(
                name="Star Anise",
                notes=["licorice", "sweet", "peppery"],
                top_pairings=["Pork", "Fennel", "Orange"],
            ),
        ],
    ),
    FlavorFamily(
        family="Citrus & Bright",
        description="High-acid, zesty ingredients that lift rich or fatty dishes.",
        ingredients=[
            CatalogIngredient(
                name="Lemon",
                notes=["tart", "zesty", "floral"],
                top_pairings=["Thyme", "Garlic", "Salmon"],
            ),
            CatalogIngredient(
                name="Lime",
                notes=["sharp", "floral", "bright"],
                top_pairings=["Cilantro", "Chili", "Coconut"],
            ),
            CatalogIngredient(
                name="Yuzu",
                notes=["mandarin", "grapefruit", "piney"],
                top_pairings=["Soy Sauce", "Miso", "Scallops"],
            ),
            CatalogIngredient(
                name="Sumac",
                notes=["tangy", "fruity", "astringent"],
                top_pairings=["Za'atar", "Onion", "Grilled Chicken"],
            ),
        ],
    ),
    FlavorFamily(
        family="Herbal & Green",
        description="Fresh, grassy, resinous, or anise-forward botanicals.",
        ingredients=[
            CatalogIngredient(
                name="Basil",
                notes=["peppery", "anise", "sweet"],
                top_pairings=["Tomato", "Strawberry", "Mozzarella"],
            ),
            CatalogIngredient(
                name="Thyme",
                notes=["woody", "minty", "earthy"],
                top_pairings=["Mushroom", "Lemon", "Roast Chicken"],
            ),
            CatalogIngredient(
                name="Fennel",
                notes=["anise", "crisp", "sweet"],
                top_pairings=["Orange", "Pork", "Saffron"],
            ),
            CatalogIngredient(
                name="Mint",
                notes=["cooling", "menthol", "sweet"],
                top_pairings=["Lamb", "Peas", "Dark Chocolate"],
            ),
        ],
    ),
    FlavorFamily(
        family="Earthy & Umami",
        description="Deep, savory, roasted, and fermented flavor foundations.",
        ingredients=[
            CatalogIngredient(
                name="Mushroom",
                notes=["umami", "woodsy", "meaty"],
                top_pairings=["Thyme", "Garlic", "Parmesan"],
            ),
            CatalogIngredient(
                name="Miso",
                notes=["salty", "fermented", "nutty"],
                top_pairings=["Eggplant", "Butter", "Ginger"],
            ),
            CatalogIngredient(
                name="Black Garlic",
                notes=["balsamic", "molasses", "savory"],
                top_pairings=["Beef", "Truffle", "Soy Sauce"],
            ),
            CatalogIngredient(
                name="Parmesan",
                notes=["nutty", "crystalline", "umami"],
                top_pairings=["Pear", "Balsamic", "Asparagus"],
            ),
        ],
    ),
    FlavorFamily(
        family="Sweet & Floral",
        description="Delicate aromatics, stone fruits, and patisserie notes.",
        ingredients=[
            CatalogIngredient(
                name="Vanilla",
                notes=["creamy", "woody", "floral"],
                top_pairings=["Lobster", "Peach", "Espresso"],
            ),
            CatalogIngredient(
                name="Rosewater",
                notes=["floral", "perfumed", "honeyed"],
                top_pairings=["Pistachio", "Cardamom", "Raspberry"],
            ),
            CatalogIngredient(
                name="Mango",
                notes=["tropical", "resinous", "sweet"],
                top_pairings=["Chili", "Lime", "Cardamom"],
            ),
            CatalogIngredient(
                name="Dark Chocolate",
                notes=["bitter", "roasted", "fruity"],
                top_pairings=["Chili", "Sea Salt", "Orange"],
            ),
        ],
    ),
    FlavorFamily(
        family="Smoky & Pungent",
        description="Bold heat, smoke, and sulfurous aromatics for depth.",
        ingredients=[
            CatalogIngredient(
                name="Smoked Paprika",
                notes=["smoky", "sweet", "earthy"],
                top_pairings=["Chorizo", "Chickpeas", "Garlic"],
            ),
            CatalogIngredient(
                name="Ginger",
                notes=["zesty", "peppery", "warm"],
                top_pairings=["Garlic", "Scallion", "Honey"],
            ),
            CatalogIngredient(
                name="Chipotle",
                notes=["smoky", "chocolatey", "hot"],
                top_pairings=["Dark Chocolate", "Honey", "Pork"],
            ),
            CatalogIngredient(
                name="Garlic",
                notes=["pungent", "sweet-when-roasted", "savory"],
                top_pairings=["Lemon", "Olive Oil", "Rosemary"],
            ),
        ],
    ),
]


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
    """Extracts and caches flavor profiles and pairing bridges from Qdrant + Catalog."""

    def __init__(
        self,
        embedder: EmbedderProtocol,
        vector_store: CookbookVectorStore,
        llm: ChatLLMProtocol,
        top_k: int = 6,
        cache_db_path: str = ":memory:",
    ) -> None:
        self._embedder = embedder
        self._store = vector_store
        self._llm = llm
        self._top_k = top_k
        if cache_db_path != ":memory:":
            Path(cache_db_path).parent.mkdir(parents=True, exist_ok=True)
        self._cache_conn = sqlite3.connect(cache_db_path, check_same_thread=False)
        with self._cache_conn:
            self._cache_conn.execute(
                """
                CREATE TABLE IF NOT EXISTS flavor_cache (
                    cache_key TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL
                )
                """
            )

    def _get_cached(self, key: str) -> str | None:
        row = self._cache_conn.execute(
            "SELECT payload_json FROM flavor_cache WHERE cache_key = ?", (key.lower(),)
        ).fetchone()
        return str(row[0]) if row else None

    def _set_cached(self, key: str, payload_json: str) -> None:
        with self._cache_conn:
            self._cache_conn.execute(
                """
                INSERT INTO flavor_cache (cache_key, payload_json)
                VALUES (?, ?)
                ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json
                """,
                (key.lower(), payload_json),
            )

    def _catalog_lookup(self, ingredient: str) -> tuple[FlavorFamily, CatalogIngredient] | None:
        target = ingredient.strip().lower()
        for fam in FLAVOR_CATALOG:
            for item in fam.ingredients:
                if item.name.lower() == target:
                    return fam, item
        return None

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

    async def get_profile(
        self, ingredient: str, deep_analyze: bool = False
    ) -> FlavorProfile:
        cleaned = ingredient.strip()
        cache_key = f"profile:{cleaned}:{'deep' if deep_analyze else 'fast'}"
        if (cached := self._get_cached(cache_key)) is not None:
            return FlavorProfile.model_validate_json(cached)

        ctx, citations = self._retrieve_context(
            f"{cleaned} flavor profile pairings substitutes cooking"
        )

        # Fast path: return instant catalog + Qdrant citations without invoking Ollama
        if not deep_analyze and (match := self._catalog_lookup(cleaned)) is not None:
            fam, item = match
            profile = FlavorProfile(
                ingredient=item.name,
                flavor_notes=item.notes,
                classic_pairings=[
                    PairingItem(
                        ingredient=p,
                        affinity=round(0.95 - idx * 0.04, 2),
                        bridge=f"{fam.family} · shares {item.notes[0]} notes",
                    )
                    for idx, p in enumerate(item.top_pairings)
                ],
                surprising_pairings=[],
                substitutes=[],
                culinary_tip=fam.description,
                citations=citations,
            )
            self._set_cached(cache_key, profile.model_dump_json())
            return profile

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
            profile = FlavorProfile.model_validate(data)
            self._set_cached(cache_key, profile.model_dump_json())
            return profile
        except Exception:
            return FlavorProfile(
                ingredient=cleaned,
                culinary_tip=raw[:300],
                citations=citations,
            )

    async def check_pairing(self, ingredient_a: str, ingredient_b: str) -> PairBridgeResponse:
        a = ingredient_a.strip()
        b = ingredient_b.strip()
        pair_key = f"pair:{min(a.lower(), b.lower())}:{max(a.lower(), b.lower())}"
        if (cached := self._get_cached(pair_key)) is not None:
            return PairBridgeResponse.model_validate_json(cached)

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
            resp = PairBridgeResponse.model_validate(data)
            self._set_cached(pair_key, resp.model_dump_json())
            return resp
        except Exception:
            return PairBridgeResponse(
                ingredient_a=a,
                ingredient_b=b,
                compatibility_score=0.5,
                explanation=raw[:300],
                suggested_dish="",
                citations=citations,
            )
