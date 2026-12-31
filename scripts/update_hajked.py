import csv
import io
import json
import os
import re
import sys
import urllib.request

SHEET_CSV_URL = (
    "https://docs.google.com/spreadsheets/d/1ak985WGOgGbJRJbZFanoktAN_UFeExpE/export"
    "?format=csv&gid=5255084"
)
MIN_RECORDS = 200

JS_HELPER = r"""
(function () {
  "use strict";

  let _titleIndex = null;
  let _issnIndex = null;

  function normText(str) {
    return String(str || "")
      .replace(/&/g, " and ")
      .replace(/[.,;:!?–—_\-\/\\()\[\]{}«»""''"`’‘=]/g, " ")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[ًٌٍَُِّْ]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function normIssn(raw) {
    const clean = String(raw || "").toUpperCase().replace(/[^0-9X]/g, "");
    return /^\d{7}[\dX]$/.test(clean) ? clean.slice(0, 4) + "-" + clean.slice(4) : "";
  }

  function extractIssns(raw) {
    const text = String(raw || "").toUpperCase();
    const out = new Set();
    const matches = text.match(/\b\d{4}[\s\-–—]?\d{3}[\dX]\b/g);
    if (matches) {
      for (let i = 0; i < matches.length; i++) {
        const n = normIssn(matches[i]);
        if (n) out.add(n);
      }
    }
    return Array.from(out);
  }

  function singularizeTitle(norm) {
    if (!norm || norm.length < 10 || !norm.includes(" ")) return "";
    const words = norm.split(" ");
    let changed = false;
    const out = words.map(w => {
      if (w.length < 5 || !/^[a-z]+$/.test(w)) return w;
      if (/(?:ss|us|is|ics|ous|ias)$/.test(w)) return w;
      if (w.endsWith("ies")) { changed = true; return w.slice(0, -3) + "y"; }
      if (/(?:ch|sh|x)es$/.test(w)) { changed = true; return w.slice(0, -2); }
      if (w.endsWith("s")) { changed = true; return w.slice(0, -1); }
      return w;
    });
    return changed ? out.join(" ") : "";
  }

  function getTitleVariants(raw) {
    const text = String(raw || "").trim();
    if (!text) return [];
    const set = new Set();
    const add = v => {
      const n = normText(v);
      if (!n || n.length < 4) return;
      set.add(n);
      const s = singularizeTitle(n);
      if (s) set.add(s);
      const noThe = n.replace(/^the\s+/, "");
      if (noThe && noThe.length >= 4 && noThe !== n) {
        set.add(noThe);
        const sNoThe = singularizeTitle(noThe);
        if (sNoThe) set.add(sNoThe);
      }
    };

    add(text);
    const noParens = text.replace(/\s*\([^)]*\)/g, " ").replace(/\s*\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
    if (noParens && noParens !== text) add(noParens);

    const parts = text.split(/[\/=|]/);
    if (parts.length > 1) {
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i].trim();
        if (part.length >= 4) {
          add(part);
          const partNoParens = part.replace(/\s*\([^)]*\)/g, " ").replace(/\s*\[[^\]]*\]/g, " ").trim();
          if (partNoParens && partNoParens !== part) add(partNoParens);
        }
      }
    }
    return Array.from(set);
  }

  function ensureIndex() {
    if (_titleIndex && _issnIndex) return;
    _titleIndex = new Map();
    _issnIndex = new Map();
    const list = typeof HAJKED_JOURNALS !== "undefined" && Array.isArray(HAJKED_JOURNALS) ? HAJKED_JOURNALS : [];
    const pushMap = (map, key, idx) => {
      let arr = map.get(key);
      if (!arr) { arr = []; map.set(key, arr); }
      if (arr[arr.length - 1] !== idx) arr.push(idx);
    };
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      if (!Array.isArray(row) || row.length < 5) continue;
      const tVars = new Set([...getTitleVariants(row[0]), ...getTitleVariants(row[3])]);
      for (const tv of tVars) pushMap(_titleIndex, tv, i);
      const issns = new Set([...extractIssns(row[2]), ...extractIssns(row[4])]);
      for (const code of issns) pushMap(_issnIndex, code, i);
    }
  }

  function findHijackedJournalMatches(input) {
    if (!input || typeof input !== "object") return [];
    const list = typeof HAJKED_JOURNALS !== "undefined" && Array.isArray(HAJKED_JOURNALS) ? HAJKED_JOURNALS : [];
    if (list.length === 0) return [];
    ensureIndex();

    const issnMatchedIds = new Set();
    const inputIssns = [];
    const inputIssnSet = new Set();

    const rawIssns = Array.isArray(input.issns) ? input.issns : [];
    for (let i = 0; i < rawIssns.length; i++) {
      const code = normIssn(rawIssns[i]);
      if (!code || inputIssnSet.has(code)) continue;
      inputIssnSet.add(code);
      inputIssns.push(code);
      const hits = _issnIndex.get(code);
      if (hits) for (let j = 0; j < hits.length; j++) issnMatchedIds.add(hits[j]);
    }

    const matchedIds = new Set(issnMatchedIds);
    const rawTitles = Array.isArray(input.titles) ? input.titles : [input.query, input.title];
    for (let i = 0; i < rawTitles.length; i++) {
      const t = String(rawTitles[i] || "").trim();
      if (t.length < 4 || normIssn(t)) continue;
      const vars = getTitleVariants(t);
      for (let j = 0; j < vars.length; j++) {
        const tv = vars[j];
        const hits = _titleIndex.get(tv);
        if (!hits) continue;
        const isSingleWord = !tv.includes(" ");
        for (let k = 0; k < hits.length; k++) {
          const idx = hits[k];
          if (matchedIds.has(idx)) continue;
          if (inputIssns.length > 0) {
            const row = list[idx];
            const rowIssns = row ? Array.from(new Set([...extractIssns(row[2]), ...extractIssns(row[4])])) : [];
            if (rowIssns.length > 0) {
              const overlaps = rowIssns.some(code => inputIssnSet.has(code));
              if (!overlaps && (isSingleWord || inputIssns.length >= 2 || rowIssns.length >= 2)) {
                continue;
              }
            }
          }
          matchedIds.add(idx);
        }
      }
    }

    const results = [];
    for (const idx of matchedIds) {
      const row = list[idx];
      if (!row) continue;
      results.push({
        hijackedTitle: row[0] || "",
        hijackedUrl: row[1] || "",
        hijackedIssn: row[2] || "",
        originalTitle: row[3] || "",
        originalIssn: row[4] || "",
        originalUrl: row[5] || ""
      });
    }
    return results;
  }

  if (typeof window !== "undefined") {
    window.findHijackedJournalMatches = findHijackedJournalMatches;
  }
  if (typeof globalThis !== "undefined") {
    globalThis.findHijackedJournalMatches = findHijackedJournalMatches;
  }
})();
"""


def clean_cell(val: str) -> str:
    return re.sub(r"\s+", " ", str(val or "")).strip()


def clean_url(val: str) -> str:
    s = clean_cell(val)
    if not s:
        return ""
    if s.endswith(".") and " " not in s and "." in s[:-1]:
        s = s[:-1]
    return s


def fetch_hijacked_rows() -> list[list[str]]:
    req = urllib.request.Request(
        SHEET_CSV_URL,
        headers={"User-Agent": "Mozilla/5.0 (compatible; UOK-Hijacked-Sync/1.0)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read().decode("utf-8", errors="replace")

    rows = list(csv.reader(io.StringIO(raw)))
    header_idx = -1
    col_map: dict[str, int] = {}

    for i, row in enumerate(rows[:10]):
        lowered = [clean_cell(c).lower() for c in row]
        if any("hijacked journal title" in c for c in lowered):
            header_idx = i
            for idx, col in enumerate(lowered):
                if "hijacked journal title" in col:
                    col_map["ht"] = idx
                elif "url" in col and "hijacked" in col:
                    col_map["hu"] = idx
                elif "issn" in col and "hijacked" in col:
                    col_map["hi"] = idx
                elif "original journal" in col and "url" not in col:
                    col_map["ot"] = idx
                elif "issn" in col and "original" in col:
                    col_map["oi"] = idx
                elif "url" in col and "original" in col:
                    col_map["ou"] = idx
            break

    if header_idx < 0 or "ht" not in col_map or "ot" not in col_map:
        raise RuntimeError("Could not locate header columns in Hijacked Journals Google Sheet")

    entries: list[list[str]] = []
    seen: set[tuple[str, str, str]] = set()

    def get_col(r: list[str], key: str) -> str:
        idx = col_map.get(key, -1)
        return r[idx] if 0 <= idx < len(r) else ""

    for r in rows[header_idx + 1 :]:
        ht = clean_cell(get_col(r, "ht"))
        hu = clean_url(get_col(r, "hu"))
        hi = clean_cell(get_col(r, "hi"))
        ot = clean_cell(get_col(r, "ot"))
        oi = clean_cell(get_col(r, "oi"))
        ou = clean_url(get_col(r, "ou"))

        if not ht and not ot:
            continue

        dedup_key = (ht.lower(), hu.lower(), ot.lower())
        if dedup_key in seen:
            continue
        seen.add(dedup_key)
        entries.append([ht, hu, hi, ot, oi, ou])

    return entries


def format_js_file(entries: list[list[str]]) -> str:
    lines = ["const HAJKED_JOURNALS = ["]
    last = len(entries) - 1
    for i, item in enumerate(entries):
        comma = "," if i < last else ""
        lines.append(f"  {json.dumps(item, ensure_ascii=False)}{comma}")
    lines.append("];")
    return "\n".join(lines) + "\n" + JS_HELPER.lstrip("\n")


def main() -> int:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target_path = os.path.join(repo_root, "hajked_data.js")

    entries = fetch_hijacked_rows()
    if len(entries) < MIN_RECORDS:
        print(
            f"ABORT: Fetched too few hijacked entries ({len(entries)} < {MIN_RECORDS}). "
            "Keeping existing hajked_data.js untouched.",
            file=sys.stderr,
        )
        return 1

    content = format_js_file(entries)
    if os.path.exists(target_path):
        with open(target_path, "r", encoding="utf-8") as f:
            if f.read() == content:
                print(f"No changes detected (entries={len(entries)}).")
                return 0

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(content)

    print(f"Updated hajked_data.js (entries={len(entries)}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
