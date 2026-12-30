# Multi-stage single-container build: React H5 + FastAPI + 100% offline RapidOCR (headless)
FROM node:22-slim AS frontend-builder
WORKDIR /build/frontend
RUN corepack enable
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm build

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=8080 \
    DATA_DIR=/app/data \
    FRONTEND_DIST_DIR=/app/frontend/dist \
    APP_TIMEZONE=Asia/Shanghai

WORKDIR /app

# Install minimal runtime libs for headless OpenCV/ONNX (no GUI libGL needed)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/pyproject.toml ./backend/pyproject.toml
COPY backend/app ./backend/app

RUN pip install --no-cache-dir -U pip && \
    pip install --no-cache-dir ./backend && \
    pip install --no-cache-dir --no-deps rapidocr-onnxruntime==1.4.4

# Offline build-time smoke test verifying bundled ONNX models exist with zero downloads
RUN python -c "import pathlib, rapidocr_onnxruntime as r; m=list((pathlib.Path(r.__file__).parent/'models').glob('*.onnx')); assert len(m)>=3, f'Missing ONNX models: {m}'; print('Offline RapidOCR models:', [p.name for p in m])"

COPY --from=frontend-builder /build/frontend/dist ./frontend/dist

RUN mkdir -p /app/data/uploads/menus /app/data/uploads/avatars
VOLUME ["/app/data"]
EXPOSE 8080

CMD ["uvicorn", "app.main:app", "--app-dir", "/app/backend", "--host", "0.0.0.0", "--port", "8080"]
