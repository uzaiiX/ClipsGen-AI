# Shared image for FastAPI and the Celery worker.
# Build context: repository root (see docker-compose.yml).

FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app

RUN apt-get update && apt-get install -y --no-install-recommends \
        ffmpeg \
        libgl1 \
        libglib2.0-0 \
        libsm6 \
        libxext6 \
        libxrender1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY api_clipsai/requirements.txt /app/requirements.txt
COPY docker/api/install-python-deps.sh /tmp/install-python-deps.sh
# Strip CRLF so Windows checkouts still run this script.
RUN sed -i 's/\r$//' /tmp/install-python-deps.sh && sh /tmp/install-python-deps.sh

COPY api_clipsai/ /app/
COPY docker/api/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

EXPOSE 8000

ENTRYPOINT ["/entrypoint.sh"]
CMD ["fastapi", "run", "--host", "0.0.0.0", "--port", "8000"]
