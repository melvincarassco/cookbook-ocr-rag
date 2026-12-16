import base64
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Protocol, runtime_checkable

import fitz
import httpx
from rapidocr_onnxruntime import RapidOCR

from backend.app.core.config import Settings
from backend.app.core.schemas import OCRTier, PageOCRResult


@runtime_checkable
class FallbackOCRProtocol(Protocol):
    """Fallback OCR interface when primary RapidOCR returns low confidence or errors."""

    def extract(self, image_bytes: bytes, page_number: int) -> tuple[str, float, OCRTier]: ...


def _alnum_ratio(text: str) -> float:
    if not text:
        return 0.0
    alnum = sum(1 for ch in text if ch.isalnum())
    return alnum / len(text)


_METRIC_TOKEN_RE = re.compile(r"^\d+(?:[a-zA-Z]{1,4})$")


def _clean_word_ratio(text: str) -> float:
    """Detect garbled OCR text layers (e.g. 'S@ffr0n 1OOg cr3am') before indexing."""
    words = text.split()
    if not words:
        return 0.0
    clean = 0
    for raw in words:
        tok = raw.strip(".,;:!?()[]{}\"'%-/")
        if not tok:
            continue
        if tok.isalpha() or tok.isdigit() or _METRIC_TOKEN_RE.match(tok):
            clean += 1
    return clean / len(words)


class RapidOCREngine:
    """Lazy-loaded ONNX PaddleOCR engine."""

    def __init__(self) -> None:
        self._engine: RapidOCR | None = None

    def run(self, image_bytes: bytes) -> tuple[str, float]:
        if self._engine is None:
            self._engine = RapidOCR()
        result, _ = self._engine(image_bytes)
        if not result:
            return "", 0.0
        lines: list[str] = []
        confs: list[float] = []
        for item in result:
            # item = [box, text, confidence]
            if len(item) >= 3:
                lines.append(str(item[1]))
                confs.append(float(item[2]))
        joined = "\n".join(lines).strip()
        mean_conf = sum(confs) / len(confs) if confs else 0.0
        return joined, round(mean_conf, 4)


class TesseractAndVisionFallback(FallbackOCRProtocol):
    """Tier-2 fallback: tries local Tesseract binary, then Ollama Vision API."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def extract(self, image_bytes: bytes, page_number: int) -> tuple[str, float, OCRTier]:
        if shutil.which("tesseract") is not None:
            with tempfile.NamedTemporaryFile(suffix=".png") as tmp:
                Path(tmp.name).write_bytes(image_bytes)
                proc = subprocess.run(
                    ["tesseract", tmp.name, "stdout", "--psm", "3"],
                    capture_output=True,
                    text=True,
                    timeout=30,
                    check=False,
                )
                text = proc.stdout.strip()
                if len(text) >= self._settings.min_text_chars:
                    return text, 0.75, OCRTier.TESSERACT

        if self._settings.enable_vision_fallback:
            b64 = base64.b64encode(image_bytes).decode("ascii")
            try:
                with httpx.Client(timeout=self._settings.ollama_timeout_seconds) as client:
                    resp = client.post(
                        f"{self._settings.ollama_base_url.rstrip('/')}/api/generate",
                        json={
                            "model": self._settings.ollama_vision_model,
                            "prompt": (
                                "Transcribe all readable text, ingredient names, and headings "
                                "from this cookbook page accurately. Return plain text only."
                            ),
                            "images": [b64],
                            "stream": False,
                        },
                    )
                    if resp.status_code == 200:
                        text = str(resp.json().get("response", "")).strip()
                        if text:
                            return text, 0.80, OCRTier.OLLAMA_VISION
            except Exception:
                pass

        raise RuntimeError(f"All Tier-2 OCR fallbacks unavailable or empty on page {page_number}")


class MultiTierOCRPipeline:
    """3-Tier OCR Fallback: Text Layer -> RapidOCR -> Fallback (Tesseract / Ollama Vision)."""

    def __init__(
        self,
        settings: Settings,
        primary_ocr: RapidOCREngine | None = None,
        fallback_ocr: FallbackOCRProtocol | None = None,
    ) -> None:
        self._settings = settings
        self._primary = primary_ocr or RapidOCREngine()
        self._fallback = fallback_ocr or TesseractAndVisionFallback(settings)

    def process_page(self, page: fitz.Page, page_number: int) -> PageOCRResult:
        t0 = time.perf_counter()

        # Tier 0: Native PDF text layer (must pass both alnum and clean-word quality gates)
        raw_text = (page.get_text("text") or "").strip()
        if (
            len(raw_text) >= self._settings.min_text_chars
            and _alnum_ratio(raw_text) >= 0.45
            and _clean_word_ratio(raw_text) >= 0.70
        ):
            return PageOCRResult(
                page_number=page_number,
                tier_used=OCRTier.TEXT_LAYER,
                confidence=1.0,
                char_count=len(raw_text),
                text=raw_text,
                duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                fallback_triggered=False,
            )

        # Render page to PNG for OCR tiers
        pix = page.get_pixmap(dpi=self._settings.ocr_dpi)
        img_bytes = pix.tobytes("png")

        # Tier 1: RapidOCR (ONNX)
        primary_text = ""
        primary_conf = 0.0
        primary_err: str | None = None
        try:
            primary_text, primary_conf = self._primary.run(img_bytes)
            if (
                len(primary_text) >= self._settings.min_text_chars
                and primary_conf >= self._settings.min_ocr_confidence
            ):
                return PageOCRResult(
                    page_number=page_number,
                    tier_used=OCRTier.RAPIDOCR,
                    confidence=primary_conf,
                    char_count=len(primary_text),
                    text=primary_text,
                    duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                    fallback_triggered=False,
                )
        except Exception as exc:
            primary_err = str(exc)

        # Tier 2: Fallback OCR (Tesseract / Ollama Vision)
        try:
            fb_text, fb_conf, fb_tier = self._fallback.extract(img_bytes, page_number)
            return PageOCRResult(
                page_number=page_number,
                tier_used=fb_tier,
                confidence=fb_conf,
                char_count=len(fb_text),
                text=fb_text,
                duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                fallback_triggered=True,
            )
        except Exception as fb_exc:
            # Graceful degradation: keep low-confidence RapidOCR text if non-empty
            if primary_text:
                return PageOCRResult(
                    page_number=page_number,
                    tier_used=OCRTier.RAPIDOCR_LOW_CONF,
                    confidence=primary_conf,
                    char_count=len(primary_text),
                    text=primary_text,
                    duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                    fallback_triggered=True,
                    error=f"Fallback failed ({fb_exc}); kept low-conf RapidOCR",
                )
            return PageOCRResult(
                page_number=page_number,
                tier_used=OCRTier.FAILED,
                confidence=0.0,
                char_count=0,
                text="",
                duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                fallback_triggered=True,
                error=primary_err or str(fb_exc),
            )
