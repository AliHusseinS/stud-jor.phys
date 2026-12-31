import concurrent.futures
import html as htmllib
import http.cookiejar
import json
import os
import re
import sys
import urllib.request

BASE_URL = "https://iasj.mohesr.gov.iq"
CARD_RE = re.compile(
    r'/journals/journal/view/(\d+)"[^>]*>(.*?)</a>.*?fa-university[^>]*></i>\s*([^<]+)<',
    re.DOTALL,
)
PAGE_RE = re.compile(r"page=(\d+)")
ISSN_BLOCK_RE = re.compile(
    r"<label[^>]*>\s*ISSN\s*</label>([\s\S]{0,600}?)</div>\s*</div>",
    re.IGNORECASE,
)
INDEXED_BLOCK_RE = re.compile(
    r"<label[^>]*>\s*Indexed In\s*</label>([\s\S]{0,3000}?)</div>\s*</div>",
    re.IGNORECASE,
)
PRINT_ISSN_RE = re.compile(r"(\d{4}[\s\-–—]?\d{3}[\dXx])\s*\(Print\)", re.IGNORECASE)
ELEC_ISSN_RE = re.compile(
    r"(\d{4}[\s\-–—]?\d{3}[\dXx])\s*\((?:Electronic|Online|E-?ISSN)\)",
    re.IGNORECASE,
)
ANY_ISSN_RE = re.compile(r"\b(\d{4}-\d{3}[\dXx])\b")
INDEXED_ISSN_URL_RE = re.compile(
    r"(?:doaj\.org/toc/|portal\.issn\.org/resource/ISSN/|issn=)(\d{4}-\d{3}[\dXx])",
    re.IGNORECASE,
)


def clean_text(raw: str) -> str:
    return " ".join(htmllib.unescape(raw or "").split())


def norm_issn(raw: str) -> str:
    clean = re.sub(r"[^0-9X]", "", str(raw or "").upper())
    if re.fullmatch(r"\d{7}[\dX]", clean):
        return f"{clean[:4]}-{clean[4:]}"
    return ""


def fetch_journal_issns(jid: str) -> tuple[str, str, str]:
    url = f"{BASE_URL}/journals/journal/view/{jid}"
    for attempt in range(2):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (compatible; UOK-IASJ-Sync/1.1)",
                    "Accept": "text/html",
                },
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                body = resp.read(350000).decode("utf-8", errors="ignore")

            pi = ""
            ei = ""
            block = ISSN_BLOCK_RE.search(body)
            if block:
                txt = clean_text(re.sub(r"<[^>]+>", " ", block.group(1)))
                pm = PRINT_ISSN_RE.search(txt)
                em = ELEC_ISSN_RE.search(txt)
                if pm:
                    pi = norm_issn(pm.group(1))
                if em:
                    ei = norm_issn(em.group(1))
                if not pi and not ei:
                    any_found = [norm_issn(x) for x in ANY_ISSN_RE.findall(txt)]
                    any_found = [x for x in any_found if x]
                    if len(any_found) >= 1:
                        pi = any_found[0]
                    if len(any_found) >= 2 and any_found[1] != pi:
                        ei = any_found[1]

            if not pi and not ei:
                idx_block = INDEXED_BLOCK_RE.search(body)
                if idx_block:
                    link_issns = []
                    for m in INDEXED_ISSN_URL_RE.findall(idx_block.group(1)):
                        code = norm_issn(m)
                        if code and code not in link_issns:
                            link_issns.append(code)
                    if len(link_issns) >= 1:
                        ei = link_issns[0]
                    if len(link_issns) >= 2:
                        pi = link_issns[1]

            return (jid, pi, ei)
        except Exception:
            if attempt == 1:
                return (jid, "", "")
    return (jid, "", "")


def load_existing_issns(existing_text: str) -> dict[str, tuple[str, str]]:
    out: dict[str, tuple[str, str]] = {}
    nl_idx = existing_text.find("\n")
    first_line = existing_text[:nl_idx] if nl_idx != -1 else existing_text
    start = first_line.find("[")
    end = first_line.rfind("]")
    if start == -1 or end == -1:
        return out
    try:
        arr = json.loads(first_line[start : end + 1])
        for item in arr:
            if isinstance(item, dict) and item.get("id"):
                out[str(item["id"])] = (
                    norm_issn(item.get("pi", "")),
                    norm_issn(item.get("ei", "")),
                )
    except Exception:
        pass
    return out


def fetch_all_for_lang(lang: str) -> dict[str, str]:
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [("User-Agent", "Mozilla/5.0 (compatible; UOK-IASJ-Sync/1.0)")]

    opener.open(f"{BASE_URL}/journals/language/{lang}", timeout=30).read()

    items: dict[str, str] = {}
    page = 0
    max_page = 0

    while page <= max_page:
        url = f"{BASE_URL}/journals/journals?page={page}"
        body = opener.open(url, timeout=30).read().decode("utf-8", errors="ignore")

        found_pages = [int(p) for p in PAGE_RE.findall(body)]
        if found_pages:
            max_page = max(max_page, max(found_pages))

        for jid, title, inst in CARD_RE.findall(body):
            t = clean_text(title)
            inst_clean = clean_text(inst)
            full_label = f"{t} - {inst_clean}" if inst_clean else t
            items[str(jid)] = full_label

        page += 1
        if page > 200:
            break

    return items


def norm_title(s: str) -> str:
    t = str(s or "").lower()
    t = t.replace("&", " and ")
    t = re.sub(r"[أإآ]", "ا", t)
    t = t.replace("ة", "ه")
    t = re.sub(r"[ىی]", "ي", t)
    t = t.replace("ک", "ك")
    t = re.sub(r"[\u064B-\u0652\u0640]", "", t)
    t = re.sub(r"[^a-z0-9\u0600-\u06FF\s]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def strip_the(s: str) -> str:
    return re.sub(r"^the\s+", "", s).strip()


def strip_parens(s: str) -> str:
    return re.sub(r"\s*\([^)]*\)", "", str(s or "")).strip()


def norm_inst_tokens(s: str) -> set[str]:
    t = norm_title(s)
    repl = {
        "mustansiriyah": "mustansiriya",
        "mostansiriyah": "mustansiriya",
        "kerbala": "karbala",
        "wassit": "wasit",
        "basrah": "basra",
        "dohuk": "duhok",
        "salahaddin": "salahadin",
        "qadisiyah": "qadisiya",
        "alkufa": "kufa",
        "alnahrain": "nahrain",
        "alanbar": "anbar",
        "almuthanna": "muthanna",
        "almustaqbal": "mustaqbal",
        "alsalam": "salam",
        "alturath": "turath",
        "alkitab": "kitab",
        "aliraqia": "iraqia",
        "alayen": "ayen",
        "thiqar": "qar",
    }
    stop = {
        "university", "college", "collage", "faculty", "of", "the", "for", "and",
        "iraq", "iraqi", "al", "ministry", "center", "centre", "society",
        "association", "institute", "scientific", "sciences", "science", "journal",
        "engineering", "medical", "medicine", "education", "studies", "research",
    }
    out = set()
    for w in t.split():
        w = repl.get(w, w)
        if len(w) >= 3 and w not in stop:
            out.add(w)
    return out


def fetch_iq_external_catalog() -> list[dict]:
    records: list[dict] = []
    # 1. DOAJ Iraqi journals (explicit pissn + eissn separation)
    try:
        fetched_doaj = 0
        for page in range(1, 15):
            url = f"https://doaj.org/api/search/journals/bibjson.publisher.country:IQ?pageSize=100&page={page}"
            req = urllib.request.Request(url, headers={"User-Agent": "UOK-IASJ-Sync/1.1"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            results = data.get("results") or []
            for it in results:
                bj = it.get("bibjson") or {}
                pi = norm_issn(bj.get("pissn", ""))
                ei = norm_issn(bj.get("eissn", ""))
                issns = [x for x in [pi, ei] if x]
                if not issns:
                    continue
                alt = bj.get("alternative_title")
                titles = [bj.get("title", "")] + (alt if isinstance(alt, list) else ([alt] if alt else []))
                records.append({
                    "source": "doaj",
                    "titles": [t for t in titles if t],
                    "host": (bj.get("publisher") or {}).get("name", ""),
                    "pi": pi,
                    "ei": ei,
                    "issns": issns,
                })
            fetched_doaj += len(results)
            if not results or fetched_doaj >= data.get("total", 0):
                break
    except Exception:
        pass

    # 2. OpenAlex Iraqi journals (country_code:IQ)
    try:
        fetched = 0
        for page in range(1, 10):
            url = (
                f"https://api.openalex.org/sources?filter=country_code:IQ,type:journal"
                f"&per-page=200&page={page}"
                f"&select=display_name,alternate_titles,issn_l,issn,host_organization_name"
            )
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "UOK-IASJ-Sync/1.1 (mailto:info@physplan.com)"},
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            results = data.get("results") or []
            for s in results:
                issns = []
                for c in [s.get("issn_l")] + (s.get("issn") or []):
                    code = norm_issn(c)
                    if code and code not in issns:
                        issns.append(code)
                if not issns:
                    continue
                titles = [s.get("display_name") or ""] + list(s.get("alternate_titles") or [])
                records.append({
                    "source": "openalex",
                    "titles": [t for t in titles if t],
                    "host": s.get("host_organization_name") or "",
                    "pi": issns[0] if len(issns) >= 1 else "",
                    "ei": issns[1] if len(issns) >= 2 else "",
                    "issns": issns,
                })
            fetched += len(results)
            if fetched >= data.get("meta", {}).get("count", 0) or not results:
                break
    except Exception:
        pass

    return records


def enrich_journals_with_iq_catalog(journals: list[dict]) -> None:
    ext = fetch_iq_external_catalog()
    if not ext:
        return

    by_title: dict[str, list[dict]] = {}
    by_issn: dict[str, list[dict]] = {}
    for rec in ext:
        for code in rec["issns"]:
            by_issn.setdefault(code, []).append(rec)
        for t in rec["titles"]:
            n = norm_title(t)
            np = norm_title(strip_parens(t))
            for k in {n, strip_the(n), np, strip_the(np)}:
                if len(k) >= 5:
                    by_title.setdefault(k, []).append(rec)

    en_counts: dict[str, int] = {}
    ar_counts: dict[str, int] = {}
    for j in journals:
        en_main = re.split(r"\s+-\s+", j.get("en", ""))[0]
        ar_main = re.split(r"\s+-\s+", j.get("ar", ""))[0]
        ke = strip_the(norm_title(strip_parens(en_main)))
        ka = norm_title(strip_parens(ar_main))
        if ke:
            en_counts[ke] = en_counts.get(ke, 0) + 1
        if ka:
            ar_counts[ka] = ar_counts.get(ka, 0) + 1

    # Helper to find best DOAJ/OpenAlex IQ match for a journal
    def find_ext_match(j: dict, require_host: bool = False) -> dict | None:
        ar_main = re.split(r"\s+-\s+", j.get("ar", ""))[0]
        en_parts = re.split(r"\s+-\s+", j.get("en", ""))
        en_main = en_parts[0]
        en_inst = en_parts[-1] if len(en_parts) > 1 else ""
        em_key = strip_the(norm_title(strip_parens(en_main)))
        am_key = norm_title(strip_parens(ar_main))
        is_dup = (en_counts.get(em_key, 0) > 1) or (ar_counts.get(am_key, 0) > 1)

        cands: list[dict] = []
        for t in [en_main, ar_main]:
            n = norm_title(t)
            np = norm_title(strip_parens(t))
            for k in [n, strip_the(n), np, strip_the(np)]:
                for rec in by_title.get(k, []):
                    if rec not in cands:
                        cands.append(rec)
        if not cands:
            return None

        cands.sort(key=lambda r: 0 if r["source"] == "doaj" else 1)
        j_itok = norm_inst_tokens(en_inst)

        for c in cands:
            c_itok = norm_inst_tokens(c["host"])
            if j_itok and c_itok and (j_itok & c_itok):
                return c
        if not require_host and not is_dup:
            first_set = set(cands[0]["issns"])
            if all(set(c["issns"]) & first_set for c in cands):
                return cands[0]
        return None

    # Deduplicate any ISSN duplicated by IASJ typos BEFORE companion fill
    issn_owners: dict[str, list[dict]] = {}
    for j in journals:
        for code in {norm_issn(j.get("pi", "")), norm_issn(j.get("ei", ""))} - {""}:
            issn_owners.setdefault(code, []).append(j)
    for code, owners in issn_owners.items():
        if len(owners) <= 1:
            continue
        # Check which owner matches this ISSN in DOAJ/OpenAlex, and refresh others from DOAJ/OpenAlex
        for o in owners:
            ext_m = find_ext_match(o, require_host=False)
            if ext_m and code not in ext_m["issns"]:
                # IASJ had a typo; replace with verified DOAJ/OpenAlex ISSNs for this journal
                o.pop("pi", None)
                o.pop("ei", None)
                if ext_m["pi"]:
                    o["pi"] = ext_m["pi"]
                if ext_m["ei"] and ext_m["ei"] != o.get("pi"):
                    o["ei"] = ext_m["ei"]
            elif not ext_m:
                # Check if any OTHER owner explicitly owns this ISSN in DOAJ/OpenAlex
                other_owns = any(
                    (om := find_ext_match(oo, require_host=False)) and code in om["issns"]
                    for oo in owners if oo is not o
                )
                if other_owns:
                    if norm_issn(o.get("pi", "")) == code:
                        o.pop("pi", None)
                    if norm_issn(o.get("ei", "")) == code:
                        o.pop("ei", None)

    for j in journals:
        pi = norm_issn(j.get("pi", ""))
        ei = norm_issn(j.get("ei", ""))

        # Step 1: If already has 1 ISSN from IASJ, fill companion ISSN from DOAJ/OpenAlex IQ
        if (pi or ei) and not (pi and ei):
            code = pi or ei
            hits = by_issn.get(code) or []
            for h in hits:
                if h["source"] == "doaj":
                    if not pi and h["pi"] and h["pi"] != ei:
                        pi = h["pi"]
                    if not ei and h["ei"] and h["ei"] != pi:
                        ei = h["ei"]
                else:
                    other = [c for c in h["issns"] if c != code]
                    if other:
                        if not pi:
                            pi = other[0]
                        elif not ei:
                            ei = other[0]
                if pi and ei:
                    break
            if pi:
                j["pi"] = pi
            if ei:
                j["ei"] = ei
            continue

        if pi and ei:
            continue

        # Step 2: Strict title match inside IQ-only catalog (DOAJ preferred over OpenAlex)
        chosen = find_ext_match(j, require_host=False)
        if chosen:
            if chosen["pi"]:
                j["pi"] = chosen["pi"]
            if chosen["ei"] and chosen["ei"] != j.get("pi"):
                j["ei"] = chosen["ei"]

    # Final safety pass: never allow the same ISSN to remain attached to two different IASJ journal IDs
    final_owners: dict[str, list[dict]] = {}
    for j in journals:
        for code in {norm_issn(j.get("pi", "")), norm_issn(j.get("ei", ""))} - {""}:
            final_owners.setdefault(code, []).append(j)
    for code, owners in final_owners.items():
        if len(owners) <= 1:
            continue
        # Keep only if exactly one owner's institution matches DOAJ/OpenAlex host for that ISSN; otherwise drop from both
        recs = by_issn.get(code) or []
        matched_owners = []
        for o in owners:
            en_parts = re.split(r"\s+-\s+", o.get("en", ""))
            en_main = en_parts[0]
            o_toks = norm_inst_tokens(en_parts[-1] if len(en_parts) > 1 else "")
            o_title = strip_the(norm_title(strip_parens(en_main)))
            for r in recs:
                r_titles = {strip_the(norm_title(strip_parens(t))) for t in r["titles"]}
                if o_title in r_titles and (not o_toks or (o_toks & norm_inst_tokens(r["host"]))):
                    matched_owners.append(o)
                    break
        keep_set = {matched_owners[0]["id"]} if len(matched_owners) == 1 else set()
        for o in owners:
            if o["id"] not in keep_set:
                if norm_issn(o.get("pi", "")) == code:
                    o.pop("pi", None)
                if norm_issn(o.get("ei", "")) == code:
                    o.pop("ei", None)


def main() -> int:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target_path = os.path.join(repo_root, "iasj_data.js")
    if not os.path.exists(target_path):
        print(f"ERROR: {target_path} not found", file=sys.stderr)
        return 1

    with open(target_path, "r", encoding="utf-8") as f:
        existing = f.read()

    enrich_only = "--enrich-only" in sys.argv
    if enrich_only:
        nl_idx = existing.find("\n")
        first_line = existing[:nl_idx] if nl_idx != -1 else existing
        journals = json.loads(first_line[first_line.find("[") : first_line.rfind("]") + 1])
    else:
        existing_issns = load_existing_issns(existing)
        ar_map = fetch_all_for_lang("ar")
        en_map = fetch_all_for_lang("en")

        all_ids = sorted(set(ar_map.keys()) | set(en_map.keys()), key=lambda x: int(x))

        fetched_issns: dict[str, tuple[str, str]] = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
            for jid, pi, ei in pool.map(fetch_journal_issns, all_ids):
                fetched_issns[jid] = (pi, ei)

        journals = []
        for jid in all_ids:
            ar_name = ar_map.get(jid) or en_map.get(jid) or ""
            en_name = en_map.get(jid) or ar_map.get(jid) or ""
            if ar_name:
                pi, ei = fetched_issns.get(jid, ("", ""))
                old_pi, old_ei = existing_issns.get(jid, ("", ""))
                pi = pi or old_pi
                ei = ei or old_ei
                entry = {"id": jid, "ar": ar_name, "en": en_name}
                if pi:
                    entry["pi"] = pi
                if ei:
                    entry["ei"] = ei
                journals.append(entry)

    enrich_journals_with_iq_catalog(journals)
    issn_count = sum(1 for j in journals if j.get("pi") or j.get("ei"))

    if len(journals) < 400:
        print(f"ABORT: Fetched only {len(journals)} journals (< 400). Keeping existing iasj_data.js.", file=sys.stderr)
        return 1

    journals.sort(key=lambda j: (j["en"].lower(), j["ar"]))

    nl_idx = existing.find("\n")
    if nl_idx == -1:
        print("ERROR: Unexpected iasj_data.js structure", file=sys.stderr)
        return 1

    tail = existing[nl_idx:]
    new_first_line = "const IASJ_MASTER_JOURNALS = " + json.dumps(journals, ensure_ascii=False, separators=(",", ":")) + ";"
    updated = new_first_line + tail

    if updated == existing:
        print(f"No changes detected ({len(journals)} journals, {issn_count} with ISSNs).")
        return 0

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(updated)

    print(f"Updated iasj_data.js with {len(journals)} journals ({issn_count} with ISSNs).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
