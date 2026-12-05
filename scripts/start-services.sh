#!/usr/bin/env bash
# Chạy ai-service (8000) + search-service (8001) + ngrok tunnel cho backend trên Render.
# Dùng:  ./scripts/start-services.sh [all|ai|search]   (mặc định: all)     Dừng: Ctrl+C
#
# Biến môi trường (tuỳ chọn):
#   NGROK_URL  domain ngrok duy nhất (mặc định: domain cũ bên dưới). Chia theo path qua scripts/gateway.py:
#                <NGROK_URL>/ai-service      -> ai-service     (AI_SERVICE_URL trên Render)
#                <NGROK_URL>/search-service  -> search-service (MAPPING_API_URL trên Render)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:-all}"
case "$MODE" in all|ai|search) ;; *) echo "Dùng: $0 [all|ai|search]"; exit 1;; esac

NGROK_URL="${NGROK_URL:-https://pursuable-riverbank-flavored.ngrok-free.dev}"
GATEWAY_PORT=8080
AI_PORT=8000
SEARCH_PORT=8001
BACKEND_URL="https://nutrition-system-backend.onrender.com"

command -v ngrok >/dev/null || { echo "Chưa cài ngrok"; exit 1; }
want() { [ "$MODE" = all ] || [ "$MODE" = "$1" ]; }

check_port() {
  if lsof -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Cổng $1 đang được dùng. Tắt tiến trình cũ trước (lsof -iTCP:$1 -sTCP:LISTEN)."; exit 1
  fi
}

PIDS=()
cleanup() { echo; echo "Đang dừng..."; kill "${PIDS[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

# wait_ready <tên> <pid> <url>
wait_ready() {
  echo "Đợi $1 khởi động..."
  for _ in $(seq 1 120); do
    curl -sf "$3" >/dev/null && return 0
    kill -0 "$2" 2>/dev/null || { echo "$1 bị dừng"; exit 1; }
    sleep 2
  done
  echo "$1 không phản hồi sau 240s"; exit 1
}

if want ai; then
  [ -x "$ROOT/ai-service/venv/bin/uvicorn" ] || { echo "Thiếu ai-service/venv/bin/uvicorn (xem ai-service/README.md)"; exit 1; }
  check_port $AI_PORT
  (cd "$ROOT/ai-service" && exec venv/bin/uvicorn app.main:app --host 0.0.0.0 --port $AI_PORT) &
  AI_PID=$!; PIDS+=("$AI_PID")
  wait_ready ai-service "$AI_PID" "http://localhost:$AI_PORT/health"
fi

# Chuẩn bị search-service lần đầu: venv -> pip install -> .env -> build index (mỗi bước chỉ chạy khi chưa có)
setup_search() {
  cd "$ROOT/search-service"
  if [ ! -x venv/bin/python ]; then
    PY=""
    for c in python3.12 python3.11 python3.10; do command -v "$c" >/dev/null && { PY="$c"; break; }; done
    [ -n "$PY" ] || { echo "search-service cần Python >= 3.10 (brew install python@3.11)"; exit 1; }
    echo "[search] Tạo venv bằng $PY..."; "$PY" -m venv venv
  fi
  if [ ! -f venv/.deps-installed ] || [ requirements.txt -nt venv/.deps-installed ]; then
    echo "[search] Cài thư viện (lần đầu mất vài phút)..."
    venv/bin/pip install -q -r requirements.txt && touch venv/.deps-installed
  fi
  if [ ! -f .env ]; then
    cp .env.example .env
    # Dùng chung MONGO_URI với backend nếu có
    MU="$(grep -E '^MONGO_URI=' "$ROOT/backend/.env" 2>/dev/null | head -1 || true)"
    if [ -n "$MU" ]; then { echo "$MU"; grep -v '^MONGO_URI=' .env.example; } > .env; fi
    echo "[search] Đã tạo search-service/.env (MONGO_URI lấy từ backend/.env). Kiểm tra MONGO_DB/MONGO_COLL trong file này."
  fi
  if [ ! -f embeddings/e5_base/index.faiss ] || [ ! -f embeddings/e5_base/mapping.pkl ]; then
    echo "[search] Build index từ MongoDB (lần đầu tải model E5, vài phút)..."
    venv/bin/python build_index.py
  fi
  cd "$ROOT"
}

if want search; then
  setup_search
  check_port $SEARCH_PORT
  (cd "$ROOT/search-service" && exec venv/bin/uvicorn server:app --host 0.0.0.0 --port $SEARCH_PORT) &
  SEARCH_PID=$!; PIDS+=("$SEARCH_PID")
  wait_ready search-service "$SEARCH_PID" "http://localhost:$SEARCH_PORT/"
fi

# Gateway (path -> service) + 1 tunnel ngrok duy nhất trên domain cố định
check_port $GATEWAY_PORT
python3 "$ROOT/scripts/gateway.py" $GATEWAY_PORT &
PIDS+=("$!")
ngrok http --url="$NGROK_URL" $GATEWAY_PORT --log=stdout >/tmp/ngrok-services.log &
PIDS+=("$!")
sleep 3
want ai &&     echo "ai-service:     $NGROK_URL/ai-service      (AI_SERVICE_URL trên Render)"
want search && echo "search-service: $NGROK_URL/search-service  (MAPPING_API_URL trên Render)"
echo "Local: ai http://localhost:$AI_PORT | search http://localhost:$SEARCH_PORT"
echo "Ctrl+C để dừng các service + ngrok tunnel"

# Đánh thức backend Render (bản free ngủ khi không dùng, lần đầu mất 30–60s)
echo "Đánh thức backend Render (có thể mất tới 90s)..."
if curl -s -o /dev/null -m 120 "$BACKEND_URL/api/auth/me"; then
  echo "Backend đã sẵn sàng. Có thể mở app."
else
  echo "Backend chưa phản hồi, thử lại bằng: curl $BACKEND_URL/api/auth/me"
fi

wait
