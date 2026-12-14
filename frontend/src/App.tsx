import { FormEvent, useEffect, useState } from "react";
import { BookOpen, ChefHat, FileScan, Send, Sparkles } from "lucide-react";

interface Citation {
  index: number;
  page_number: number;
  ocr_tier: string;
  ocr_confidence: number;
  score: number;
  excerpt: string;
}

interface QueryResponse {
  query: string;
  answer: string;
  abstained: boolean;
  citations: Citation[];
  timings_ms: Record<string, number>;
}

interface OCRStats {
  total_pages_processed: number;
  by_tier: Record<string, number>;
  avg_confidence: number;
  fallback_count: number;
}

interface PageOCRResult {
  page_number: number;
  tier_used: string;
  confidence: number;
  char_count: number;
  duration_ms: number;
  fallback_triggered: boolean;
}

interface PairingItem {
  ingredient: string;
  affinity: number;
  bridge: string;
}

interface FlavorProfile {
  ingredient: string;
  flavor_notes: string[];
  classic_pairings: PairingItem[];
  surprising_pairings: PairingItem[];
  substitutes: string[];
  culinary_tip: string;
  citations: Citation[];
}

interface PairBridgeResponse {
  ingredient_a: string;
  ingredient_b: string;
  compatibility_score: number;
  shared_notes: string[];
  explanation: string;
  suggested_dish: string;
  citations: Citation[];
}

interface CatalogIngredient {
  name: string;
  notes: string[];
  top_pairings: string[];
}

interface FlavorFamily {
  family: string;
  description: string;
  ingredients: CatalogIngredient[];
}

const DEMO_CATALOG: FlavorFamily[] = [
  {
    family: "Warm & Spiced",
    description: "Aromatic spices with sweet, woody, or peppery warmth.",
    ingredients: [
      { name: "Saffron", notes: ["floral", "honeyed", "earthy"], top_pairings: ["Cardamom", "Basmati Rice", "White Chocolate"] },
      { name: "Cardamom", notes: ["citrusy", "eucalyptus", "warm"], top_pairings: ["Coffee", "Saffron", "Mango"] },
      { name: "Cinnamon", notes: ["sweet", "woody", "clove-like"], top_pairings: ["Apple", "Lamb", "Dark Chocolate"] },
      { name: "Cumin", notes: ["earthy", "nutty", "toasted"], top_pairings: ["Coriander", "Chickpeas", "Roasted Carrot"] },
    ],
  },
  {
    family: "Citrus & Bright",
    description: "High-acid, zesty ingredients that lift rich or fatty dishes.",
    ingredients: [
      { name: "Lemon", notes: ["tart", "zesty", "floral"], top_pairings: ["Thyme", "Garlic", "Salmon"] },
      { name: "Lime", notes: ["sharp", "floral", "bright"], top_pairings: ["Cilantro", "Chili", "Coconut"] },
      { name: "Yuzu", notes: ["mandarin", "grapefruit", "piney"], top_pairings: ["Soy Sauce", "Miso", "Scallops"] },
      { name: "Sumac", notes: ["tangy", "fruity", "astringent"], top_pairings: ["Za'atar", "Onion", "Grilled Chicken"] },
    ],
  },
  {
    family: "Herbal & Green",
    description: "Fresh, grassy, resinous, or anise-forward botanicals.",
    ingredients: [
      { name: "Basil", notes: ["peppery", "anise", "sweet"], top_pairings: ["Tomato", "Strawberry", "Mozzarella"] },
      { name: "Thyme", notes: ["woody", "minty", "earthy"], top_pairings: ["Mushroom", "Lemon", "Roast Chicken"] },
      { name: "Fennel", notes: ["anise", "crisp", "sweet"], top_pairings: ["Orange", "Pork", "Saffron"] },
      { name: "Mint", notes: ["cooling", "menthol", "sweet"], top_pairings: ["Lamb", "Peas", "Dark Chocolate"] },
    ],
  },
  {
    family: "Earthy & Umami",
    description: "Deep, savory, roasted, and fermented flavor foundations.",
    ingredients: [
      { name: "Mushroom", notes: ["umami", "woodsy", "meaty"], top_pairings: ["Thyme", "Garlic", "Parmesan"] },
      { name: "Miso", notes: ["salty", "fermented", "nutty"], top_pairings: ["Eggplant", "Butter", "Ginger"] },
      { name: "Black Garlic", notes: ["balsamic", "molasses", "savory"], top_pairings: ["Beef", "Truffle", "Soy Sauce"] },
      { name: "Parmesan", notes: ["nutty", "crystalline", "umami"], top_pairings: ["Pear", "Balsamic", "Asparagus"] },
    ],
  },
  {
    family: "Sweet & Floral",
    description: "Delicate aromatics, stone fruits, and patisserie notes.",
    ingredients: [
      { name: "Vanilla", notes: ["creamy", "woody", "floral"], top_pairings: ["Lobster", "Peach", "Espresso"] },
      { name: "Rosewater", notes: ["floral", "perfumed", "honeyed"], top_pairings: ["Pistachio", "Cardamom", "Raspberry"] },
      { name: "Mango", notes: ["tropical", "resinous", "sweet"], top_pairings: ["Chili", "Lime", "Cardamom"] },
      { name: "Dark Chocolate", notes: ["bitter", "roasted", "fruity"], top_pairings: ["Chili", "Sea Salt", "Orange"] },
    ],
  },
  {
    family: "Smoky & Pungent",
    description: "Bold heat, smoke, and sulfurous aromatics for depth.",
    ingredients: [
      { name: "Smoked Paprika", notes: ["smoky", "sweet", "earthy"], top_pairings: ["Chorizo", "Chickpeas", "Garlic"] },
      { name: "Ginger", notes: ["zesty", "peppery", "warm"], top_pairings: ["Garlic", "Scallion", "Honey"] },
      { name: "Chipotle", notes: ["smoky", "chocolatey", "hot"], top_pairings: ["Dark Chocolate", "Honey", "Pork"] },
      { name: "Garlic", notes: ["pungent", "savory", "roasted"], top_pairings: ["Lemon", "Olive Oil", "Rosemary"] },
    ],
  },
];

const DEMO_STATS: OCRStats = {
  total_pages_processed: 320,
  by_tier: { rapidocr: 294, ollama_vision: 22, text_layer: 4 },
  avg_confidence: 0.87,
  fallback_count: 22,
};

const DEMO_PROFILE: FlavorProfile = {
  ingredient: "Saffron",
  flavor_notes: ["floral", "honeyed", "earthy", "metallic"],
  classic_pairings: [
    { ingredient: "Cardamom", affinity: 0.92, bridge: "Shared warm floral terpenes" },
    { ingredient: "Basmati Rice", affinity: 0.95, bridge: "Starch absorbs golden infusion" },
    { ingredient: "Shellfish", affinity: 0.89, bridge: "Balances briny sweetness" },
  ],
  surprising_pairings: [
    { ingredient: "White Chocolate", affinity: 0.82, bridge: "Honeyed creaminess" },
    { ingredient: "Pear", affinity: 0.79, bridge: "Poaching enhances floral notes" },
  ],
  substitutes: ["Turmeric (color only)", "Safflower"],
  culinary_tip: "Steep threads in warm stock or milk for 15 minutes before adding to dishes.",
  citations: [
    {
      index: 1,
      page_number: 248,
      ocr_tier: "rapidocr",
      ocr_confidence: 0.92,
      score: 0.0328,
      excerpt: "Saffron (Crocus sativus): Steep threads in warm liquid for 15 minutes...",
    },
  ],
};

function FlavorWheelSvg({
  profile,
  onSelectIngredient,
}: {
  profile: FlavorProfile;
  onSelectIngredient: (name: string) => void;
}) {
  const allPairings = [
    ...profile.classic_pairings.map((p) => ({ ...p, kind: "classic" as const })),
    ...profile.surprising_pairings.map((p) => ({ ...p, kind: "surprising" as const })),
  ].slice(0, 6);

  const cx = 210;
  const cy = 140;
  const r = 98;

  return (
    <svg viewBox="0 0 420 280" className="w-full h-auto bg-stone-50 rounded-xl border border-stone-200">
      {allPairings.map((p, i) => {
        const angle = (i / Math.max(allPairings.length, 1)) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        const isSurprising = p.kind === "surprising";
        return (
          <g key={p.ingredient}>
            <line
              x1={cx}
              y1={cy}
              x2={x}
              y2={y}
              stroke={isSurprising ? "#d97706" : "#1e40af"}
              strokeWidth={1.6}
              strokeDasharray={isSurprising ? "4 3" : undefined}
            />
            <g className="cursor-pointer" onClick={() => onSelectIngredient(p.ingredient)}>
              <rect
                x={x - 54}
                y={y - 16}
                width={108}
                height={32}
                rx={16}
                fill="#ffffff"
                stroke={isSurprising ? "#d97706" : "#1e40af"}
                strokeWidth={1.5}
              />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#18181b">
                {p.ingredient}
              </text>
            </g>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r={40} fill="#1e40af" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#ffffff">
        {profile.ingredient}
      </text>
    </svg>
  );
}

export default function App() {
  const [tab, setTab] = useState<"chef" | "thesaurus" | "ask" | "ocr">("chef");
  const [demoMode, setDemoMode] = useState(false);

  // Ask state
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<QueryResponse | null>(null);

  // OCR state
  const [stats, setStats] = useState<OCRStats | null>(null);
  const [pages, setPages] = useState<PageOCRResult[]>([]);

  // Flavor Thesaurus state
  const [catalog, setCatalog] = useState<FlavorFamily[]>(DEMO_CATALOG);
  const [selectedFamily, setSelectedFamily] = useState<string>("All");
  const [ingredient, setIngredient] = useState("Saffron");
  const [profile, setProfile] = useState<FlavorProfile | null>(null);
  const [pairA, setPairA] = useState("Saffron");
  const [pairB, setPairB] = useState("Cardamom");
  const [pairResult, setPairResult] = useState<PairBridgeResponse | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/v1/ocr/stats").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/v1/ocr/pages?limit=30").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/v1/flavor/catalog").then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([s, p, c]) => {
        setStats(s as OCRStats);
        setPages(p as PageOCRResult[]);
        setCatalog(c as FlavorFamily[]);
        setDemoMode(false);
      })
      .catch(() => {
        setDemoMode(true);
        setStats(DEMO_STATS);
        setProfile(DEMO_PROFILE);
        setCatalog(DEMO_CATALOG);
        setPages([
          { page_number: 1, tier_used: "text_layer", confidence: 1.0, char_count: 340, duration_ms: 4.2, fallback_triggered: false },
          { page_number: 12, tier_used: "rapidocr", confidence: 0.91, char_count: 1420, duration_ms: 612.5, fallback_triggered: false },
          { page_number: 47, tier_used: "ollama_vision", confidence: 0.8, char_count: 1180, duration_ms: 2840.1, fallback_triggered: true },
        ]);
      });
  }, []);

  async function lookupFlavor(name: string, deepAnalyze = false) {
    setIngredient(name);
    if (demoMode) {
      const found = catalog.flatMap((f) => f.ingredients).find((i) => i.name.toLowerCase() === name.toLowerCase());
      if (found) {
        setProfile({
          ...DEMO_PROFILE,
          ingredient: found.name,
          flavor_notes: found.notes,
          classic_pairings: found.top_pairings.map((p, idx) => ({
            ingredient: p,
            affinity: Number((0.94 - idx * 0.04).toFixed(2)),
            bridge: `Shared ${found.notes[0] ?? "aromatic"} notes`,
          })),
        });
      } else {
        setProfile({ ...DEMO_PROFILE, ingredient: name });
      }
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/v1/flavor/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredient: name, deep_analyze: deepAnalyze }),
      });
      setProfile((await res.json()) as FlavorProfile);
    } finally {
      setLoading(false);
    }
  }

  async function handlePairCheck(e: FormEvent) {
    e.preventDefault();
    if (demoMode) {
      setPairResult({
        ingredient_a: pairA,
        ingredient_b: pairB,
        compatibility_score: 0.92,
        shared_notes: ["floral", "warm spice"],
        explanation: `${pairA} and ${pairB} share sweet floral aromatics that amplify rice, custards, and slow-braised dishes.`,
        suggested_dish: `${pairA} & ${pairB} infused pilaf`,
        citations: DEMO_PROFILE.citations,
      });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/v1/flavor/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredient_a: pairA, ingredient_b: pairB }),
      });
      setPairResult((await res.json()) as PairBridgeResponse);
    } finally {
      setLoading(false);
    }
  }

  async function handleAsk(e: FormEvent) {
    e.preventDefault();
    if (!query.trim() || loading) return;
    if (demoMode) {
      setResponse({
        query,
        answer:
          "The CookBook of Ingredients notes that saffron threads (Crocus sativus) should be steeped in warm liquid for 15 minutes before adding to dishes [1].",
        abstained: false,
        citations: DEMO_PROFILE.citations,
        timings_ms: { embed_ms: 11.4, retrieve_ms: 6.2, generate_ms: 410.8, total_ms: 428.4 },
      });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/v1/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      setResponse((await res.json()) as QueryResponse);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-5 py-8 space-y-6">
      <header className="border-b border-stone-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-blue-800" />
          <h1 className="text-lg font-bold">Flavor Thesaurus &amp; Cookbook RAG</h1>
          {demoMode && tab !== "chef" && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
              Interactive Demo Mode
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab("chef")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${tab === "chef" ? "bg-blue-800 text-white" : "bg-white border border-stone-200"}`}
          >
            <ChefHat className="w-3.5 h-3.5" /> Chef&apos;s Flavor Guide
          </button>
          <button
            onClick={() => setTab("thesaurus")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === "thesaurus" ? "bg-blue-800 text-white" : "bg-white border border-stone-200"}`}
          >
            AI Pairing Lab
          </button>
          <button
            onClick={() => setTab("ask")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === "ask" ? "bg-blue-800 text-white" : "bg-white border border-stone-200"}`}
          >
            Ask Cookbook
          </button>
          <button
            onClick={() => setTab("ocr")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === "ocr" ? "bg-blue-800 text-white" : "bg-white border border-stone-200"}`}
          >
            OCR Inspector
          </button>
        </div>
      </header>

      {tab === "chef" && (
        <div className="space-y-6">
          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-stone-900">Chef&apos;s Flavor Directory</h2>
                <p className="text-xs text-zinc-500">
                  Browse ingredients by flavor family and click any ingredient to discover classic and unexpected pairings.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["All", ...catalog.map((f) => f.family)].map((fam) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => setSelectedFamily(fam)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                      selectedFamily === fam
                        ? "bg-blue-800 text-white border-blue-800"
                        : "bg-stone-50 text-zinc-700 border-stone-200 hover:border-blue-400"
                    }`}
                  >
                    {fam}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {catalog
                .filter((f) => selectedFamily === "All" || f.family === selectedFamily)
                .map((fam) => (
                  <div key={fam.family} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                    <div>
                      <div className="text-xs font-bold text-blue-900 uppercase tracking-wide">{fam.family}</div>
                      <div className="text-[11px] text-zinc-500">{fam.description}</div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {fam.ingredients.map((item) => (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => void lookupFlavor(item.name)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                            ingredient.toLowerCase() === item.name.toLowerCase()
                              ? "bg-blue-800 text-white border-blue-800"
                              : "bg-white text-zinc-800 border-stone-200 hover:border-blue-500"
                          }`}
                        >
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lookupFlavor(ingredient);
              }}
              className="flex gap-2"
            >
              <input
                className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-sm"
                placeholder="Search an ingredient to spark a new dish (e.g. Saffron, Cardamom, Fennel, Mango)..."
                value={ingredient}
                onChange={(e) => setIngredient(e.target.value)}
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" /> {loading ? "Loading..." : "Explore Flavor"}
              </button>
            </form>

            {profile && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-zinc-500 uppercase">Flavor Notes</div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {profile.flavor_notes.map((n) => (
                        <span key={n} className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 text-xs font-medium border border-blue-200">
                          {n}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-zinc-500 uppercase">Classic Pairings</div>
                    <ul className="mt-1 space-y-1 text-xs">
                      {profile.classic_pairings.map((p) => (
                        <li key={p.ingredient}>
                          <strong>{p.ingredient}</strong> ({Math.round(p.affinity * 100)}%) — {p.bridge}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-amber-700 uppercase">Surprising Pairings</div>
                    <ul className="mt-1 space-y-1 text-xs">
                      {profile.surprising_pairings.map((p) => (
                        <li key={p.ingredient}>
                          <strong>{p.ingredient}</strong> ({Math.round(p.affinity * 100)}%) — {p.bridge}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                    <strong>Chef&apos;s Tip:</strong> {profile.culinary_tip}
                    {profile.substitutes.length > 0 && (
                      <div className="mt-1 text-zinc-600">
                        <strong>Substitutes:</strong> {profile.substitutes.join(", ")}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-zinc-500 uppercase mb-2">
                    Interactive Pairing Wheel (click any ingredient)
                  </div>
                  <FlavorWheelSvg profile={profile} onSelectIngredient={(n) => void lookupFlavor(n)} />
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "thesaurus" && (
        <div className="space-y-6">

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lookupFlavor(ingredient);
              }}
              className="flex gap-2"
            >
              <input
                className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-sm"
                placeholder="Enter an ingredient (e.g. Saffron, Cardamom, Fennel, Mango)..."
                value={ingredient}
                onChange={(e) => setIngredient(e.target.value)}
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" /> {loading ? "Loading..." : "Instant Lookup"}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void lookupFlavor(ingredient, true)}
                className="px-3 py-2 rounded-lg border border-blue-800 text-blue-800 text-xs font-semibold hover:bg-blue-50"
              >
                Deep AI (Ollama)
              </button>
            </form>

            {profile && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-zinc-500 uppercase">Flavor Notes</div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {profile.flavor_notes.map((n) => (
                        <span key={n} className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 text-xs font-medium border border-blue-200">
                          {n}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-zinc-500 uppercase">Classic Pairings</div>
                    <ul className="mt-1 space-y-1 text-xs">
                      {profile.classic_pairings.map((p) => (
                        <li key={p.ingredient}>
                          <strong>{p.ingredient}</strong> ({Math.round(p.affinity * 100)}%) — {p.bridge}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-amber-700 uppercase">Surprising Pairings</div>
                    <ul className="mt-1 space-y-1 text-xs">
                      {profile.surprising_pairings.map((p) => (
                        <li key={p.ingredient}>
                          <strong>{p.ingredient}</strong> ({Math.round(p.affinity * 100)}%) — {p.bridge}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                    <strong>Tip:</strong> {profile.culinary_tip}
                    {profile.substitutes.length > 0 && (
                      <div className="mt-1 text-zinc-600">
                        <strong>Substitutes:</strong> {profile.substitutes.join(", ")}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-zinc-500 uppercase mb-2">
                    Interactive Pairing Wheel (click any node)
                  </div>
                  <FlavorWheelSvg profile={profile} onSelectIngredient={(n) => void lookupFlavor(n)} />
                </div>
              </div>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
            <div className="text-sm font-bold">Two-Ingredient Flavor Bridge Checker</div>
            <form onSubmit={handlePairCheck} className="flex flex-wrap gap-2">
              <input
                className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-stone-300 text-sm"
                value={pairA}
                onChange={(e) => setPairA(e.target.value)}
                placeholder="Ingredient A"
              />
              <span className="self-center text-zinc-400 font-bold">+</span>
              <input
                className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-stone-300 text-sm"
                value={pairB}
                onChange={(e) => setPairB(e.target.value)}
                placeholder="Ingredient B"
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-blue-800 text-white text-sm font-semibold"
              >
                Check Pairing
              </button>
            </form>
            {pairResult && (
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                <div className="font-bold text-sm">
                  {pairResult.ingredient_a} + {pairResult.ingredient_b} —{" "}
                  {Math.round(pairResult.compatibility_score * 100)}% Match
                </div>
                <div>{pairResult.explanation}</div>
                {pairResult.suggested_dish && (
                  <div className="text-blue-800 font-medium">
                    Suggested Dish: {pairResult.suggested_dish}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "ask" && (
        <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
          <form onSubmit={handleAsk} className="flex gap-2">
            <input
              className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-sm"
              placeholder="Ask about an ingredient, substitution, or technique..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" /> {loading ? "Searching..." : "Ask"}
            </button>
          </form>

          {response && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-sm leading-relaxed">
                {response.answer}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {response.citations.map((c) => (
                  <div key={c.index} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                    <div className="font-semibold">
                      [{c.index}] Page {c.page_number} · OCR: {c.ocr_tier} (conf {c.ocr_confidence})
                    </div>
                    <p className="text-zinc-600 mt-1">{c.excerpt}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "ocr" && (
        <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <FileScan className="w-4 h-4 text-blue-800" />
            <span>Per-Page OCR Checkpoint &amp; Fallback Telemetry</span>
          </div>
          {stats && (
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                <div className="text-zinc-500">Pages Processed</div>
                <div className="text-lg font-bold">{stats.total_pages_processed}</div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                <div className="text-zinc-500">Avg OCR Confidence</div>
                <div className="text-lg font-bold">{(stats.avg_confidence * 100).toFixed(1)}%</div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                <div className="text-zinc-500">Tier-2 Fallbacks</div>
                <div className="text-lg font-bold">{stats.fallback_count}</div>
              </div>
            </div>
          )}
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-left text-zinc-500">
                <th className="py-2">Page</th>
                <th>Tier Used</th>
                <th>Confidence</th>
                <th>Chars</th>
                <th>Latency</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.page_number} className="border-b border-stone-100">
                  <td className="py-2 font-mono">{p.page_number}</td>
                  <td className="font-mono">{p.tier_used}</td>
                  <td>{p.confidence}</td>
                  <td>{p.char_count}</td>
                  <td>{p.duration_ms}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
