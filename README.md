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

## Cloud Fine-Tuning & Hugging Face Hub (Zero Local GPU Load)

- **Fine-Tuned Model:** [melvincarassco/chef-flavor-qwen2.5-3b](https://huggingface.co/melvincarassco/chef-flavor-qwen2.5-3b)
- **Distilled Dataset:** [melvincarassco/cookbook-flavor-dataset](https://huggingface.co/datasets/melvincarassco/cookbook-flavor-dataset)
- **Gradio Space App:** [hf_space/app.py](hf_space/app.py)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/melvincarassco/cookbook-ocr-rag/blob/main/notebooks/train_and_publish_hf.ipynb)

1. Export already-extracted OCR pages from `cookbook_ocr_state.db` without running any local LLM:
   ```bash
   uv run cookbook-export --output data/ocr_pages.jsonl
   ```
2. Click **Open in Colab** above (select **Runtime -> Change runtime type -> T4 GPU**).
3. Add your Hugging Face Write token in Colab Secrets as `HF_TOKEN`, upload `data/ocr_pages.jsonl`, and run all cells to:
   - Distill derived culinary Q&A and structured flavor-pairing JSON (`melvincarassco/cookbook-flavor-dataset`).
   - Fine-tune `Qwen2.5-3B-Instruct` via Unsloth 4-bit QLoRA and publish to Hugging Face Hub (`melvincarassco/chef-flavor-qwen2.5-3b`).
