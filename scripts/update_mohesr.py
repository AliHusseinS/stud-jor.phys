import html as htmllib
import http.cookiejar
import json
import os
import re
import ssl
import sys
import urllib.request

BASE_URL = "https://jor.rdd.edu.iq"
DIS_JOURNALS_URL = f"{BASE_URL}/dis.php"
DIS_PUBLISHERS_URL = f"{BASE_URL}/dis_pub.php"
MIN_MOHESR_JOURNALS = 350

ROW_RE = re.compile(
    r"<tr[^>]*>\s*<td[^>]*>\s*(\d+)\s*</td>\s*<td[^>]*>([\s\S]*?)</td>",
    re.IGNORECASE,
)


def clean_cell(raw: str) -> str:
    no_tags = re.sub(r"<[^>]+>", " ", str(raw or ""))
    text = htmllib.unescape(no_tags)
    return re.sub(r"\s+", " ", text).strip()


def build_opener() -> urllib.request.OpenerDirector:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(
        urllib.request.HTTPSHandler(context=ctx),
        urllib.request.HTTPCookieProcessor(cj),
    )
    opener.addheaders = [
        (
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        ),
        ("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"),
        ("Accept-Language", "ar,en-US;q=0.9,en;q=0.8"),
    ]
    return opener


def decode_rdd_html(raw_bytes: bytes) -> str:
    try:
        return raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        return raw_bytes.decode("windows-1256", errors="replace")


def extract_rows(html_text: str) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()
    for _, cell_html in ROW_RE.findall(html_text):
        name = clean_cell(cell_html)
        if len(name) < 3 or len(name) > 300:
            continue
        if name in ("عنوان المجلة", "اسم دار النشر", "ت", "العرض", "التعديل"):
            continue
        key = name.lower()
        if key not in seen:
            seen.add(key)
            names.append(name)
    return names


def fetch_mohesr_lists() -> tuple[list[str], list[str], bool]:
    opener = build_opener()
    # Step 1: Visit home page to initialize PHPSESSID session cookie required by dis.php & dis_pub.php
    opener.open(f"{BASE_URL}/", timeout=30).read()

    # Step 2: Fetch fake & predatory journals (dis.php)
    req_j = urllib.request.Request(
        DIS_JOURNALS_URL,
        headers={"Referer": f"{BASE_URL}/"},
    )
    j_bytes = opener.open(req_j, timeout=30).read()
    j_html = decode_rdd_html(j_bytes)
    journals = extract_rows(j_html)

    # Step 3: Fetch predatory & commercial publishers (dis_pub.php)
    publishers: list[str] = []
    pub_ok = False
    try:
        req_p = urllib.request.Request(
            DIS_PUBLISHERS_URL,
            headers={"Referer": f"{BASE_URL}/"},
        )
        p_bytes = opener.open(req_p, timeout=30).read()
        p_html = decode_rdd_html(p_bytes)
        if "دور" in p_html and "النشر" in p_html:
            publishers = extract_rows(p_html)
            pub_ok = True
    except Exception:
        pub_ok = False

    return journals, publishers, pub_ok


def find_master_array_bounds(js_text: str) -> tuple[int, int]:
    marker = "const PREDATORY_MASTER_ENTRIES ="
    m_idx = js_text.find(marker)
    if m_idx == -1:
        raise RuntimeError("Could not locate PREDATORY_MASTER_ENTRIES in predatory_data.js")
    start = js_text.find("[", m_idx + len(marker))
    if start == -1:
        raise RuntimeError("Could not locate opening '[' of PREDATORY_MASTER_ENTRIES")

    depth = 0
    in_str = False
    escaped = False
    for i in range(start, len(js_text)):
        ch = js_text[i]
        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return start, i + 1
    raise RuntimeError("Could not locate closing ']' of PREDATORY_MASTER_ENTRIES")


def main() -> int:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target_path = os.path.join(repo_root, "predatory_data.js")
    if not os.path.exists(target_path):
        print(f"ERROR: {target_path} not found", file=sys.stderr)
        return 1

    with open(target_path, "r", encoding="utf-8") as f:
        existing_js = f.read()

    start, end = find_master_array_bounds(existing_js)
    existing_entries = json.loads(existing_js[start:end])

    journals, publishers, pub_ok = fetch_mohesr_lists()

    if len(journals) < MIN_MOHESR_JOURNALS:
        print(
            f"ABORT: Fetched too few MOHESR journals ({len(journals)} < {MIN_MOHESR_JOURNALS}). "
            "Keeping existing predatory_data.js untouched.",
            file=sys.stderr,
        )
        return 1

    # Preserve all non-MOHESR entries (Beall's List publishers id=4 & standalone journals id=5) intact
    other_entries = [e for e in existing_entries if isinstance(e, list) and len(e) >= 2 and e[1] not in (3, 6)]
    existing_pub_entries = [e for e in existing_entries if isinstance(e, list) and len(e) >= 2 and e[1] == 6]

    mohesr_journal_entries = [[name, 3] for name in journals]
    mohesr_pub_entries = [[name, 6] for name in publishers] if pub_ok else existing_pub_entries

    merged = mohesr_journal_entries + mohesr_pub_entries + other_entries
    new_array_json = json.dumps(merged, ensure_ascii=False)
    updated_js = existing_js[:start] + new_array_json + existing_js[end:]

    if updated_js == existing_js:
        print(
            f"No changes detected (mohesr_journals={len(mohesr_journal_entries)}, "
            f"mohesr_publishers={len(mohesr_pub_entries)}, other={len(other_entries)})."
        )
        return 0

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(updated_js)

    print(
        f"Updated predatory_data.js (mohesr_journals={len(mohesr_journal_entries)}, "
        f"mohesr_publishers={len(mohesr_pub_entries)}, other={len(other_entries)}, total={len(merged)})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
