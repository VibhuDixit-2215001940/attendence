FROM python:3.10-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    tzdata \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .

# IST wall-clock for logs; attendance date math also uses explicit IST helpers in code.
ENV TZ=Asia/Kolkata
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app:/app/backend
ENV PORT=8000
ENV ENABLE_CRAWLER=1
# Mount a Railway volume at /data and set DATA_DIR=/data so SQLite survives redeploys.
ENV DATA_DIR=/data

EXPOSE 8000

# Single worker is required: the in-process crawler must not be duplicated.
CMD ["sh", "-c", "mkdir -p ${DATA_DIR:-/data} && if [ -d backend ]; then cd backend; fi && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
