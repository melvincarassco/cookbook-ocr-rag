import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Compass,
  FileScan,
  Flame,
  HelpCircle,
  Lightbulb,
  Link2,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Shuffle,
  Sparkles,
  X,
} from "lucide-react";
import {
  DIETARY_FILTERS,
  DietaryFilter,
  MODEL_FACTS,
  TRAINED_LESSONS,
  TrainedLesson,
  buildSmartAskResult,
  buildSmartIngredientProfile,
  buildSmartPairBridge,
  findClosestCatalogIngredient,
  getDietaryConflict,
  getSafeDietarySubstitute,
  suggestRecipesForDish,
} from "./data/trainedModelHelper";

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
  matchedTerms?: string[];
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
  dish_ideas?: string[];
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
  dish_ideas?: string[];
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
        name: "Blueberry",
        notes: ["sweet", "tart", "floral"],
        top_pairings: ["Lemon", "Cardamom", "Thyme"],
        surprising: [
          { ingredient: "Duck", affinity: 0.85, bridge: "Berry acidity and tannins cut rich rendered duck fat" },
          { ingredient: "Goat Cheese", affinity: 0.84, bridge: "Tangy creaminess highlights jammy berry sweetness" },
        ],
        substitutes: ["Blackberry", "Blackcurrant", "Bilberry"],
        tip: "Simmer lightly with lemon zest and a sprig of thyme for savory glazes, or fold fresh into tarts.",
        dish_ideas: [
          "Blueberry, Lemon & Cardamom Butter Galette",
          "Seared Duck Breast with Blueberry-Thyme Gastrique",
          "Whipped Ricotta Toast with Warm Blueberry Compote & Mint",
          "Wild Blueberry & Balsamic Vinaigrette over Bitter Greens",
        ],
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
      {
        name: "Bream",
        notes: ["sweet", "delicate", "clean"],
        top_pairings: ["Fennel", "Dill", "Tarragon"],
        surprising: [
          { ingredient: "Matcha", affinity: 0.79, bridge: "Grassy bitterness lifts sweet white flesh" },
          { ingredient: "Smoked Paprika", affinity: 0.82, bridge: "Warm smoke accents crisp pan-fried skin" },
        ],
        substitutes: ["Sea Bass", "Snapper"],
        tip: "Trim sharp dorsal and anal fin points before scaling; best simply pan-fried, grilled, or baked.",
      },
      {
        name: "Cuttlefish",
        notes: ["briny", "sweet", "tender"],
        top_pairings: ["Garlic", "Parsley", "Lemon"],
        surprising: [
          { ingredient: "Chili", affinity: 0.85, bridge: "Clean heat brightens sweet cephalopod ink & flesh" },
          { ingredient: "Fennel", affinity: 0.83, bridge: "Anise crunch balances slow-braised tenderness" },
        ],
        substitutes: ["Squid", "Octopus"],
        tip: "Casserole slowly and extensively; pan-frying for more than a minute toughens it and dulls translucency.",
      },
      {
        name: "Mussels",
        notes: ["briny", "sweet", "oceanic"],
        top_pairings: ["Garlic", "Butter", "Fennel"],
        surprising: [
          { ingredient: "Lemongrass", affinity: 0.86, bridge: "Citrusy aromatics lift steamed shellfish broth" },
          { ingredient: "Ginger", affinity: 0.84, bridge: "Warm spice cuts creamy mussel liquor" },
        ],
        substitutes: ["Clams", "Oysters"],
        tip: "Steam briefly with white wine, garlic, and herbs until shells just open.",
      },
      {
        name: "Mutton",
        notes: ["rich", "deep", "savory"],
        top_pairings: ["Rosemary", "Garlic", "Cumin"],
        surprising: [
          { ingredient: "Cardamom", affinity: 0.87, bridge: "Warm spice shines in slow rogan josh & biryani" },
          { ingredient: "Mint", affinity: 0.84, bridge: "Cooling lift against rich slow-braised fat" },
        ],
        substitutes: ["Lamb Shoulder", "Goat"],
        tip: "Braise, pot-roast, or grill slowly over longer periods for maximum flavor and tenderness.",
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
            Hover any bubble to see <strong>why</strong> they pair; click it to explore that ingredient.{" "}
            <span className="text-blue-800 font-medium">Solid blue = Classic</span> ·{" "}
            <span className="text-amber-700 font-medium">Dashed amber = Surprising</span>.
          </span>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<"chef" | "thesaurus" | "ask" | "how">("chef");
  const [demoMode, setDemoMode] = useState(false);

  // How It Works interactive state
  const [activeStep, setActiveStep] = useState<number>(0);
  const [lessonCategory, setLessonCategory] = useState<string>("All");
  const [lessonSearch, setLessonSearch] = useState<string>("");
  const [showScanDetails, setShowScanDetails] = useState<boolean>(false);
  const [showDishHelper, setShowDishHelper] = useState<boolean>(true);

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
      const parsed = param.split(",").map((s) => s.trim()).filter(Boolean);
      if (parsed.length > 0) return parsed;
    }
    return ["Saffron", "Fennel", "Lemon"];
  });
  const [dishMethod, setDishMethod] = useState<"Roast" | "Braise" | "Crudo" | "Pastry" | "Broth">("Braise");
  const [dishInput, setDishInput] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Feature #4: Station Prep Card state
  const [showPrepCard, setShowPrepCard] = useState(false);
  const [dishRoles, setDishRoles] = useState<Record<string, string>>({});
  const [platingNote, setPlatingNote] = useState("");
  const [copiedPrepCard, setCopiedPrepCard] = useState(false);

  // Feature #5: Dietary & Allergen Filter state
  const [dietaryFilters, setDietaryFilters] = useState<DietaryFilter[]>([]);

  function toggleDietaryFilter(id: DietaryFilter) {
    setDietaryFilters((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]));
  }

  function copyPrepCardText() {
    const sensory = computeSensoryProfile(dishPalette)
      .map((s) => `${s.label}: ${s.value}/10`)
      .join(" | ");
    const lines = [
      `STATION PREP CARD — ${dishMethod.toUpperCase()}`,
      `Ingredients (${dishPalette.length}):`,
      ...dishPalette.map((item) => `  - ${item} [${dishRoles[item] || "Component"}]`),
      `Flavor Families: ${dishAnalysis.families.join(", ") || "None"}`,
      `Concept: ${dishAnalysis.concept}`,
      `Chef's Balance Note: ${dishAnalysis.hint}`,
      `Taste Profile: ${sensory}`,
      ...(platingNote.trim() ? [`Plating Note: ${platingNote.trim()}`] : []),
    ];
    void navigator.clipboard?.writeText(lines.join("\n"));
    setCopiedPrepCard(true);
    setTimeout(() => setCopiedPrepCard(false), 1800);
  }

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
      setProfile(buildSmartIngredientProfile(name, catalog, DEMO_PROFILE));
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
      setPairResult(buildSmartPairBridge(pairA, pairB, catalog));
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
    await submitAskQuery(query);
  }

  async function submitAskQuery(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    if (demoMode) {
      setResponse(buildSmartAskResult(trimmed));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/v1/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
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
          if (axis) scores[axis] += 3.5;
          if (match.notes.some((n) => ["sweet", "honeyed", "fruity", "tropical"].includes(n))) {
            scores.Sweet += 2.5;
          }
          if (match.notes.some((n) => ["tart", "zesty", "sharp", "tangy"].includes(n))) {
            scores.Bright += 2.5;
          }
          if (match.notes.some((n) => ["earthy", "woody", "woodsy", "smoky"].includes(n))) {
            scores.Earthy += 2.5;
          }
        }
      }
    }
    const peak = Math.max(...Object.values(scores));
    const scale = peak > 10 ? 10 / peak : 1;
    return Object.entries(scores).map(([label, value]) => ({
      label,
      value: Number(Math.min(10, value * scale).toFixed(1)),
    }));
  }

  function toggleDishIngredient(name: string) {
    setDishPalette((prev) => {
      const exists = prev.some((i) => i.toLowerCase() === name.toLowerCase());
      if (exists) {
        return prev.filter((i) => i.toLowerCase() !== name.toLowerCase());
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
          <BookOpen className="w-5 h-5 text-blue-800 shrink-0" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold">Chef&apos;s Flavor &amp; Ingredient Studio</h1>
              {demoMode && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                  {MODEL_FACTS.totalLessons} Trained Lessons Loaded
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500">
              Plain-English pairing, substitute &amp; technique guide from <em>{MODEL_FACTS.cookbookTitle}</em>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab("chef")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${tab === "chef" ? "bg-blue-800 text-white" : "bg-white border border-stone-200 hover:border-blue-400"}`}
          >
            <ChefHat className="w-3.5 h-3.5" /> Chef&apos;s Dish Builder
          </button>
          <button
            onClick={() => setTab("thesaurus")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${tab === "thesaurus" ? "bg-blue-800 text-white" : "bg-white border border-stone-200 hover:border-blue-400"}`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Pairings &amp; Substitutes
          </button>
          <button
            onClick={() => setTab("ask")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${tab === "ask" ? "bg-blue-800 text-white" : "bg-white border border-stone-200 hover:border-blue-400"}`}
          >
            <Send className="w-3.5 h-3.5" /> Ask Cookbook AI
          </button>
          <button
            onClick={() => setTab("how")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${tab === "how" ? "bg-amber-600 text-white" : "bg-amber-50 text-amber-900 border border-amber-200 hover:border-amber-400"}`}
          >
            <HelpCircle className="w-3.5 h-3.5" /> How It Works
          </button>
        </div>
      </header>

      {tab === "chef" && (
        <div className="space-y-6">
          {showDishHelper && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-stone-700">
                  <strong>New here?</strong> Pick ingredients below to see how their tastes balance on the tongue
                  (<em>Sweet, Bright, Earthy, Spice, Herbal, Umami</em>). Click any ingredient name to inspect its pairing
                  wheel, or{" "}
                  <button
                    type="button"
                    onClick={() => setTab("how")}
                    className="underline font-semibold text-blue-800 hover:text-blue-900"
                  >
                    see how our Chef AI learned from the cookbook →
                  </button>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss tip"
                onClick={() => setShowDishHelper(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <section className="p-5 rounded-2xl bg-gradient-to-br from-blue-50/70 via-white to-amber-50/50 border border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-600" />
                  <h2 className="text-base font-bold text-stone-900">Interactive Dish Builder</h2>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-stone-200 text-zinc-600">
                    {dishPalette.length} {dishPalette.length === 1 ? "ingredient" : "ingredients"}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Combine ingredients from different flavor families to test balance, contrast, and dish concepts.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowPrepCard((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
                    showPrepCard
                      ? "bg-blue-800 text-white border-blue-800"
                      : "bg-white border-stone-300 hover:border-blue-500 text-stone-800"
                  }`}
                >
                  <Printer className="w-3.5 h-3.5" /> Prep Card
                </button>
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = dishInput.trim();
                if (!val) return;
                const matched = findClosestCatalogIngredient(val, catalog);
                const toAdd =
                  matched && matched.toLowerCase() === val.toLowerCase() ? matched : val;
                if (!dishPalette.some((d) => d.toLowerCase() === toAdd.toLowerCase())) {
                  toggleDishIngredient(toAdd);
                }
                void lookupFlavor(toAdd);
                setDishInput("");
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                list="dish-ingredient-options"
                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs"
                placeholder="Type or select any ingredient to add (e.g. Blueberry, Saffron, Salmon)..."
                value={dishInput}
                onChange={(e) => setDishInput(e.target.value)}
              />
              <datalist id="dish-ingredient-options">
                {catalog.flatMap((f) => f.ingredients).map((item) => (
                  <option key={item.name} value={item.name} />
                ))}
              </datalist>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add to Dish
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2 min-h-[36px]">
              {dishPalette.length === 0 ? (
                <span className="text-xs text-zinc-400">
                  Type an ingredient above or click + on any ingredient below to build your dish.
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

            {dishPalette.length > 0 &&
              (() => {
                const recipes = suggestRecipesForDish(dishPalette, dishMethod, catalog);
                if (recipes.length === 0) return null;
                return (
                  <div className="p-3.5 rounded-xl bg-white border border-stone-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-blue-900 uppercase">
                        Suggested Recipes for Your Ingredients ({recipes.length})
                      </div>
                      <span className="text-[11px] text-zinc-500">Tailored to {dishMethod}</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {recipes.map((r) => (
                        <div key={r.title} className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-stone-900">{r.title}</span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold shrink-0">
                              {r.style}
                            </span>
                          </div>
                          <p className="text-zinc-600 leading-relaxed">{r.description}</p>
                          {r.source && <div className="text-[10px] text-blue-800 font-medium">{r.source}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

            {dietaryFilters.length > 0 &&
              (() => {
                const conflicts = dishPalette
                  .map((item) => ({ item, reason: getDietaryConflict(item, dietaryFilters) }))
                  .filter((c): c is { item: string; reason: string } => Boolean(c.reason));
                if (conflicts.length === 0) return null;
                return (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1.5">
                    <div className="font-bold text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                      Dietary Filter Alert
                    </div>
                    <ul className="space-y-1 text-stone-700">
                      {conflicts.map((c) => (
                        <li key={c.item}>
                          <strong>{c.item}</strong> ({c.reason}) — Suggested swap:{" "}
                          <span className="text-blue-800 font-medium">{getSafeDietarySubstitute(c.item)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}

            {showPrepCard && dishPalette.length > 0 && (
              <div className="p-4 rounded-xl bg-white border-2 border-blue-200 space-y-3 print:border-stone-400">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
                  <div>
                    <div className="text-xs font-bold text-blue-900 uppercase tracking-wide">
                      Station Prep Card · {dishMethod}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Assign kitchen roles and copy or print for the pass.
                    </div>
                  </div>
                  <div className="flex items-center gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={copyPrepCardText}
                      className="px-2.5 py-1 rounded-lg bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      {copiedPrepCard ? <Check className="w-3 h-3" /> : <ClipboardCopy className="w-3 h-3" />}
                      {copiedPrepCard ? "Copied!" : "Copy Card"}
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" /> Print
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {dishPalette.map((item) => (
                    <div
                      key={item}
                      className="p-2 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-stone-900">{item}</span>
                      <select
                        value={dishRoles[item] || "Component"}
                        onChange={(e) => setDishRoles((prev) => ({ ...prev, [item]: e.target.value }))}
                        className="px-2 py-0.5 rounded border border-stone-300 bg-white text-[11px]"
                      >
                        <option value="Main">Main</option>
                        <option value="Base">Base</option>
                        <option value="Aromatic">Aromatic</option>
                        <option value="Acid">Acid / Lift</option>
                        <option value="Finish">Finish / Garnish</option>
                        <option value="Component">Component</option>
                      </select>
                    </div>
                  ))}
                </div>

                <input
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                  placeholder="Optional plating / service note (e.g. 'Serve warm in shallow bowl, finish with lemon zest')..."
                  value={platingNote}
                  onChange={(e) => setPlatingNote(e.target.value)}
                />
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

            <div className="flex flex-wrap items-center gap-1.5">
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

            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-stone-100">
              <span className="text-[11px] font-semibold text-zinc-500 inline-flex items-center gap-1 mr-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" /> Dietary Filters:
              </span>
              {DIETARY_FILTERS.map((df) => {
                const active = dietaryFilters.includes(df.id);
                return (
                  <button
                    key={df.id}
                    type="button"
                    onClick={() => toggleDietaryFilter(df.id)}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                      active
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-white text-zinc-700 border-stone-200 hover:border-emerald-500"
                    }`}
                  >
                    {df.label}
                  </button>
                );
              })}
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
                          const conflict = getDietaryConflict(item.name, dietaryFilters);
                          return (
                            <div
                              key={item.name}
                              title={conflict ?? undefined}
                              className={`inline-flex items-center rounded-lg border text-xs font-medium overflow-hidden transition-colors ${
                                isSelected
                                  ? "bg-blue-800 text-white border-blue-800"
                                  : conflict
                                    ? "bg-stone-100 text-zinc-400 border-stone-200 opacity-60"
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

            {normalizedDirQuery &&
              catalog
                .filter((f) => selectedFamily === "All" || f.family === selectedFamily)
                .every(
                  (fam) =>
                    fam.ingredients.filter(
                      (item) =>
                        item.name.toLowerCase().includes(normalizedDirQuery) ||
                        item.notes.some((n) => n.toLowerCase().includes(normalizedDirQuery))
                    ).length === 0
                ) &&
              (() => {
                const suggestion = findClosestCatalogIngredient(directoryQuery, catalog);
                const targetName = suggestion ?? directoryQuery.trim();
                return (
                  <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {suggestion ? (
                        <>
                          No exact match for <strong>&ldquo;{directoryQuery.trim()}&rdquo;</strong>. Did you mean{" "}
                          <strong className="text-blue-900">{suggestion}</strong>?
                        </>
                      ) : (
                        <>
                          <strong>&ldquo;{directoryQuery.trim()}&rdquo;</strong> isn&apos;t in the quick family cards
                          yet — you can still explore its flavor pairings, recipes, or add it to your dish!
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (suggestion) setDirectoryQuery(suggestion);
                          void lookupFlavor(targetName);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-blue-800 text-white font-semibold"
                      >
                        Explore {targetName}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleDishIngredient(targetName)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-blue-300 text-blue-900 font-semibold"
                      >
                        + Add to Dish
                      </button>
                    </div>
                  </div>
                );
              })()}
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
                                  Compatibility Score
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

                  {profile.dish_ideas && profile.dish_ideas.length > 0 && (
                    <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 text-xs space-y-1.5">
                      <div className="font-bold text-blue-900 uppercase text-[11px]">
                        What You Can Make With {profile.ingredient}
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-stone-700">
                        {profile.dish_ideas.map((idea) => (
                          <li key={idea}>{idea}</li>
                        ))}
                      </ul>
                    </div>
                  )}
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
              <div className="font-bold text-blue-900">
                Powered by Our Trained Chef AI ({MODEL_FACTS.totalLessons} Culinary Lessons)
              </div>
              <div className="text-zinc-600 mt-0.5">
                Learned from {MODEL_FACTS.uniquePages} pages (pp. {MODEL_FACTS.pageMin}–{MODEL_FACTS.pageMax}) of{" "}
                <em>{MODEL_FACTS.cookbookTitle}</em> — covering pairings, substitutes, and prep tips.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://huggingface.co/${MODEL_FACTS.modelId}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-blue-800 text-white font-semibold hover:bg-blue-900"
              >
                Trained Model (HF)
              </a>
              <a
                href={`https://huggingface.co/datasets/${MODEL_FACTS.datasetId}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-white border border-blue-300 text-blue-900 font-semibold hover:bg-blue-100"
              >
                {MODEL_FACTS.totalLessons} Training Lessons
              </a>
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-stone-900">Ingredient &amp; Substitute Lookup</h2>
              <p className="text-xs text-zinc-500">
                Type any ingredient (including seafood &amp; meats from the book like <em>Bream, Cuttlefish, Oysters, Mutton, Saffron</em>) to see its flavor notes, pairings, and substitutes.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lookupFlavor(ingredient);
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-stone-300 text-sm"
                placeholder="Enter an ingredient (e.g. Saffron, Cuttlefish, Bream, Mango)..."
                value={ingredient}
                onChange={(e) => setIngredient(e.target.value)}
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" /> {loading ? "Loading..." : "Look Up Flavor"}
              </button>
              {!demoMode && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void lookupFlavor(ingredient, true)}
                  className="px-3 py-2 rounded-lg border border-blue-800 text-blue-800 text-xs font-semibold hover:bg-blue-50"
                >
                  Deep AI (Ollama)
                </button>
              )}
            </form>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-zinc-500">Quick try:</span>
              {["Saffron", "Oysters", "Cuttlefish", "Bream", "Mutton", "Cardamom"].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => void lookupFlavor(item)}
                  className="px-2.5 py-1 rounded-full bg-stone-100 hover:bg-blue-50 hover:text-blue-800 border border-stone-200 font-medium"
                >
                  {item}
                </button>
              ))}
            </div>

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
                          <strong>{p.ingredient}</strong> ({(p.affinity * 10).toFixed(1)}/10) — {p.bridge}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-amber-700 uppercase">Surprising Pairings</div>
                    <ul className="mt-1 space-y-1 text-xs">
                      {profile.surprising_pairings.map((p) => (
                        <li key={p.ingredient}>
                          <strong>{p.ingredient}</strong> ({(p.affinity * 10).toFixed(1)}/10) — {p.bridge}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
                    <div>
                      <strong>Chef&apos;s Tip:</strong> {profile.culinary_tip}
                    </div>
                    {profile.substitutes.length > 0 && (
                      <div className="text-zinc-600">
                        <strong>Substitutes:</strong> {profile.substitutes.join(", ")}
                      </div>
                    )}
                    {profile.citations.length > 0 && (
                      <div className="text-[11px] text-zinc-500 pt-1">
                        Source: <em>{MODEL_FACTS.cookbookTitle}</em> (p. {profile.citations.map((c) => c.page_number).join(", p. ")})
                      </div>
                    )}
                  </div>

                  {profile.dish_ideas && profile.dish_ideas.length > 0 && (
                    <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 text-xs space-y-1.5">
                      <div className="font-bold text-blue-900 uppercase text-[11px]">
                        What You Can Make With {profile.ingredient}
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-stone-700">
                        {profile.dish_ideas.map((idea) => (
                          <li key={idea}>{idea}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-xs font-semibold text-zinc-500 uppercase mb-2">
                    Interactive Pairing Wheel (hover or click any bubble)
                  </div>
                  <FlavorWheelSvg profile={profile} onSelectIngredient={(n) => void lookupFlavor(n)} />
                </div>
              </div>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
            <div>
              <div className="text-sm font-bold">Two-Ingredient Flavor Bridge Checker</div>
              <p className="text-xs text-zinc-500">
                Test whether two ingredients work together—and <strong>why</strong> they bridge on the palate.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-zinc-500">Try a pair:</span>
              {[
                ["Saffron", "White Chocolate"],
                ["Lemon", "Oysters"],
                ["Duck", "Cherry"],
                ["Bream", "Fennel"],
              ].map(([a, b]) => (
                <button
                  key={`${a}-${b}`}
                  type="button"
                  onClick={() => {
                    setPairA(a);
                    setPairB(b);
                    if (demoMode) {
                      setPairResult(buildSmartPairBridge(a, b, catalog));
                    }
                  }}
                  className="px-2.5 py-1 rounded-full bg-stone-100 hover:bg-blue-50 hover:text-blue-800 border border-stone-200 font-medium"
                >
                  {a} + {b}
                </button>
              ))}
            </div>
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
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm">
                    {pairResult.ingredient_a} + {pairResult.ingredient_b}
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-800 text-white font-semibold">
                    {(pairResult.compatibility_score * 10).toFixed(1)}/10 Match (
                    {Math.round(pairResult.compatibility_score * 100)}%)
                  </span>
                </div>
                <div className="text-stone-700 leading-relaxed">{pairResult.explanation}</div>
                {pairResult.shared_notes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-zinc-500">Shared notes:</span>
                    {pairResult.shared_notes.map((n) => (
                      <span key={n} className="px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700">
                        {n}
                      </span>
                    ))}
                  </div>
                )}
                {pairResult.suggested_dish && (
                  <div className="text-blue-800 font-medium">
                    Dish Idea: {pairResult.suggested_dish}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "ask" && (
        <div className="space-y-4">
          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <div>
              <h2 className="text-base font-bold text-stone-900">Ask the Cookbook AI</h2>
              <p className="text-xs text-zinc-500">
                Ask any question about pairings, substitutes, or cooking technique. Answers search{" "}
                <strong>{MODEL_FACTS.totalLessons} trained lessons</strong> plus{" "}
                <strong>{MODEL_FACTS.expandedLessons} expanded cookbook pages</strong> (pp. {MODEL_FACTS.pageMin}–{MODEL_FACTS.expandedPageMax}) of{" "}
                <em>{MODEL_FACTS.cookbookTitle}</em>.
              </p>
            </div>

            <form onSubmit={handleAsk} className="flex gap-2">
              <input
                className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-sm"
                placeholder="Ask about an ingredient, substitute, or cooking tip (e.g. cuttlefish, salmon substitute, oysters)..."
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

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-500 uppercase">
                Click an example question to see it in action
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "What flavor note does lemon juice bring out in oysters?",
                  "What is a suitable substitute for Atlantic salmon?",
                  "How should cuttlefish be prepared to maintain its texture?",
                  "What are classic and surprising pairings for bream fish?",
                  "How should mutton be prepared for best flavor and tenderness?",
                ].map((sampleQ) => (
                  <button
                    key={sampleQ}
                    type="button"
                    onClick={() => void submitAskQuery(sampleQ)}
                    className="px-2.5 py-1 rounded-lg bg-stone-50 hover:bg-blue-50 border border-stone-200 hover:border-blue-300 text-xs text-stone-700 text-left"
                  >
                    {sampleQ}
                  </button>
                ))}
              </div>
            </div>

            {response && (
              <div className="space-y-4 pt-2">
                <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 text-xs space-y-2">
                  <div className="font-bold text-blue-900 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5" /> How the AI Found This Answer
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="p-2 rounded-lg bg-white border border-blue-100">
                      <div className="font-semibold text-stone-800">1. Key words spotted</div>
                      <div className="text-zinc-600 mt-0.5">
                        {response.matchedTerms && response.matchedTerms.length > 0
                          ? response.matchedTerms.join(", ")
                          : "Full question meaning"}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-blue-100">
                      <div className="font-semibold text-stone-800">2. Searched Chef AI memory</div>
                      <div className="text-zinc-600 mt-0.5">
                        Checked {MODEL_FACTS.totalLessons} distilled cookbook lessons
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-blue-100">
                      <div className="font-semibold text-stone-800">3. Grounded in book pages</div>
                      <div className="text-zinc-600 mt-0.5">
                        {response.citations.length > 0
                          ? `Verified on page${response.citations.length > 1 ? "s" : ""} ${response.citations.map((c) => c.page_number).join(", ")}`
                          : "No exact page match found"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-sm leading-relaxed whitespace-pre-line">
                  {response.answer}
                </div>

                {response.citations.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-zinc-500 uppercase">
                      Cookbook Source Pages ({response.citations.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {response.citations.map((c) => (
                        <div key={c.index} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                          <div className="font-semibold text-blue-900">
                            [{c.index}] {MODEL_FACTS.cookbookTitle} — Page {c.page_number}
                          </div>
                          <p className="text-zinc-600 mt-1">{c.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "how" && (
        <div className="space-y-6">
          <section className="p-5 rounded-2xl bg-gradient-to-br from-blue-50/70 via-white to-amber-50/60 border border-stone-200 space-y-4">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                How This Kitchen AI Works (In Plain English)
              </h2>
              <p className="text-xs text-zinc-600 mt-0.5">
                No technical background needed. Click any step below to see how we turned a 320-page physical cookbook
                into an interactive sous-chef for flavor pairings, substitutes, and prep tips.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                {
                  step: "Step 1",
                  title: "Reading the Cookbook",
                  short: "320 scanned pages",
                  detail:
                    "We scanned all 320 pages of The CookBook of Ingredients into searchable text. Whenever a page had tricky fonts or layout, an AI vision reader double-checked it so nothing was missed.",
                  example: "Example: Page 94 on Cuttlefish & Page 248 on Saffron became clean, searchable text.",
                },
                {
                  step: "Step 2",
                  title: "Extracting Chef Lessons",
                  short: `${MODEL_FACTS.totalLessons} Q&A lessons`,
                  detail: `From ${MODEL_FACTS.uniquePages} pages (pp. ${MODEL_FACTS.pageMin}–${MODEL_FACTS.pageMax}), we distilled ${MODEL_FACTS.totalLessons} practical kitchen Q&As covering pairings, substitutes, prep methods, and classic dishes.`,
                  example:
                    "Example: 'How should cuttlefish be prepared?' → 'Casserole slowly; pan-frying over 1 min toughens it.' (p. 94)",
                },
                {
                  step: "Step 3",
                  title: "Training the Chef AI",
                  short: "Qwen2.5-3B fine-tuned",
                  detail: `We trained a dedicated culinary AI (${MODEL_FACTS.modelId}) on ${MODEL_FACTS.trainCount} training lessons and tested it on ${MODEL_FACTS.evalCount} unseen questions so it speaks like a knowledgeable chef.`,
                  example:
                    "Instead of guessing from generic internet recipes, the AI prioritizes flavor rules from the cookbook.",
                },
                {
                  step: "Step 4",
                  title: "Helping You Plate",
                  short: "Interactive kitchen tools",
                  detail:
                    "Use Dish Builder to check taste balance, Pairings & Substitutes to test two ingredients or swap missing ones, and Ask Cookbook AI to get page-cited answers.",
                  example:
                    "Every score, substitute, and tip links back to real flavor notes or an exact cookbook page.",
                },
              ].map((item, idx) => {
                const isActive = activeStep === idx;
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      isActive
                        ? "bg-blue-800 text-white border-blue-800 shadow-sm"
                        : "bg-white text-stone-800 border-stone-200 hover:border-blue-400"
                    }`}
                  >
                    <div className={`text-[10px] font-bold uppercase ${isActive ? "text-blue-200" : "text-blue-800"}`}>
                      {item.step}
                    </div>
                    <div className="text-sm font-bold mt-0.5">{item.title}</div>
                    <div className={`text-xs mt-1 ${isActive ? "text-blue-100" : "text-zinc-500"}`}>{item.short}</div>
                  </button>
                );
              })}
            </div>

            {(() => {
              const stepData = [
                {
                  title: "Step 1: Turning Paper Pages into Searchable Text",
                  detail:
                    "We scanned all 320 pages of The CookBook of Ingredients. Standard text pages were read directly, scanned pages were read automatically, and 22 tricky pages were re-read by a vision AI for accuracy (87% average readability).",
                  example: "Cookbook Page 94 → Extracted Cuttlefish prep & texture notes.",
                },
                {
                  title: `Step 2: Distilling ${MODEL_FACTS.totalLessons} Practical Chef Lessons`,
                  detail: `Instead of dumping raw textbook paragraphs, we extracted ${MODEL_FACTS.totalLessons} clear chef Q&A lessons across ${MODEL_FACTS.uniquePages} pages: ${MODEL_FACTS.categoryCounts.map((c) => `${c.count} ${c.category}`).join(", ")}.`,
                  example: "Page 65 → 'Substitute for Atlantic salmon?' → 'Chinook salmon (slightly leaner, still succulent and sweet).'",
                },
                {
                  title: "Step 3: Training Our Dedicated Chef AI Model",
                  detail: `We fine-tuned ${MODEL_FACTS.baseModel} on ${MODEL_FACTS.trainCount} of those lessons (holding back ${MODEL_FACTS.evalCount} to test accuracy) and published both the model and dataset openly on Hugging Face.`,
                  example: `Model: ${MODEL_FACTS.modelId} · Dataset: ${MODEL_FACTS.datasetId}`,
                },
                {
                  title: "Step 4: Using the Studio During Prep & Menu Design",
                  detail:
                    "Click ingredients in Dish Builder to balance Sweet, Bright, Earthy, Spice, Herbal, and Umami. Use Pairings & Substitutes when you're missing an ingredient, or Ask Cookbook AI for exact page-cited advice.",
                  example: "Tip: Click any lesson below to test it live in Ask Cookbook AI!",
                },
              ][activeStep];
              return (
                <div className="p-4 rounded-xl bg-white border border-stone-200 space-y-1.5 text-xs">
                  <div className="font-bold text-sm text-stone-900">{stepData.title}</div>
                  <p className="text-stone-700 leading-relaxed">{stepData.detail}</p>
                  <div className="text-blue-800 font-medium pt-0.5">{stepData.example}</div>
                </div>
              );
            })()}
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
            <h3 className="text-sm font-bold text-stone-900">Reading the Kitchen Scores &amp; Visuals</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                <div className="font-bold text-blue-900">Compatibility Score (e.g. 9.2/10)</div>
                <p className="text-zinc-600">
                  Shows how strongly two ingredients belong together based on shared aroma notes and classic kitchen use.
                  8.5+ is a reliable crowd-pleaser; 7.5–8.4 is a creative contrast.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                <div className="font-bold text-amber-800">Classic vs. Surprising Lines</div>
                <p className="text-zinc-600">
                  On the Pairing Wheel, <strong className="text-blue-800">solid blue</strong> lines are traditional
                  matches (like Saffron + Rice), while <strong className="text-amber-700">dashed amber</strong> lines
                  are unexpected twists (like Saffron + White Chocolate).
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                <div className="font-bold text-stone-800">On the Tongue (6 Taste Bars)</div>
                <p className="text-zinc-600">
                  Tracks whether your dish leans <em>Sweet, Bright, Earthy, Spice, Herbal,</em> or <em>Umami</em>. If a
                  dish tastes flat, look for the lowest bar—often adding Bright (acid) or Herbal (fresh finish) wakes it up.
                </p>
              </div>
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Explore What Our Chef AI Learned ({MODEL_FACTS.totalLessons} Real Lessons)
                </h3>
                <p className="text-xs text-zinc-500">
                  Browse actual knowledge extracted from our trained model&apos;s dataset. Click &ldquo;Ask AI&rdquo; on any card to test it.
                </p>
              </div>
              <input
                className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                placeholder="Search lessons (e.g. salmon, mussel, stew)..."
                value={lessonSearch}
                onChange={(e) => setLessonSearch(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setLessonCategory("All")}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                  lessonCategory === "All"
                    ? "bg-blue-800 text-white border-blue-800"
                    : "bg-stone-50 text-zinc-700 border-stone-200 hover:border-blue-400"
                }`}
              >
                All ({MODEL_FACTS.totalLessons})
              </button>
              {MODEL_FACTS.categoryCounts.map((c) => (
                <button
                  key={c.category}
                  type="button"
                  onClick={() => setLessonCategory(c.category)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                    lessonCategory === c.category
                      ? "bg-blue-800 text-white border-blue-800"
                      : "bg-stone-50 text-zinc-700 border-stone-200 hover:border-blue-400"
                  }`}
                >
                  {c.category} ({c.count})
                </button>
              ))}
            </div>

            {(() => {
              const q = lessonSearch.trim().toLowerCase();
              const filtered = TRAINED_LESSONS.filter((l: TrainedLesson) => {
                const catOk = lessonCategory === "All" || l.category === lessonCategory;
                const textOk =
                  !q ||
                  l.question.toLowerCase().includes(q) ||
                  l.answer.toLowerCase().includes(q);
                return catOk && textOk;
              });
              const shown = filtered.slice(0, 12);
              return (
                <div className="space-y-3">
                  <div className="text-[11px] text-zinc-500">
                    Showing {shown.length} of {filtered.length} matching lessons
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {shown.map((lesson) => (
                      <div
                        key={lesson.id}
                        className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold">
                              {lesson.category}
                            </span>
                            <span className="text-[11px] text-zinc-500 font-medium">Page {lesson.page}</span>
                          </div>
                          <div className="font-bold text-stone-900">{lesson.question}</div>
                          <p className="text-zinc-600 leading-relaxed">{lesson.answer}</p>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setTab("ask");
                              void submitAskQuery(lesson.question);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 hover:border-blue-500 text-[11px] font-semibold text-blue-800"
                          >
                            Test in Ask AI →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </section>

          <section className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
            <button
              type="button"
              onClick={() => setShowScanDetails((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-2 font-semibold text-sm">
                <FileScan className="w-4 h-4 text-blue-800" />
                <span>Book Digitization &amp; Scan Quality (320 Pages)</span>
              </div>
              {showScanDetails ? (
                <ChevronUp className="w-4 h-4 text-zinc-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-500" />
              )}
            </button>
            <p className="text-xs text-zinc-500">
              Behind the scenes, we checked every page of the physical book to make sure recipes and ingredient notes were read accurately.
            </p>
            {showScanDetails && (
              <div className="space-y-4 pt-2">
                {stats && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                      <div className="text-zinc-500">Cookbook Pages Read</div>
                      <div className="text-lg font-bold">{stats.total_pages_processed}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                      <div className="text-zinc-500">Average Readability</div>
                      <div className="text-lg font-bold">{(stats.avg_confidence * 100).toFixed(1)}%</div>
                    </div>
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                      <div className="text-zinc-500">Pages Double-Checked by AI Vision</div>
                      <div className="text-lg font-bold">{stats.fallback_count}</div>
                    </div>
                  </div>
                )}
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-left text-zinc-500">
                      <th className="py-2">Page</th>
                      <th>How It Was Read</th>
                      <th>Readability</th>
                      <th>Characters</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pages.map((p) => {
                      const friendlyTier =
                        p.tier_used === "text_layer"
                          ? "Direct Digital Text"
                          : p.tier_used === "rapidocr"
                            ? "Standard Page Scan"
                            : "AI Vision Re-read";
                      return (
                        <tr key={p.page_number} className="border-b border-stone-100">
                          <td className="py-2 font-mono">{p.page_number}</td>
                          <td>{friendlyTier}</td>
                          <td>{Math.round(p.confidence * 100)}%</td>
                          <td>{p.char_count}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
