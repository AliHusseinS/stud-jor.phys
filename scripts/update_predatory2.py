import json
import os
import sys
import urllib.request

WORKER_API_URL = "https://uok-journal-checker-api.uok-physplan.workers.dev"
ORIGIN_URL = "https://jor.physplan.com"
MIN_TOTAL_ENTRIES = 1000


def fetch_catalog_updates() -> tuple[list[str], list[str]]:
    payload = json.dumps({"action": "catalog_updates"}).encode("utf-8")
    req = urllib.request.Request(
        WORKER_API_URL,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Requested-With": "UOK-Journal-Checker",
            "Origin": ORIGIN_URL,
            "User-Agent": "Mozilla/5.0 (compatible; UOK-Predatory-Sync/1.0)",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="ignore"))

    if not isinstance(data, dict) or not data.get("ok"):
        raise RuntimeError(f"Worker returned unexpected payload: {str(data)[:200]}")

    entries = data.get("entries")
    if not isinstance(entries, list):
        raise RuntimeError("Missing entries array in catalog_updates response")

    journals: list[str] = []
    publishers: list[str] = []
    seen_j: set[str] = set()
    seen_p: set[str] = set()

    for item in entries:
        if not isinstance(item, list) or len(item) < 2:
            continue
        name = str(item[0] or "").strip()
        src_name = str(item[1] or "").lower()
        src_url = str(item[2] or "").lower() if len(item) > 2 else ""
        if len(name) < 3:
            continue
        key = name.lower()
        is_pub = (
            "/publishers" in src_url
            or "predatory publishers" in src_name
            or "دور النشر" in src_name
        )
        if is_pub:
            if key not in seen_p:
                seen_p.add(key)
                publishers.append(name)
        else:
            if key not in seen_j:
                seen_j.add(key)
                journals.append(name)

    return journals, publishers


def format_js_array(var_name: str, items: list[str]) -> str:
    lines = [f"const {var_name} = ["]
    last_idx = len(items) - 1
    for i, item in enumerate(items):
        comma = "," if i < last_idx else ""
        lines.append(f"  {json.dumps(item, ensure_ascii=False)}{comma}")
    lines.append("];")
    return "\n".join(lines)


def main() -> int:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target_path = os.path.join(repo_root, "predatory2_data.js")

    journals, publishers = fetch_catalog_updates()
    total = len(journals) + len(publishers)

    if total < MIN_TOTAL_ENTRIES or len(journals) < 100 or len(publishers) < 100:
        print(
            f"ABORT: Fetched too few entries (journals={len(journals)}, publishers={len(publishers)}). "
            "Keeping existing predatory2_data.js backup untouched.",
            file=sys.stderr,
        )
        return 1

    content = (
        format_js_array("PREDATORY2_JOURNALS", journals)
        + "\n\n"
        + format_js_array("PREDATORY2_PUBLISHERS", publishers)
        + "\n"
    )

    if os.path.exists(target_path):
        with open(target_path, "r", encoding="utf-8") as f:
            existing = f.read()
        if existing == content:
            print(
                f"No changes detected (journals={len(journals)}, publishers={len(publishers)})."
            )
            return 0

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(content)

    print(
        f"Updated predatory2_data.js (journals={len(journals)}, publishers={len(publishers)}, total={total})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
