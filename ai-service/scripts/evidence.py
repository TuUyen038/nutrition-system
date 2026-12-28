"""Bản Python của backend/services/evidence.service.js, để đánh giá đúng những gì chatbot làm.

Prompt và cách kiểm tra câu trích phải giống bên Node: sửa bên đó thì sửa cả ở đây.
`ask(prompt) -> str` do nơi gọi truyền vào (Ollama hoặc Gemini, xem llm_clients.py).
"""
import json
import re
import unicodedata

MIN_QUOTE_CHARS = 15
NOT_COVERED_RE = re.compile(
    r"(tài liệu|nguồn|kho kiến thức)[^\n]*?(chưa|không)\s+(hề\s+)?(đề cập|có thông tin|nêu|cung cấp|nói)", re.I)


def normalize_quote(text):
    text = unicodedata.normalize("NFC", str(text or "")).lower()
    text = re.sub(r"[*_|`#>]", " ", text)
    text = re.sub(r"[–—−]", "-", text)
    text = re.sub(r"[“”«»\"'‘’]", "", text)
    return re.sub(r"[.;:,]+$", "", re.sub(r"\s+", " ", text).strip())


def quote_in_text(quote, text):
    q = normalize_quote(quote)
    return len(q) >= MIN_QUOTE_CHARS and q in normalize_quote(text)


def ask_json(ask, prompt):
    raw = ask(prompt) or ""
    start, end = raw.find("{"), raw.rfind("}")
    try:
        data = json.loads(raw[start:end + 1]) if 0 <= start < end else None
    except ValueError:
        data = None
    return data if isinstance(data, dict) else {}


def _items(value):
    return [v for v in value if isinstance(v, dict)] if isinstance(value, list) else []


def format_passages(items):
    return "\n\n".join(f"[{i}]\n{text}" for i, text in items)


def near_prompt(question, passages):
    return (
        "Bạn kiểm tra xem các đoạn tài liệu dưới đây có TRẢ LỜI TRỰC TIẾP câu hỏi không.\n"
        "- Chỉ chọn đoạn có câu chứa đúng thông tin được hỏi. Cùng chủ đề nhưng không trả lời câu hỏi thì KHÔNG chọn.\n"
        "- `trich`: chép NGUYÊN VĂN một câu hoặc một dòng liền mạch trong đoạn, giữ ngôn ngữ gốc, không dịch, không rút gọn.\n"
        "- Không có đoạn nào trả lời được thì trả danh sách rỗng.\n"
        'Chỉ trả JSON: {"doan": [{"id": "D1", "trich": "..."}]}\n\n'
        f"Câu hỏi: {question}\n\n{format_passages(passages)}")


def quote_check_prompt(question, quotes):
    numbered = "\n".join(f"{i}. {q}" for i, q in enumerate(quotes, 1))
    return (
        "Với từng câu trích dưới đây, hãy xét: CHỈ đọc câu đó thì có trả lời được câu hỏi không?\n"
        "- `y_chinh_cau_hoi`: câu hỏi cần biết điều gì, về ai hoặc bệnh gì.\n"
        "- `cau_trich_noi_ve`: câu trích nói về điều gì, về ai hoặc bệnh gì.\n"
        "- `tra_loi`: true chỉ khi hai mục trên khớp nhau VÀ câu trích chứa đáp án. "
        "Khác bệnh, khác đối tượng, khác chủ đề, hoặc chỉ trùng vài từ thì false.\n"
        'Chỉ trả JSON: {"ket_qua": [{"cau": 1, "y_chinh_cau_hoi": "...", "cau_trich_noi_ve": "...", "tra_loi": false}]}\n\n'
        f"Câu hỏi: {question}\n\nCác câu trích:\n{numbered}")


def select_near_chunks(ask, question, chunks):
    """Các chunk "gần đủ" có câu gốc đã kiểm chứng (có thật, và đọc riêng vẫn trả lời được câu hỏi), kèm trường `quote`."""
    if not chunks:
        return []
    passages = [(f"D{i}", c.get("text") or "") for i, c in enumerate(chunks, 1)]
    picked = _items(ask_json(ask, near_prompt(question, passages)).get("doan"))
    out = []
    for (pid, text), chunk in zip(passages, chunks):
        hit = next((p for p in picked if str(p.get("id")).upper() == pid and quote_in_text(p.get("trich"), text)), None)
        if hit:
            out.append({**chunk, "quote": str(hit["trich"]).strip()})
    if not out:
        return []
    verdicts = _items(ask_json(ask, quote_check_prompt(question, [c["quote"] for c in out])).get("ket_qua"))
    ok = {str(v.get("cau")) for v in verdicts if v.get("tra_loi") is True}
    return [c for i, c in enumerate(out, 1) if str(i) in ok]


def near_note(chunks):
    quotes = "\n".join(f'- [S{i}] "{c["quote"]}"' for i, c in enumerate(chunks, 1))
    return f"Các đoạn này chỉ GẦN liên quan. Chỉ trả lời dựa trên các câu gốc sau, không suy rộng thêm:\n{quotes}\n\n"


def not_covered_sentences(text):
    parts = re.split(r"(?<=[.!?])\s+|\n+", text or "")
    return [s.strip() for s in parts if s.strip() and NOT_COVERED_RE.search(s)]


def remove_sentences(text, sentences):
    for s in sentences:
        text = text.replace(s, "", 1)
    text = re.sub(r"[ \t]{2,}", " ", text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def not_covered_prompt(question, sentences, sources):
    numbered = "\n".join(f"{i}. {s}" for i, s in enumerate(sentences, 1))
    return (
        "Một câu trả lời khẳng định tài liệu CHƯA ĐỀ CẬP một số nội dung. Hãy dò lại các nguồn để xem khẳng định đó đúng không.\n"
        "Với mỗi câu, chọn `loai`:\n"
        '- "khong_hoi": nội dung bị nói là thiếu KHÔNG phải điều người dùng hỏi.\n'
        '- "co": nguồn có nói về nội dung đó, dù chỉ một phần hoặc nói cho nhóm bao gồm đối tượng được hỏi.\n'
        '- "khong_co": người dùng có hỏi và đúng là không nguồn nào nói.\n'
        'Với "co", bắt buộc có `nguon` và `trich`: chép NGUYÊN VĂN một câu liền mạch trong nguồn, giữ ngôn ngữ gốc, không dịch.\n'
        'Chỉ trả JSON: {"ket_qua": [{"cau": 1, "loai": "co", "nguon": "S1", "trich": "..."}]}\n\n'
        f"Câu hỏi của người dùng: {question}\n\nCác câu cần kiểm tra:\n{numbered}\n\nNguồn:\n{format_passages(sources)}")


def review_not_covered(ask, question, text, sources):
    """sources: [(id, text)]. None nếu không có câu "chưa đề cập" hoặc không kiểm tra được."""
    sentences = not_covered_sentences(text)
    if not sentences or not sources:
        return None
    answer = ask_json(ask, not_covered_prompt(question, sentences, sources))
    if not isinstance(answer.get("ket_qua"), list):
        return None
    by_id, out = dict(sources), {"unasked": [], "wrong": [], "kept": [], "evidence": []}
    for i, sentence in enumerate(sentences, 1):
        verdicts = [v for v in _items(answer["ket_qua"]) if str(v.get("cau")) == str(i)]
        proofs = [(re.sub(r"[\[\]]", "", str(v.get("nguon") or "")).upper(), str(v.get("trich") or "").strip())
                  for v in verdicts if v.get("loai") == "co"]
        proofs = [(sid, quote) for sid, quote in proofs if quote_in_text(quote, by_id.get(sid, ""))]
        if proofs:
            out["wrong"].append(sentence)
            out["evidence"] += proofs
        elif verdicts and all(v.get("loai") == "khong_hoi" for v in verdicts):
            out["unasked"].append(sentence)
        else:
            out["kept"].append(sentence)
    return out


def rewrite_prompt(review):
    lines = lambda xs: "\n".join(f'- "{s}"' for s in xs)  # noqa: E731
    proofs = "\n".join(f'- [{sid}] "{quote}"' for sid, quote in review["evidence"])
    return (
        "[KIỂM TRA NGUỒN] Câu trả lời vừa rồi nói sai rằng tài liệu chưa đề cập:\n"
        f"{lines(review['wrong'])}\n\nThực tế nguồn có ghi:\n{proofs}\n\n"
        "Hãy viết lại TOÀN BỘ câu trả lời bằng tiếng Việt: thêm thông tin trên kèm mã nguồn, bỏ các câu nói sai. "
        "Nguồn chỉ nói một phần thì nêu phần đó, không viết là chưa đề cập. Chép đúng số liệu, "
        "mỗi câu có số liệu kết thúc bằng [Sx]. Không gọi thêm tool. Không viết danh sách nguồn ở cuối."
        + (f"\nBỏ luôn các câu user không hỏi:\n{lines(review['unasked'])}" if review["unasked"] else ""))


def still_answers(text):
    return bool(re.search(r"\[\s*S\d+", text)) or len(re.sub(r"[#*_\-\s]", "", text)) >= 40


def fix_not_covered(ask, rewrite, verify, question, text, sources):
    """Trả (câu trả lời, hành động): None | kept | removed | rewritten. Giống fixNotCovered() bên Node.

    rewrite(prompt) -> str: viết lại trong ngữ cảnh câu trả lời cũ; verify(text) -> bool: kiểm tra số liệu và mã nguồn.
    """
    review = review_not_covered(ask, question, text, sources)
    if not review:
        return text, None
    if not review["wrong"] and not review["unasked"]:
        return text, "kept"
    if review["wrong"]:
        new = rewrite(rewrite_prompt(review)) or ""
        if not review["kept"]:
            new = remove_sentences(new, not_covered_sentences(new))
        if new and still_answers(new) and verify(new):
            return new, "rewritten"
    trimmed = remove_sentences(text, review["wrong"] + review["unasked"])
    return (trimmed, "removed") if still_answers(trimmed) else (text, "kept")
