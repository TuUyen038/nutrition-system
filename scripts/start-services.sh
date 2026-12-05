#!/usr/bin/env bash
# Chạy ai-service (port 8000) + ngrok tunnel cho backend trên Render.
# Dùng:  ./start-ai.sh      Dừng: Ctrl+C
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NGROK_URL="https://pursuable-riverbank-flavored.ngrok-free.dev"
PORT=8000

cd "$ROOT/ai-service"
[ -x venv/bin/uvicorn ] || { echo "Thiếu venv/bin/uvicorn (xem ai-service/README.md)"; exit 1; }
command -v ngrok >/dev/null || { echo "Chưa cài ngrok"; exit 1; }
if lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Cổng $PORT đang được dùng. Tắt tiến trình cũ trước (lsof -iTCP:$PORT -sTCP:LISTEN)."; exit 1
fi

cleanup() { echo; echo "Đang dừng..."; kill "${AI_PID:-}" "${NGROK_PID:-}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

venv/bin/uvicorn app.main:app --host 0.0.0.0 --port $PORT &
AI_PID=$!

echo "Đợi ai-service tải model..."
for _ in $(seq 1 120); do
  curl -sf "http://localhost:$PORT/health" >/dev/null && break
  kill -0 "$AI_PID" 2>/dev/null || { echo "ai-service bị dừng"; exit 1; }
  sleep 2
done

ngrok http --url="$NGROK_URL" $PORT --log=stdout >/tmp/ngrok-ai.log &
NGROK_PID=$!
sleep 3
echo "ai-service: http://localhost:$PORT  |  public: $NGROK_URL"
echo "Ctrl+C để dừng ai-service + ngrok tunnel"
# Đánh thức backend Render (bản free ngủ khi không dùng, lần đầu mất 30–60s)
BACKEND_URL="https://nutrition-system-backend.onrender.com"
echo "Đánh thức backend Render (có thể mất tới 90s)..."
if curl -s -o /dev/null -m 120 "$BACKEND_URL/api/auth/me"; then
  echo "Backend đã sẵn sàng. Có thể mở app."
else
  echo "Backend chưa phản hồi, thử lại bằng: curl $BACKEND_URL/api/auth/me"
fi

wait
