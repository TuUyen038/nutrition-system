"""Gọi LLM cho các script eval: Ollama (chạy local, không cần khóa) hoặc Gemini (cần GEMINI_API_KEY).

Ollama dùng HTTP API có sẵn (mặc định http://localhost:11434), không cần cài thêm thư viện Python.
Đặt biến môi trường OLLAMA_URL nếu Ollama chạy ở máy/cổng khác.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
# Ollama mặc định chỉ dùng cửa sổ 4096 token và CẮT BỚT prompt dài -> đặt rộng hơn cho prompt có 5 chunk tài liệu
NUM_CTX = int(os.getenv("OLLAMA_NUM_CTX", "8192"))


def _http(path, payload=None, timeout=600):
    req = urllib.request.Request(
        OLLAMA_URL + path, data=json.dumps(payload).encode("utf-8") if payload is not None else None,
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def ollama_check(models):
    """Thoát kèm hướng dẫn nếu Ollama chưa chạy hoặc model chưa được tải."""
    try:
        tags = _http("/api/tags", timeout=5)
    except Exception as exc:
        sys.exit(f"Không kết nối được Ollama tại {OLLAMA_URL} ({exc}).\n"
                 "Mở app Ollama (hoặc chạy `ollama serve` ở terminal khác) rồi thử lại.")
    have = {m["name"] for m in tags.get("models", [])}
    have |= {n.split(":")[0] for n in have if n.endswith(":latest")}
    for m in models:
        if m not in have:
            sys.exit(f"Model '{m}' chưa có trong Ollama. Chạy: ollama pull {m}\nĐã có: {', '.join(sorted(have)) or '(chưa có model nào)'}")


def ollama_generate(model, prompt, system=None, tries=3):
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    payload = {"model": model, "messages": messages, "stream": False,
               "options": {"temperature": 0.0, "num_ctx": NUM_CTX}}
    for i in range(tries):
        try:
            return _http("/api/chat", payload)["message"]["content"].strip()
        except Exception as exc:
            if i == tries - 1:
                raise
            print(f"  [retry {i + 1}] {type(exc).__name__}: {str(exc)[:120]}", flush=True)
            time.sleep(2 ** (i + 1))


def gemini_generate(model, prompt, system=None, tries=8):
    from google import genai
    from google.genai import types
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        sys.exit("Thiếu GEMINI_API_KEY trong ai-service/.env")
    # Ép v1beta: system_instruction không được hỗ trợ ở v1 (lỗi "Developer instruction is not enabled for api version v1").
    client = genai.Client(api_key=key, http_options=types.HttpOptions(api_version="v1beta"))
    for i in range(tries):
        try:
            r = client.models.generate_content(
                model=model, contents=prompt,
                config=types.GenerateContentConfig(system_instruction=system, temperature=0.0))
            return (r.text or "").strip()
        except Exception as exc:
            if system and "Developer instruction" in str(exc):
                # Phòng khi key/endpoint vẫn chặn system_instruction: gộp vào đầu prompt rồi thử lại ngay.
                prompt, system = f"{system}\n\n{prompt}", None
                continue
            if "INVALID_ARGUMENT" in str(exc) or "NOT_FOUND" in str(exc) or "PERMISSION_DENIED" in str(exc) or "API_KEY_INVALID" in str(exc):
                raise  # lỗi cấu hình, thử lại vô ích
            if i == tries - 1:
                raise
            busy = "503" in str(exc) or "UNAVAILABLE" in str(exc) or "429" in str(exc)
            wait = min(90, 10 * 2 ** i) if busy else 2 ** (i + 1)  # model quá tải: chờ lâu hơn (10, 20, 40, 80, 90 s)
            print(f"  [retry {i + 1}, chờ {wait}s] {type(exc).__name__}: {str(exc)[:100]}", flush=True)
            time.sleep(wait)


def generate(provider, model, prompt, system=None):
    return ollama_generate(model, prompt, system) if provider == "ollama" else gemini_generate(model, prompt, system)
