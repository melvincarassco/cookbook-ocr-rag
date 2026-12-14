.PHONY: sync dev-api dev-web test lint typecheck ingest-sample ingest-all

sync:
	uv sync

dev-api:
	uv run uvicorn backend.app.api.main:app --reload --port 8095

dev-web:
	cd frontend && npm run dev

test:
	uv run pytest -v -o cache_dir=/tmp/cookbook_pytest

lint:
	uv run ruff check --no-cache .

typecheck:
	uv run mypy --cache-dir=/dev/null backend

ingest-sample:
	uv run cookbook-ingest /Users/melvin.carassco/LEARN/TheCookBookofIngredients.pdf --start-page 1 --end-page 15

ingest-all:
	uv run cookbook-ingest /Users/melvin.carassco/LEARN/TheCookBookofIngredients.pdf
