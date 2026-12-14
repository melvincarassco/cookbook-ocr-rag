import { FormEvent, useEffect, useState } from "react";
import { BookOpen, FileScan, Send } from "lucide-react";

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

const DEMO_STATS: OCRStats = {
  total_pages_processed: 320,
  by_tier: { rapidocr: 294, ollama_vision: 22, text_layer: 4 },
  avg_confidence: 0.87,
  fallback_count: 22,
};

export default function App() {
  const [tab, setTab] = useState<"ask" | "ocr">("ask");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [stats, setStats] = useState<OCRStats | null>(null);
  const [pages, setPages] = useState<PageOCRResult[]>([]);

  useEffect(() => {
    Promise.all([
      fetch("/api/v1/ocr/stats").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/v1/ocr/pages?limit=30").then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([s, p]) => {
        setStats(s as OCRStats);
        setPages(p as PageOCRResult[]);
        setDemoMode(false);
      })
      .catch(() => {
        setDemoMode(true);
        setStats(DEMO_STATS);
        setPages([
          { page_number: 1, tier_used: "text_layer", confidence: 1.0, char_count: 340, duration_ms: 4.2, fallback_triggered: false },
          { page_number: 12, tier_used: "rapidocr", confidence: 0.91, char_count: 1420, duration_ms: 612.5, fallback_triggered: false },
          { page_number: 47, tier_used: "ollama_vision", confidence: 0.8, char_count: 1180, duration_ms: 2840.1, fallback_triggered: true },
        ]);
      });
  }, []);

  async function handleAsk(e: FormEvent) {
    e.preventDefault();
    if (!query.trim() || loading) return;
    if (demoMode) {
      setResponse({
        query,
        answer:
          "The CookBook of Ingredients notes that saffron threads (Crocus sativus) should be steeped in warm liquid for 15 minutes before adding to dishes to release aroma and color [1].",
        abstained: false,
        citations: [
          {
            index: 1,
            page_number: 248,
            ocr_tier: "rapidocr",
            ocr_confidence: 0.92,
            score: 0.0328,
            excerpt: "Saffron: Steep threads in warm stock or milk for 15 minutes before folding into risotto or paella...",
          },
        ],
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
          <h1 className="text-lg font-bold">Cookbook OCR RAG</h1>
          {demoMode && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
              Interactive Demo Mode
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setTab("ask")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === "ask" ? "bg-blue-800 text-white" : "bg-white border border-stone-200"}`}
          >
            Ask Ingredients
          </button>
          <button
            onClick={() => setTab("ocr")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === "ocr" ? "bg-blue-800 text-white" : "bg-white border border-stone-200"}`}
          >
            OCR Fallback Inspector
          </button>
        </div>
      </header>

      <div className="p-3 rounded-xl bg-white border border-stone-200 text-xs flex flex-wrap gap-2 items-center">
        <span className="font-semibold">3-Tier OCR Pipeline:</span>
        <span className="px-2 py-1 rounded bg-stone-100">Tier 0: PyMuPDF Text</span>
        <span>→</span>
        <span className="px-2 py-1 rounded bg-stone-100">Tier 1: RapidOCR (ONNX)</span>
        <span>→</span>
        <span className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">
          Tier 2 Fallback: Tesseract / Ollama Vision
        </span>
      </div>

      {tab === "ask" ? (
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
      ) : (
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
