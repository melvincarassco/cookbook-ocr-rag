import { FormEvent, useEffect, useState } from "react";
import { BookOpen, Check, ChefHat, FileScan, Flame, Link2, Plus, Send, Shuffle, Sparkles, X } from "lucide-react";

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
  surprising?: PairingItem[];
  substitutes?: string[];
  tip?: string;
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
      {
        name: "Saffron",
        notes: ["floral", "honeyed", "earthy"],
        top_pairings: ["Cardamom", "Basmati Rice", "Shellfish"],
        surprising: [
          { ingredient: "White Chocolate", affinity: 0.82, bridge: "Honeyed creaminess" },
          { ingredient: "Pear", affinity: 0.79, bridge: "Poaching enhances floral notes" },
        ],
        substitutes: ["Turmeric (color only)", "Safflower"],
        tip: "Steep threads in warm stock or milk for 15 minutes before adding to dishes.",
      },
      {
        name: "Cardamom",
        notes: ["citrusy", "eucalyptus", "warm"],
        top_pairings: ["Coffee", "Saffron", "Mango"],
        surprising: [
          { ingredient: "Strawberry", affinity: 0.84, bridge: "Lifts berry sweetness with resinous spice" },
          { ingredient: "Roast Duck", affinity: 0.81, bridge: "Cuts through rich rendered fat" },
        ],
        substitutes: ["Nutmeg + Cinnamon", "Allspice"],
        tip: "Toast whole green pods lightly and crush seeds fresh right before infusing.",
      },
      {
        name: "Cinnamon",
        notes: ["sweet", "woody", "clove-like"],
        top_pairings: ["Apple", "Lamb", "Dark Chocolate"],
        surprising: [
          { ingredient: "Tomato", affinity: 0.8, bridge: "Rounds acidity in slow-simmered ragus" },
          { ingredient: "Aubergine", affinity: 0.78, bridge: "Warmth complements smoky flesh" },
        ],
        substitutes: ["Cassia", "Allspice"],
        tip: "Use Ceylon cinnamon sticks for delicate custards and cassia for braised meats.",
      },
      {
        name: "Cumin",
        notes: ["earthy", "nutty", "toasted"],
        top_pairings: ["Coriander", "Chickpeas", "Roasted Carrot"],
        surprising: [
          { ingredient: "Orange", affinity: 0.83, bridge: "Citrus zest brightens earthy pyrazines" },
          { ingredient: "Aged Gouda", affinity: 0.8, bridge: "Caramelized nutty depth" },
        ],
        substitutes: ["Caraway", "Toasted Coriander"],
        tip: "Dry-toast whole seeds until fragrant and nutty, then bloom briefly in warm oil.",
      },
    ],
  },
  {
    family: "Citrus & Bright",
    description: "High-acid, zesty ingredients that lift rich or fatty dishes.",
    ingredients: [
      {
        name: "Lemon",
        notes: ["tart", "zesty", "floral"],
        top_pairings: ["Thyme", "Garlic", "Salmon"],
        surprising: [
          { ingredient: "Olive Oil", affinity: 0.88, bridge: "Emulsifies into silky floral richness" },
          { ingredient: "Pistachio", affinity: 0.8, bridge: "Cuts nutty butteriness in pastries" },
        ],
        substitutes: ["Yuzu", "White Wine Vinegar"],
        tip: "Zest before juicing; add zest at the finish to preserve volatile citrus oils.",
      },
      {
        name: "Lime",
        notes: ["sharp", "floral", "bright"],
        top_pairings: ["Cilantro", "Chili", "Coconut"],
        surprising: [
          { ingredient: "Watermelon", affinity: 0.86, bridge: "Sharp acidity amplifies melon sweetness" },
          { ingredient: "Black Pepper", affinity: 0.79, bridge: "Terpene-rich aromatic snap" },
        ],
        substitutes: ["Calamansi", "Sour Orange"],
        tip: "Pair lime zest with coconut milk and finish hot broths with fresh juice off-heat.",
      },
      {
        name: "Yuzu",
        notes: ["mandarin", "grapefruit", "piney"],
        top_pairings: ["Soy Sauce", "Miso", "Scallops"],
        surprising: [
          { ingredient: "White Chocolate", affinity: 0.85, bridge: "Piney acidity balances cocoa butter" },
          { ingredient: "Truffle", affinity: 0.78, bridge: "High-toned lift over earthy musk" },
        ],
        substitutes: ["Lemon + Mandarin Zest", "Sudachi"],
        tip: "A few drops of yuzu juice or grated peel transform crudo, beurre blanc, and sorbets.",
      },
      {
        name: "Sumac",
        notes: ["tangy", "fruity", "astringent"],
        top_pairings: ["Za'atar", "Onion", "Grilled Chicken"],
        surprising: [
          { ingredient: "Watermelon", affinity: 0.82, bridge: "Berry-like malic tang without extra liquid" },
          { ingredient: "Poached Pear", affinity: 0.77, bridge: "Astringent ruby finish" },
        ],
        substitutes: ["Lemon Zest", "Tamarind Powder"],
        tip: "Sprinkle as a dry finishing acid over roasted vegetables, flatbreads, and yogurt.",
      },
    ],
  },
  {
    family: "Herbal & Green",
    description: "Fresh, grassy, resinous, or anise-forward botanicals.",
    ingredients: [
      {
        name: "Basil",
        notes: ["peppery", "anise", "sweet"],
        top_pairings: ["Tomato", "Strawberry", "Mozzarella"],
        surprising: [
          { ingredient: "Peach", affinity: 0.85, bridge: "Eugenol spice echoes ripe stone fruit" },
          { ingredient: "Dark Chocolate", affinity: 0.79, bridge: "Herbal lift against bitter cacao" },
        ],
        substitutes: ["Tarragon", "Thai Basil"],
        tip: "Tear leaves by hand or blanch 3 seconds and shock in ice water for bright green oil.",
      },
      {
        name: "Thyme",
        notes: ["woody", "minty", "earthy"],
        top_pairings: ["Mushroom", "Lemon", "Roast Chicken"],
        surprising: [
          { ingredient: "Honey", affinity: 0.84, bridge: "Wildflower thymol aroma" },
          { ingredient: "Apricot", affinity: 0.8, bridge: "Savory counterpoint to jammy fruit" },
        ],
        substitutes: ["Oregano", "Savory"],
        tip: "Add whole sprigs early in stocks and braises; strip tender leaves for finishing.",
      },
      {
        name: "Fennel",
        notes: ["anise", "crisp", "sweet"],
        top_pairings: ["Orange", "Pork", "Saffron"],
        surprising: [
          { ingredient: "Blue Cheese", affinity: 0.81, bridge: "Sweet crunch tames salty pungency" },
          { ingredient: "Grapefruit", affinity: 0.8, bridge: "Bitter-sweet citrus harmony" },
        ],
        substitutes: ["Tarragon", "Star Anise (sparingly)"],
        tip: "Shave raw bulb paper-thin into ice water for crunch, or roast wedges until caramelized.",
      },
      {
        name: "Mint",
        notes: ["cooling", "menthol", "sweet"],
        top_pairings: ["Lamb", "Peas", "Dark Chocolate"],
        surprising: [
          { ingredient: "Cucumber", affinity: 0.87, bridge: "Clean green aldehydes" },
          { ingredient: "Chili", affinity: 0.82, bridge: "Cooling contrast to capsaicin heat" },
        ],
        substitutes: ["Basil", "Shiso"],
        tip: "Use spearmint for savory salads and sauces; peppermint for confections.",
      },
    ],
  },
  {
    family: "Earthy & Umami",
    description: "Deep, savory, roasted, and fermented flavor foundations.",
    ingredients: [
      {
        name: "Mushroom",
        notes: ["umami", "woodsy", "meaty"],
        top_pairings: ["Thyme", "Garlic", "Parmesan"],
        surprising: [
          { ingredient: "Coffee", affinity: 0.81, bridge: "Shared roasted Maillard depth" },
          { ingredient: "Apricot", affinity: 0.77, bridge: "Sweet-tart lift in pan sauces" },
        ],
        substitutes: ["Dried Porcini", "Eggplant"],
        tip: "Sear in a dry, hot pan until moisture evaporates before adding butter or aromatics.",
      },
      {
        name: "Miso",
        notes: ["salty", "fermented", "nutty"],
        top_pairings: ["Eggplant", "Butter", "Ginger"],
        surprising: [
          { ingredient: "Caramel", affinity: 0.88, bridge: "Savory-sweet salted butterscotch depth" },
          { ingredient: "Strawberry", affinity: 0.78, bridge: "Umami rounds tartness in glazes" },
        ],
        substitutes: ["Soy Sauce + Tahini", "Tamari"],
        tip: "Whisk miso into warm (never boiling) broth or compound butter to protect aroma.",
      },
      {
        name: "Black Garlic",
        notes: ["balsamic", "molasses", "savory"],
        top_pairings: ["Beef", "Truffle", "Soy Sauce"],
        surprising: [
          { ingredient: "Vanilla", affinity: 0.79, bridge: "Shared balsamic-caramel warmth" },
          { ingredient: "Dark Chocolate", affinity: 0.81, bridge: "Deep bittersweet umami" },
        ],
        substitutes: ["Aged Balsamic + Roasted Garlic", "Tamarind Paste"],
        tip: "Blend into aioli, pan jus, or glaze for instant aged umami without raw bite.",
      },
      {
        name: "Parmesan",
        notes: ["nutty", "crystalline", "umami"],
        top_pairings: ["Pear", "Balsamic", "Asparagus"],
        surprising: [
          { ingredient: "Coffee", affinity: 0.79, bridge: "Roasted pyrazines and bitter balance" },
          { ingredient: "Fig", affinity: 0.86, bridge: "Honeyed fruit meets salty tyrosine crystals" },
        ],
        substitutes: ["Pecorino Romano", "Grana Padano"],
        tip: "Simmer leftover rinds in soups, risottos, or tomato sauces for silky body.",
      },
    ],
  },
  {
    family: "Sweet & Floral",
    description: "Delicate aromatics, stone fruits, and patisserie notes.",
    ingredients: [
      {
        name: "Vanilla",
        notes: ["creamy", "woody", "floral"],
        top_pairings: ["Lobster", "Peach", "Espresso"],
        surprising: [
          { ingredient: "Lobster", affinity: 0.86, bridge: "Vanillin amplifies sweet crustacean butter" },
          { ingredient: "Parsnip", affinity: 0.8, bridge: "Earthy sweetness turns velvety" },
        ],
        substitutes: ["Tonka Bean", "Cardamom"],
        tip: "Scrape seeds into cream or brown butter and steep the spent pod in sugar or oil.",
      },
      {
        name: "Rosewater",
        notes: ["floral", "perfumed", "honeyed"],
        top_pairings: ["Pistachio", "Cardamom", "Raspberry"],
        surprising: [
          { ingredient: "Lamb", affinity: 0.79, bridge: "Traditional Persian aromatic balance" },
          { ingredient: "Lychee", affinity: 0.9, bridge: "Shared geraniol floral esters" },
        ],
        substitutes: ["Orange Blossom Water", "Hibiscus"],
        tip: "Measure by drops, not spoons; pair with citrus or nuts so florals stay bright.",
      },
      {
        name: "Mango",
        notes: ["tropical", "resinous", "sweet"],
        top_pairings: ["Chili", "Lime", "Cardamom"],
        surprising: [
          { ingredient: "Black Pepper", affinity: 0.83, bridge: "Piney terpenes echo mango skin" },
          { ingredient: "Avocado", affinity: 0.85, bridge: "Creamy richness frames bright fruit" },
        ],
        substitutes: ["Papaya", "Ripe Peach"],
        tip: "Balance ripe mango's richness with lime juice, flaky salt, and a pinch of chili.",
      },
      {
        name: "Dark Chocolate",
        notes: ["bitter", "roasted", "fruity"],
        top_pairings: ["Chili", "Sea Salt", "Orange"],
        surprising: [
          { ingredient: "Olive Oil", affinity: 0.87, bridge: "Fruity polyphenols mirror cocoa butter" },
          { ingredient: "Blue Cheese", affinity: 0.78, bridge: "Rich, lingering savory-bitter harmony" },
        ],
        substitutes: ["Cacao Nibs", "Carob"],
        tip: "A pinch of espresso or flaky sea salt unlocks deeper fruit notes in 70%+ cacao.",
      },
    ],
  },
  {
    family: "Smoky & Pungent",
    description: "Bold heat, smoke, and sulfurous aromatics for depth.",
    ingredients: [
      {
        name: "Smoked Paprika",
        notes: ["smoky", "sweet", "earthy"],
        top_pairings: ["Chorizo", "Chickpeas", "Garlic"],
        surprising: [
          { ingredient: "Pineapple", affinity: 0.8, bridge: "Woodsmoke caramelizes tropical acidity" },
          { ingredient: "Egg Yolk", affinity: 0.85, bridge: "Rich yolk carries fat-soluble smoke" },
        ],
        substitutes: ["Chipotle Powder", "Sweet Paprika + Smoked Salt"],
        tip: "Bloom gently in warm olive oil off the burner; high heat turns paprika bitter.",
      },
      {
        name: "Ginger",
        notes: ["zesty", "peppery", "warm"],
        top_pairings: ["Garlic", "Scallion", "Honey"],
        surprising: [
          { ingredient: "Rhubarb", affinity: 0.84, bridge: "Warming heat tames tart stalks" },
          { ingredient: "Pear", affinity: 0.86, bridge: "Juicy floral crispness" },
        ],
        substitutes: ["Galangal", "Lemongrass"],
        tip: "Grate finely for sharp heat in dressings; slice thick for mellow warmth in broths.",
      },
      {
        name: "Chipotle",
        notes: ["smoky", "chocolatey", "hot"],
        top_pairings: ["Dark Chocolate", "Honey", "Pork"],
        surprising: [
          { ingredient: "Maple Syrup", affinity: 0.85, bridge: "Woody sweetness softens smoked heat" },
          { ingredient: "Coffee", affinity: 0.8, bridge: "Shared roasted bitterness" },
        ],
        substitutes: ["Ancho Chili + Smoked Paprika", "Guajillo"],
        tip: "Blend a single chipotle in adobo into mayo, honey butter, or braised short ribs.",
      },
      {
        name: "Garlic",
        notes: ["pungent", "savory", "roasted"],
        top_pairings: ["Lemon", "Olive Oil", "Rosemary"],
        surprising: [
          { ingredient: "Honey", affinity: 0.82, bridge: "Fermented or glazed sweet-savory punch" },
          { ingredient: "Almond", affinity: 0.84, bridge: "Classic romesco and ajoblanco base" },
        ],
        substitutes: ["Shallot", "Asafoetida (pinch)"],
        tip: "Crush for maximum pungency, slice thin for gentle sweetness, or roast whole for butter.",
      },
    ],
  },
  {
    family: "Seafood & Proteins",
    description: "Rich, briny, and savory proteins distilled from The CookBook of Ingredients.",
    ingredients: [
      {
        name: "Oysters",
        notes: ["briny", "mineral", "sweet"],
        top_pairings: ["Lemon", "Shallot", "Champagne"],
        surprising: [
          { ingredient: "Cucumber", affinity: 0.85, bridge: "Crisp green lift against saline richness" },
          { ingredient: "Kiwifruit", affinity: 0.78, bridge: "Bright malic acidity" },
        ],
        substitutes: ["Clams", "Mussels"],
        tip: "A squeeze of fresh lemon juice sharpens briny minerality without masking delicate sweetness.",
      },
      {
        name: "Salmon",
        notes: ["rich", "oily", "umami"],
        top_pairings: ["Lemon", "Dill", "Miso"],
        surprising: [
          { ingredient: "Maple Syrup", affinity: 0.84, bridge: "Caramelized glaze balances rich omega fats" },
          { ingredient: "Yuzu", affinity: 0.87, bridge: "Aromatic citrus cuts butteriness" },
        ],
        substitutes: ["Trout", "Arctic Char"],
        tip: "Cure briefly with salt and sugar or glaze with white miso before high-heat roasting.",
      },
      {
        name: "Smoked Haddock",
        notes: ["smoky", "saline", "savory"],
        top_pairings: ["Saffron", "Basmati Rice", "Egg Yolk"],
        surprising: [
          { ingredient: "Curry Leaf", affinity: 0.86, bridge: "Classic Kedgeree aromatic bridge" },
          { ingredient: "Mustard", affinity: 0.82, bridge: "Sharp pungency lifts woodsmoke" },
        ],
        substitutes: ["Smoked Cod", "Kipper"],
        tip: "Poach gently in milk or saffron-infused stock, then fold into spiced Kedgeree rice.",
      },
      {
        name: "Duck",
        notes: ["rich", "gamey", "savory"],
        top_pairings: ["Orange", "Cardamom", "Thyme"],
        surprising: [
          { ingredient: "Cherry", affinity: 0.89, bridge: "Tart stone fruit cuts rendered fat" },
          { ingredient: "Star Anise", affinity: 0.87, bridge: "Warm licorice aromatics echo crisp skin" },
        ],
        substitutes: ["Goose", "Dark-meat Chicken"],
        tip: "Score skin without piercing meat and render slowly from a cold pan before searing.",
      },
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
  onAddToDish,
}: {
  profile: FlavorProfile;
  onSelectIngredient: (name: string) => void;
  onAddToDish?: (name: string) => void;
}) {
  const [hovered, setHovered] = useState<(PairingItem & { kind: "classic" | "surprising" }) | null>(null);
  const allPairings = [
    ...profile.classic_pairings.map((p) => ({ ...p, kind: "classic" as const })),
    ...profile.surprising_pairings.map((p) => ({ ...p, kind: "surprising" as const })),
  ].slice(0, 6);

  const cx = 210;
  const cy = 140;
  const r = 98;

  return (
    <div className="space-y-2">
      <svg viewBox="0 0 420 280" className="w-full h-auto bg-stone-50 rounded-xl border border-stone-200">
        {allPairings.map((p, i) => {
          const angle = (i / Math.max(allPairings.length, 1)) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const isSurprising = p.kind === "surprising";
          const isHovered = hovered?.ingredient === p.ingredient;
          return (
            <g key={p.ingredient}>
              <line
                x1={cx}
                y1={cy}
                x2={x}
                y2={y}
                stroke={isSurprising ? "#d97706" : "#1e40af"}
                strokeWidth={isHovered ? 2.8 : 1.6}
                strokeDasharray={isSurprising ? "4 3" : undefined}
              />
              <g
                className="cursor-pointer"
                onMouseEnter={() => setHovered(p)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectIngredient(p.ingredient)}
              >
                <rect
                  x={x - 56}
                  y={y - 17}
                  width={112}
                  height={34}
                  rx={17}
                  fill={isHovered ? (isSurprising ? "#fef3c7" : "#dbeafe") : "#ffffff"}
                  stroke={isSurprising ? "#d97706" : "#1e40af"}
                  strokeWidth={isHovered ? 2.2 : 1.5}
                />
                <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#18181b">
                  {p.ingredient}
                </text>
              </g>
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r={42} fill="#1e40af" />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#ffffff">
          {profile.ingredient}
        </text>
      </svg>
      <div className="min-h-[36px] px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs flex items-center justify-between gap-2">
        {hovered ? (
          <>
            <span>
              <strong className={hovered.kind === "surprising" ? "text-amber-700" : "text-blue-800"}>
                {hovered.ingredient}
              </strong>{" "}
              ({Math.round(hovered.affinity * 100)}% match) — {hovered.bridge}
            </span>
            {onAddToDish && (
              <button
                type="button"
                onClick={() => onAddToDish(hovered.ingredient)}
                className="px-2 py-0.5 rounded bg-blue-800 text-white text-[11px] font-medium shrink-0"
              >
                + Dish
              </button>
            )}
          </>
        ) : (
          <span className="text-zinc-500">
            Hover any ingredient node to inspect its flavor bridge, or click to explore it.
          </span>
        )}
      </div>
    </div>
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
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [ingredient, setIngredient] = useState("Saffron");
  const [profile, setProfile] = useState<FlavorProfile | null>(null);
  const [pairA, setPairA] = useState("Saffron");
  const [pairB, setPairB] = useState("Cardamom");
  const [pairResult, setPairResult] = useState<PairBridgeResponse | null>(null);

  // Chef Dish Builder state
  const [dishPalette, setDishPalette] = useState<string[]>(() => {
    const param = new URLSearchParams(window.location.search).get("ingredients");
    if (param) {
      const parsed = param.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);
      if (parsed.length > 0) return parsed;
    }
    return ["Saffron", "Fennel", "Lemon"];
  });
  const [dishMethod, setDishMethod] = useState<"Roast" | "Braise" | "Crudo" | "Pastry" | "Broth">("Braise");
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (dishPalette.length > 0) {
      params.set("ingredients", dishPalette.join(","));
    } else {
      params.delete("ingredients");
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [dishPalette]);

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
          surprising_pairings: found.surprising ?? DEMO_PROFILE.surprising_pairings,
          substitutes: found.substitutes ?? DEMO_PROFILE.substitutes,
          culinary_tip: found.tip ?? DEMO_PROFILE.culinary_tip,
        });
      } else {
        setProfile({
          ...DEMO_PROFILE,
          ingredient: name,
          flavor_notes: ["aromatic", "savory", "balanced"],
          classic_pairings: [
            { ingredient: "Garlic", affinity: 0.89, bridge: "Savory aromatic backbone" },
            { ingredient: "Lemon", affinity: 0.87, bridge: "Bright acid lift" },
            { ingredient: "Thyme", affinity: 0.84, bridge: "Woody herbal framing" },
          ],
          surprising_pairings: [
            { ingredient: "Miso", affinity: 0.8, bridge: "Deep umami finish" },
            { ingredient: "Honey", affinity: 0.77, bridge: "Glaze balance" },
          ],
          substitutes: [],
          culinary_tip: `Pair ${name} with a contrasting bright acid or toasted spice to make its aromatics pop.`,
        });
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

  function copyShareLink() {
    void navigator.clipboard?.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  function computeSensoryProfile(names: string[]) {
    const scores: Record<string, number> = {
      Sweet: 2,
      Bright: 2,
      Earthy: 2,
      Spice: 2,
      Herbal: 2,
      Umami: 2,
    };
    const familyBoost: Record<string, keyof typeof scores> = {
      "Warm & Spiced": "Spice",
      "Citrus & Bright": "Bright",
      "Herbal & Green": "Herbal",
      "Earthy & Umami": "Umami",
      "Sweet & Floral": "Sweet",
      "Smoky & Pungent": "Earthy",
      "Seafood & Proteins": "Umami",
    };
    for (const name of names) {
      for (const fam of catalog) {
        const match = fam.ingredients.find((i) => i.name.toLowerCase() === name.toLowerCase());
        if (match) {
          const axis = familyBoost[fam.family];
          if (axis) scores[axis] = Math.min(10, scores[axis] + 3.5);
          if (match.notes.some((n) => ["sweet", "honeyed", "fruity", "tropical"].includes(n))) {
            scores.Sweet = Math.min(10, scores.Sweet + 2.5);
          }
          if (match.notes.some((n) => ["tart", "zesty", "sharp", "tangy"].includes(n))) {
            scores.Bright = Math.min(10, scores.Bright + 2.5);
          }
          if (match.notes.some((n) => ["earthy", "woody", "woodsy", "smoky"].includes(n))) {
            scores.Earthy = Math.min(10, scores.Earthy + 2.5);
          }
        }
      }
    }
    return Object.entries(scores).map(([label, value]) => ({
      label,
      value: Number(value.toFixed(1)),
    }));
  }

  function toggleDishIngredient(name: string) {
    setDishPalette((prev) => {
      const exists = prev.some((i) => i.toLowerCase() === name.toLowerCase());
      if (exists) {
        return prev.filter((i) => i.toLowerCase() !== name.toLowerCase());
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), name];
      }
      return [...prev, name];
    });
  }

  function randomizeDish() {
    const shuffledFamilies = [...catalog].sort(() => Math.random() - 0.5).slice(0, 3);
    const picks = shuffledFamilies
      .map((fam) => fam.ingredients[Math.floor(Math.random() * fam.ingredients.length)]?.name)
      .filter((n): n is string => Boolean(n));
    if (picks.length > 0) {
      setDishPalette(picks);
      void lookupFlavor(picks[0]);
    }
  }

  function getDishAnalysis() {
    const representedFamilies = new Set<string>();
    const collectedNotes = new Set<string>();
    for (const item of dishPalette) {
      for (const fam of catalog) {
        const match = fam.ingredients.find((i) => i.name.toLowerCase() === item.toLowerCase());
        if (match) {
          representedFamilies.add(fam.family);
          match.notes.forEach((n) => collectedNotes.add(n));
        }
      }
    }

    const hasBright = representedFamilies.has("Citrus & Bright");
    const hasUmami = representedFamilies.has("Earthy & Umami");
    const hasHerbal = representedFamilies.has("Herbal & Green");

    let hint = "Well-balanced multi-family palette. Ready to test on the pass.";
    if (dishPalette.length < 2) {
      hint = "Add at least 2 ingredients from different families to build contrast and depth.";
    } else if (!hasBright && dishMethod !== "Pastry") {
      hint = "Tip: Adding a Citrus & Bright note (like Lemon, Yuzu, or Sumac) will lift the finish.";
    } else if (!hasHerbal && dishMethod !== "Pastry") {
      hint = "Tip: Finish with a fresh Herbal & Green note (Basil, Thyme, or Mint) for aroma.";
    } else if (!hasUmami && (dishMethod === "Roast" || dishMethod === "Braise" || dishMethod === "Broth")) {
      hint = "Tip: Ground the dish with an Earthy & Umami base (Miso, Mushroom, or Black Garlic).";
    }

    const methodIdeas: Record<typeof dishMethod, string> = {
      Roast: `High-heat roasted ${dishPalette.join(", ")} finished with aromatic oil.`,
      Braise: `Slow-braised ${dishPalette.join(" & ")} in a reduced, glossy pan jus.`,
      Crudo: `Chilled crudo or composed salad featuring ${dishPalette.join(", ")} with crisp texture.`,
      Pastry: `Infused cream, tart, or sorbet layered with ${dishPalette.join(", ")}.`,
      Broth: `Clear aromatic broth steeped with ${dishPalette.join(", ")} and fresh finishing herbs.`,
    };

    return {
      families: Array.from(representedFamilies),
      notes: Array.from(collectedNotes).slice(0, 6),
      hint,
      concept: dishPalette.length > 0 ? methodIdeas[dishMethod] : "Pick ingredients below to start sketching a dish.",
    };
  }

  const dishAnalysis = getDishAnalysis();
  const normalizedDirQuery = directoryQuery.trim().toLowerCase();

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
          <section className="p-5 rounded-2xl bg-gradient-to-br from-blue-50/70 via-white to-amber-50/50 border border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-600" />
                  <h2 className="text-base font-bold text-stone-900">Interactive Dish Builder</h2>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-stone-200 text-zinc-600">
                    {dishPalette.length}/5 ingredients
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Combine ingredients from different flavor families to test balance, contrast, and dish concepts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyShareLink}
                  className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 hover:border-blue-500 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5 text-blue-800" />}
                  {copiedLink ? "Copied Link" : "Share Dish"}
                </button>
                <button
                  type="button"
                  onClick={randomizeDish}
                  className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 hover:border-blue-500 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Shuffle className="w-3.5 h-3.5 text-blue-800" /> Surprise Me
                </button>
                {dishPalette.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDishPalette([])}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-zinc-800"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-h-[36px]">
              {dishPalette.length === 0 ? (
                <span className="text-xs text-zinc-400">
                  Click + on any ingredient below to add it to your tasting palette.
                </span>
              ) : (
                dishPalette.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-800 text-white text-xs font-medium"
                  >
                    <button type="button" onClick={() => void lookupFlavor(item)} className="hover:underline">
                      {item}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item}`}
                      onClick={() => toggleDishIngredient(item)}
                      className="hover:text-blue-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-1.5">
                <div className="text-[11px] font-semibold text-zinc-500 uppercase">Technique</div>
                <div className="flex flex-wrap gap-1.5">
                  {(["Roast", "Braise", "Crudo", "Pastry", "Broth"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDishMethod(m)}
                      className={`px-2 py-0.5 rounded-md text-xs font-medium border ${
                        dishMethod === m
                          ? "bg-amber-600 text-white border-amber-600"
                          : "bg-stone-50 text-zinc-700 border-stone-200 hover:border-amber-400"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-1">
                <div className="text-[11px] font-semibold text-zinc-500 uppercase">Flavor Families Hit</div>
                <div className="flex flex-wrap gap-1">
                  {dishAnalysis.families.length > 0 ? (
                    dishAnalysis.families.map((f) => (
                      <span key={f} className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 text-[11px] font-medium">
                        {f}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-zinc-400">None selected</span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-1">
                <div className="text-[11px] font-semibold text-zinc-500 uppercase">Chef&apos;s Concept</div>
                <div className="text-xs text-stone-800">{dishAnalysis.concept}</div>
                <div className="text-[11px] text-amber-700 font-medium">{dishAnalysis.hint}</div>
              </div>
            </div>

            {dishPalette.length > 0 && (
              <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-2">
                <div className="text-[11px] font-semibold text-zinc-500 uppercase">
                  On the Tongue: Sensory Balance (0-10)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                  {computeSensoryProfile(dishPalette).map((axis) => (
                    <div key={axis.label} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-stone-700">{axis.label}</span>
                        <span className="font-mono text-zinc-500">{axis.value}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-800 transition-all"
                          style={{ width: `${Math.min(100, axis.value * 10)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">Chef&apos;s Flavor Directory</h2>
                <p className="text-xs text-zinc-500">
                  Click an ingredient to explore its pairing wheel, or press <strong>+</strong> to add it to your dish.
                </p>
              </div>
              <input
                className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                placeholder="Filter by ingredient or note (e.g. floral, smoky)..."
                value={directoryQuery}
                onChange={(e) => setDirectoryQuery(e.target.value)}
              />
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

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {catalog
                .filter((f) => selectedFamily === "All" || f.family === selectedFamily)
                .map((fam) => {
                  const visibleIngredients = fam.ingredients.filter(
                    (item) =>
                      !normalizedDirQuery ||
                      item.name.toLowerCase().includes(normalizedDirQuery) ||
                      item.notes.some((n) => n.toLowerCase().includes(normalizedDirQuery))
                  );
                  if (visibleIngredients.length === 0) return null;
                  return (
                    <div key={fam.family} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                      <div>
                        <div className="text-xs font-bold text-blue-900 uppercase tracking-wide">{fam.family}</div>
                        <div className="text-[11px] text-zinc-500">{fam.description}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {visibleIngredients.map((item) => {
                          const isSelected = ingredient.toLowerCase() === item.name.toLowerCase();
                          const inDish = dishPalette.some((d) => d.toLowerCase() === item.name.toLowerCase());
                          return (
                            <div
                              key={item.name}
                              className={`inline-flex items-center rounded-lg border text-xs font-medium overflow-hidden transition-colors ${
                                isSelected
                                  ? "bg-blue-800 text-white border-blue-800"
                                  : "bg-white text-zinc-800 border-stone-200 hover:border-blue-500"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => void lookupFlavor(item.name)}
                                className="px-2.5 py-1"
                              >
                                {item.name}
                              </button>
                              <button
                                type="button"
                                title={inDish ? "Remove from dish" : "Add to dish"}
                                onClick={() => toggleDishIngredient(item.name)}
                                className={`px-1.5 py-1 border-l ${
                                  isSelected
                                    ? "border-blue-700 hover:bg-blue-700"
                                    : inDish
                                      ? "border-stone-200 bg-amber-100 text-amber-800"
                                      : "border-stone-200 text-zinc-400 hover:text-blue-800 hover:bg-stone-50"
                                }`}
                              >
                                {inDish ? "✓" : "+"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lookupFlavor(ingredient);
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-stone-300 text-sm"
                placeholder="Search any ingredient (e.g. Saffron, Cardamom, Fennel, Mango)..."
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
              {profile && (
                <button
                  type="button"
                  onClick={() => toggleDishIngredient(profile.ingredient)}
                  className="px-3 py-2 rounded-lg border border-stone-300 hover:border-blue-600 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {dishPalette.some((d) => d.toLowerCase() === profile.ingredient.toLowerCase())
                    ? "In Dish"
                    : "Add to Dish"}
                </button>
              )}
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
                    <div className="text-xs font-semibold text-zinc-500 uppercase">
                      Classic Pairings (Score / 10)
                    </div>
                    <ul className="mt-1.5 space-y-2 text-xs">
                      {profile.classic_pairings.map((p) => {
                        const score10 = (p.affinity * 10).toFixed(1);
                        const kitchenFreq = Math.min(9.9, p.affinity * 10 + 0.3).toFixed(1);
                        return (
                          <li key={p.ingredient} className="p-2 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void lookupFlavor(p.ingredient)}
                                  className="font-bold text-blue-900 hover:underline"
                                >
                                  {p.ingredient}
                                </button>
                                <span className="px-1.5 py-0.5 rounded bg-blue-800 text-white font-mono text-[10px] font-semibold">
                                  {score10}/10
                                </span>
                                <span className="text-[10px] text-zinc-500">
                                  Aroma {score10} · Kitchen {kitchenFreq}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-600">{p.bridge}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleDishIngredient(p.ingredient)}
                              className="px-2 py-1 rounded bg-white border border-stone-200 hover:border-blue-500 text-[11px] font-medium shrink-0"
                            >
                              + Dish
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-amber-700 uppercase">
                      Surprising Pairings (Score / 10)
                    </div>
                    <ul className="mt-1.5 space-y-2 text-xs">
                      {profile.surprising_pairings.map((p) => {
                        const score10 = (p.affinity * 10).toFixed(1);
                        return (
                          <li key={p.ingredient} className="p-2 rounded-lg bg-amber-50/40 border border-amber-200/70 flex items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void lookupFlavor(p.ingredient)}
                                  className="font-bold text-amber-800 hover:underline"
                                >
                                  {p.ingredient}
                                </button>
                                <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-mono text-[10px] font-semibold">
                                  {score10}/10
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-600">{p.bridge}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleDishIngredient(p.ingredient)}
                              className="px-2 py-1 rounded bg-white border border-stone-200 hover:border-amber-500 text-[11px] font-medium shrink-0"
                            >
                              + Dish
                            </button>
                          </li>
                        );
                      })}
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
                    Interactive Pairing Wheel
                  </div>
                  <FlavorWheelSvg
                    profile={profile}
                    onSelectIngredient={(n) => void lookupFlavor(n)}
                    onAddToDish={(n) => toggleDishIngredient(n)}
                  />
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "thesaurus" && (
        <div className="space-y-6">
          <section className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-blue-900">Fine-Tuned Cloud Model &amp; Distilled Dataset on Hugging Face</div>
              <div className="text-zinc-600">
                Trained on free Google Colab T4 GPU with Unsloth QLoRA from The CookBook of Ingredients.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://huggingface.co/melvincarassco/chef-flavor-qwen2.5-3b"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-blue-800 text-white font-semibold hover:bg-blue-900"
              >
                Model: chef-flavor-qwen2.5-3b
              </a>
              <a
                href="https://huggingface.co/datasets/melvincarassco/cookbook-flavor-dataset"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-white border border-blue-300 text-blue-900 font-semibold hover:bg-blue-100"
              >
                Dataset: cookbook-flavor-dataset
              </a>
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
