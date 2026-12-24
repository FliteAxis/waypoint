FROM python:3.13-slim-trixie

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    WAYPOINT_DATA_DIR=/var/lib/waypoint HOME=/var/lib/waypoint
WORKDIR /opt/waypoint
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates libexpat1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 waypoint && useradd -u 10001 -g waypoint -M -d "$HOME" waypoint \
    && install -d -m 0700 -o waypoint -g waypoint "$HOME"
COPY requirements.txt .
RUN python -m pip install --no-cache-dir --only-binary=:all: -r requirements.txt
COPY server.py paths.py cifp.py facilities.py update.py traffic.py relief.py NOTICES.md LICENSE* ./
COPY public/ ./public/
USER 10001:10001
VOLUME ["/var/lib/waypoint"]
EXPOSE 8430
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 \
    CMD ["curl", "-q", "-fsS", "--max-time", "4", "http://127.0.0.1:8430/status.json"]
CMD ["python", "server.py", "--container"]
