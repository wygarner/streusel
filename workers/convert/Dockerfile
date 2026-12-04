# Conversion worker image (CPU). Build from the repo root:
#   docker build -f workers/convert/Dockerfile -t streusel-worker .
#   docker build -f workers/convert/Dockerfile --target test -t streusel-worker-test .
FROM python:3.12-slim AS runtime
# Set by BuildKit for each platform being built.
ARG TARGETARCH
# sphn (a demucs dependency) publishes no Linux arm64 wheel, so on arm64 uv builds it from source:
# a C toolchain for its Rust build, plus Opus (libopus-dev) for its audiopus binding.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && if [ "$TARGETARCH" = "arm64" ]; then \
      apt-get install -y --no-install-recommends gcc libc6-dev pkg-config libopus-dev; \
    fi \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 10001 worker
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_NO_CACHE=1 \
    UV_PYTHON_DOWNLOADS=never \
    PATH=/app/.venv/bin:$PATH \
    HF_HOME=/app/models/hf \
    TORCH_HOME=/app/models/torch \
    CONVERSION_RESULT_SCHEMA=/app/contract/conversion-result.schema.json \
    SEPARATION_MODEL_SCHEMA=/app/contract/separation-model.json \
    MODELS_DIR=/models \
    STORAGE_DIR=/data \
    WORKER_DEVICE=cpu
WORKDIR /app
COPY workers/convert/pyproject.toml workers/convert/uv.lock ./
RUN uv sync --locked --extra ml --no-dev --no-install-project
COPY workers/convert/src ./src
COPY packages/shared/schema/conversion-result.schema.json /app/contract/
COPY packages/shared/schema/separation-model.json /app/contract/
RUN uv sync --locked --extra ml --no-dev \
 && mkdir -p /app/models /data /models \
 && chown -R worker /app/models /data /models
USER worker
# Basic Pitch ships its Apache-licensed model in its package. Demucs weights are never baked into
# runtime/release images: operators fetch them explicitly into the /models volume (#76).
RUN python -m streusel_convert warmup
# A running worker never reaches the network for models.
ENV HF_HUB_OFFLINE=1
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD ["python", "-m", "streusel_convert", "health"]
ARG RELEASE=dev
ENV RELEASE=$RELEASE
ENTRYPOINT ["python", "-m", "streusel_convert"]
CMD ["run"]

FROM runtime AS test
USER root
RUN uv sync --locked --extra ml
COPY workers/convert/tests ./tests
COPY workers/convert/pyproject.toml ./
USER worker
# Test images are never published. The operator approved a consented test-only fetch so the real
# Demucs integration stays covered without putting the checkpoint in any release artifact.
RUN python -m streusel_convert fetch-models --accept-terms
ENTRYPOINT []
CMD ["pytest", "-q", "-m", "not db"]

# Last stage = what a plain `docker build` produces: the runtime image, not the test one.
FROM runtime AS release
