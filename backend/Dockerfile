FROM python:3.12-slim-bookworm AS base
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH=/app/.venv/bin:$PATH
RUN pip install --no-cache-dir uv==0.13.15
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project --no-cache
COPY alembic.ini ./
COPY migrations ./migrations
COPY pulse ./pulse

FROM base AS test
RUN uv sync --frozen --no-install-project --no-cache
COPY tests ./tests
CMD ["pytest", "-q"]

FROM python:3.12-slim-bookworm AS server
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH=/app/.venv/bin:$PATH
COPY --from=base /app /app
USER 10001:10001
CMD ["uvicorn", "pulse.api:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
