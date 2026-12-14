# Cookbook OCR RAG

Live Console: **https://melvincarassco.github.io/cookbook-ocr-rag/**

A resumable **3-tier OCR fallback RAG engine** built for large scanned PDFs (tested on the 320-page, 306 MB *The CookBook of Ingredients* PDF), combining **PyMuPDF**, **RapidOCR (ONNX)**, **Tesseract / Ollama Vision fallback**, **SQLite WAL page checkpointing**, and **Qdrant Hybrid Search (Dense + BM25 RRF)**.

## 3-Tier OCR Fallback Pipeline

1. **Tier 0 (`text_layer`)**: Checks native PDF text via PyMuPDF (`>= 50` chars, `>= 45%` alphanumeric).
2. **Tier 1 (`rapidocr`)**: Renders scanned pages at 200 DPI and runs local ONNX PaddleOCR (`RapidOCR`).
3. **Tier 2 (`tesseract` / `ollama_vision`)**: Triggered automatically when Tier 1 errors or returns confidence `< 0.55`. If Tier 2 is unavailable, gracefully falls back to `rapidocr_low_conf` when partial text exists.

Every processed page is checkpointed to SQLite WAL (`cookbook_ocr_state.db`), so interrupting and re-running `cookbook-ingest` skips already-completed pages.

## Quickstart

```bash
uv sync

# Ingest pages 1..15 (resumable; omit flags for all 320 pages)
make ingest-sample

# Start API (:8095) & React Console (:5173)
make dev-api
cd frontend && npm install && npm run dev
```
