/**
 * ============================================================================
 * بوابة فحص رصانة المجلات العلمية للباحثين وطلبة الدراسات العليا
 * جامعة الكوفة — كلية التخطيط العمراني
 * Frontend Application Controller (Hardened: Zero Inline JS, Strict XSS & URL Sanitization)
 * ============================================================================
 */

(function () {
  "use strict";

  const CFG = window.UOK_PORTAL_CONFIG || {
    apiBaseUrl: "https://uok-journal-checker-api.uok-physplan.workers.dev",
    requestHeaderName: "X-Requested-With",
    requestHeaderValue: "UOK-Journal-Checker",
    institutionAr: "جامعة الكوفة — كلية التخطيط العمراني",
    portalTitleAr: "بوابة فحص رصانة المجلات العلمية"
  };

  const STORAGE_HISTORY_KEY = "uok_student_check_history_v1";
  const STORAGE_CATALOG_KEY = "uok_student_predatory_cache_v1";
  const STORAGE_CATALOG_TS_KEY = "uok_student_predatory_cache_ts_v1";
  const MAX_HISTORY_ITEMS = 25;
  const CATALOG_CACHE_MS = 12 * 60 * 60 * 1000; // 12 hours

  const state = {
    mode: "auto", // auto | issn | publisher | iasj
    selectedIasj: null, // { id, ar, en }
    lastResult: null,
    isLoading: false,
    autocompleteTimer: null,
    activeRequestSeq: 0
  };

  /* ==========================================================================
   * 1. Security Helpers (XSS Escaping & Safe URL Sanitization)
   * ========================================================================== */

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeUrl(url) {
    const s = String(url || "").trim();
    if (!s) return "";
    try {
      const parsed = new URL(s);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
      return "";
    } catch {
      return "";
    }
  }

  function normalizeIssnInput(raw) {
    const cleaned = String(raw || "").toUpperCase().replace(/[^0-9X]/g, "");
    if (!/^\d{7}[\dX]$/.test(cleaned)) return "";
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  }

  function formatNumber(val) {
    if (val === null || val === undefined || val === "") return "—";
    const num = Number(val);
    if (!isNaN(num)) return num.toLocaleString("en-US");
    return String(val);
  }

  function translateAggregationType(type) {
    const t = String(type || "").toLowerCase();
    if (t === "journal") return "مجلة علمية محكمة (Journal)";
    if (t === "conferenceproceeding") return "وقائع مؤتمر علمي (Conference Proceeding)";
    if (t === "bookseries") return "سلسلة كتب علمية (Book Series)";
    if (t === "tradejournal") return "دورية مهنية (Trade Journal)";
    return type ? String(type) : "مجلة علمية";
  }

  function getQuartileStyle(q) {
    const upper = String(q || "").toUpperCase();
    if (upper === "Q1") return { cls: "q-badge-q1", labelAr: "الربع الأول (أعلى 25%)", chipCls: "bg-emerald-100 text-emerald-800 border-emerald-300", barCls: "bg-emerald-600" };
    if (upper === "Q2") return { cls: "q-badge-q2", labelAr: "الربع الثاني (50% – 74%)", chipCls: "bg-sky-100 text-sky-800 border-sky-300", barCls: "bg-sky-600" };
    if (upper === "Q3") return { cls: "q-badge-q3", labelAr: "الربع الثالث (25% – 49%)", chipCls: "bg-amber-100 text-amber-900 border-amber-300", barCls: "bg-amber-500" };
    if (upper === "Q4") return { cls: "q-badge-q4", labelAr: "الربع الرابع (أقل من 25%)", chipCls: "bg-orange-100 text-orange-900 border-orange-300", barCls: "bg-orange-500" };
    return { cls: "q-badge-none", labelAr: "غير محدد الربع", chipCls: "bg-slate-100 text-slate-600 border-slate-300", barCls: "bg-slate-400" };
  }

  /* ==========================================================================
   * 2. Initialization & Event Binding (100% Delegated, Zero Inline JS)
   * ========================================================================== */

  document.addEventListener("DOMContentLoaded", () => {
    loadCachedCatalog();
    updateDatasetStats();
    updateHistoryBadge();
    bindEvents();
    syncCatalogFromWorker(true);
  });

  function bindEvents() {
    // Global action delegation
    document.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (actionEl) {
        const action = actionEl.getAttribute("data-action");
        handleDelegatedAction(action, actionEl);
        return;
      }

      const exampleEl = e.target.closest("[data-example]");
      if (exampleEl) {
        const q = exampleEl.getAttribute("data-example") || "";
        runExampleQuery(q);
        return;
      }

      const iasjPick = e.target.closest("[data-pick-iasj-id]");
      if (iasjPick) {
        const jid = iasjPick.getAttribute("data-pick-iasj-id");
        selectIasjJournalById(jid, true);
        return;
      }

      const matchPick = e.target.closest("[data-inspect-issn], [data-inspect-title]");
      if (matchPick) {
        const issn = matchPick.getAttribute("data-inspect-issn");
        const title = matchPick.getAttribute("data-inspect-title");
        clearIasjSelection();
        setQueryInput(issn || title || "");
        executeVerification();
        return;
      }

      const historyPick = e.target.closest("[data-history-idx]");
      if (historyPick) {
        const idx = parseInt(historyPick.getAttribute("data-history-idx"), 10);
        replayHistoryItem(idx);
        return;
      }

      // Modal backdrop close
      const backdropEl = e.target.closest("[data-backdrop-close]");
      if (backdropEl && e.target === backdropEl) {
        handleDelegatedAction(backdropEl.getAttribute("data-backdrop-close"), backdropEl);
        return;
      }

      // Close IASJ autocomplete dropdown when clicking outside
      const wrap = document.getElementById("search-input-wrapper");
      if (wrap && !wrap.contains(e.target)) {
        hideIasjAutocomplete();
      }
    });

    // Escape closes dropdowns & modals
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideIasjAutocomplete();
        toggleModal("modal-history", false);
        toggleModal("modal-about", false);
      }
    });

    // Search Form Submit
    const form = document.getElementById("journal-search-form");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        executeVerification();
      });
    }

    // Main Input Typing (Live Smart Auto-Detect + Live IASJ Autocomplete + Live Predatory Pre-Check)
    const queryInput = document.getElementById("journal-query-input");
    if (queryInput) {
      queryInput.addEventListener("input", () => {
        const val = queryInput.value;
        const trimmed = val.trim();
        const clearBtn = document.getElementById("btn-clear-input");
        if (clearBtn) clearBtn.classList.toggle("hidden", !trimmed);

        // Clear pinned IASJ selection if user edits text manually
        if (state.selectedIasj && trimmed !== state.selectedIasj.ar && trimmed !== state.selectedIasj.en) {
          clearIasjSelection(false);
        }

        updateSmartDetectHint(trimmed);
        updateLivePredatoryWarning(trimmed);

        if (state.autocompleteTimer) clearTimeout(state.autocompleteTimer);
        state.autocompleteTimer = setTimeout(() => {
          renderIasjAutocomplete(trimmed);
        }, 120);
      });

      queryInput.addEventListener("focus", () => {
        const trimmed = queryInput.value.trim();
        if (trimmed.length >= 2 && !state.selectedIasj) {
          renderIasjAutocomplete(trimmed);
        }
      });

      queryInput.addEventListener("keydown", (e) => {
        const dropdown = document.getElementById("iasj-autocomplete-dropdown");
        if (!dropdown || dropdown.classList.contains("hidden")) return;
        const items = Array.from(dropdown.querySelectorAll("[data-pick-iasj-id]"));
        if (items.length === 0) return;

        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const curIdx = items.findIndex(el => el.classList.contains("bg-emerald-100"));
          const nextIdx = e.key === "ArrowDown"
            ? (curIdx + 1) % items.length
            : (curIdx <= 0 ? items.length - 1 : curIdx - 1);
          items.forEach((el, idx) => el.classList.toggle("bg-emerald-100", idx === nextIdx));
          items[nextIdx].scrollIntoView({ block: "nearest" });
        } else if (e.key === "Enter") {
          const active = items.find(el => el.classList.contains("bg-emerald-100"));
          if (active) {
            e.preventDefault();
            selectIasjJournalById(active.getAttribute("data-pick-iasj-id"), true);
          }
        }
      });
    }
  }

  function handleDelegatedAction(action) {
    switch (action) {
      case "reset-search":
        resetToHome();
        break;
      case "clear-input":
        setQueryInput("");
        clearIasjSelection();
        updateSmartDetectHint("");
        updateLivePredatoryWarning("");
        hideIasjAutocomplete();
        break;
      case "clear-iasj-selection":
        clearIasjSelection();
        break;
      case "open-history":
        renderHistoryModal();
        toggleModal("modal-history", true);
        break;
      case "close-history":
        toggleModal("modal-history", false);
        break;
      case "clear-history":
        clearHistory();
        break;
      case "open-about":
        toggleModal("modal-about", true);
        break;
      case "close-about":
        toggleModal("modal-about", false);
        break;
      case "sync-catalog":
        syncCatalogFromWorker(false);
        break;
      case "print-card":
        printVerificationCard();
        break;
      case "copy-summary":
        copyVerificationSummary();
        break;
      default:
        break;
    }
  }

  /* ==========================================================================
   * 3. Unified Smart Detection, IASJ Autocomplete & Directory Drawer
   * ========================================================================== */

  function updateSmartDetectHint(trimmed) {
    const badge = document.getElementById("smart-detect-badge");
    const badgeText = document.getElementById("smart-detect-text");
    const icon = document.getElementById("search-input-icon");
    if (!badge || !badgeText) return;

    const detectedIssn = normalizeIssnInput(trimmed);
    if (detectedIssn) {
      badgeText.textContent = `تم التعرف تلقائياً على رقم معياري دولي ISSN: ${detectedIssn}`;
      badge.classList.remove("hidden");
      if (icon) icon.className = "fa-solid fa-barcode absolute right-4 top-1/2 -translate-y-1/2 text-primary-600 text-base pointer-events-none";
    } else {
      badge.classList.add("hidden");
      badgeText.textContent = "";
      if (icon) icon.className = "fa-solid fa-magnifying-glass absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none";
    }
  }

  function setQueryInput(value) {
    const input = document.getElementById("journal-query-input");
    const clearBtn = document.getElementById("btn-clear-input");
    if (input) input.value = value || "";
    if (clearBtn) clearBtn.classList.toggle("hidden", !(value || "").trim());
    updateSmartDetectHint((value || "").trim());
  }

  function findStrictIasjMatch(query) {
    if (!query || typeof query !== "string") return null;
    if (typeof IASJ_MASTER_JOURNALS === "undefined" || !Array.isArray(IASJ_MASTER_JOURNALS)) return null;
    const norm = typeof normalizeArabicText === "function" ? normalizeArabicText : (s => String(s || "").trim().toLowerCase());
    const qNorm = norm(query);
    if (!qNorm || qNorm.length < 4) return null;

    const exact = IASJ_MASTER_JOURNALS.find(j => {
      const arFull = norm(j.ar);
      const enFull = norm(j.en);
      const arTitle = norm(String(j.ar || "").split("-")[0]);
      const enTitle = norm(String(j.en || "").split("-")[0]);
      return qNorm === arFull || qNorm === enFull || (arTitle.length >= 4 && qNorm === arTitle) || (enTitle.length >= 4 && qNorm === enTitle);
    });

    if (!exact) return null;
    return {
      journal: exact,
      matchType: "exact",
      directUrl: `https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(exact.id)}`
    };
  }

  function stripArabicPrefix(token) {
    let t = String(token || "");
    if (t.length >= 5 && t.startsWith("ال")) t = t.slice(2);
    else if (t.length >= 5 && t.startsWith("لل")) t = t.slice(2);
    return t;
  }

  function isWithinOneEdit(a, b) {
    if (a === b) return true;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    if (la < 4 || lb < 4) return false;
    let i = 0;
    let j = 0;
    let edits = 0;
    while (i < la && j < lb) {
      if (a[i] === b[j]) {
        i++;
        j++;
      } else {
        if (++edits > 1) return false;
        if (la > lb) i++;
        else if (lb > la) j++;
        else { i++; j++; }
      }
    }
    if (i < la || j < lb) edits++;
    return edits <= 1;
  }

  function diceSimilarity(a, b) {
    if (!a || !b || a.length < 3 || b.length < 3) return 0;
    const bigramsA = new Map();
    for (let i = 0; i < a.length - 1; i++) {
      const bg = a.slice(i, i + 2);
      bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
    }
    let inter = 0;
    for (let i = 0; i < b.length - 1; i++) {
      const bg = b.slice(i, i + 2);
      const cnt = bigramsA.get(bg) || 0;
      if (cnt > 0) {
        inter++;
        bigramsA.set(bg, cnt - 1);
      }
    }
    return (2 * inter) / ((a.length - 1) + (b.length - 1));
  }

  const IASJ_GENERIC_STOPWORDS = new Set([
    "مجله", "جامعه", "كليه", "علوم", "للعلوم", "العلوم", "العلميه", "علميه", "دراسات", "بحوث", "ابحاث",
    "العراقيه", "العراق", "دوريه", "في", "من", "على", "عن", "الي", "مع", "و",
    "journal", "journals", "of", "the", "and", "for", "in", "on", "to", "international",
    "science", "sciences", "scientific", "research", "researches", "studies", "review",
    "reviews", "university", "college", "applied", "academic", "academy", "medical", "engineering"
  ]);

  function searchIasjLocal(query, limit) {
    if (typeof IASJ_MASTER_JOURNALS === "undefined" || !Array.isArray(IASJ_MASTER_JOURNALS)) return [];
    const qRaw = String(query || "").trim();
    if (!qRaw || qRaw.length < 2) return [];

    const norm = typeof normalizeArabicText === "function" ? normalizeArabicText : (s => String(s || "").trim().toLowerCase());
    const qNorm = norm(qRaw);
    if (!qNorm) return [];

    const hasArabic = /[\u0600-\u06FF]/.test(qRaw);
    const qTokensAll = qNorm.split(" ").filter(t => t.length >= 2);
    const qTokensSig = qTokensAll.filter(t => !IASJ_GENERIC_STOPWORDS.has(t) && !IASJ_GENERIC_STOPWORDS.has(stripArabicPrefix(t)));

    // For English queries with ONLY generic stopwords (e.g. "science", "journal of science"), wait for a distinctive word
    if (!hasArabic && qTokensSig.length === 0 && qTokensAll.length < 3) {
      return [];
    }

    const scored = [];
    for (const j of IASJ_MASTER_JOURNALS) {
      const arFull = norm(j.ar);
      const enFull = norm(j.en);
      const arTitle = norm(String(j.ar || "").split("-")[0]);
      const enTitle = norm(String(j.en || "").split("-")[0]);
      let score = 0;

      if (String(j.id) === qNorm) {
        score = 100;
      } else if (arFull === qNorm || enFull === qNorm || arTitle === qNorm || enTitle === qNorm) {
        score = 98;
      } else if (arTitle.startsWith(qNorm) || enTitle.startsWith(qNorm) || arFull.startsWith(qNorm) || enFull.startsWith(qNorm)) {
        score = 88;
      } else if ((hasArabic && qNorm.length >= 2 || (!hasArabic && qNorm.length >= 4)) && (arTitle.includes(qNorm) || enTitle.includes(qNorm) || arFull.includes(qNorm) || enFull.includes(qNorm))) {
        score = (arTitle.includes(qNorm) || enTitle.includes(qNorm)) ? 78 : 70;
      } else if (qTokensAll.length > 0) {
        const jWords = (arFull + " " + enFull).split(" ").filter(Boolean);
        const jStripped = jWords.map(stripArabicPrefix);

        let allMatched = 0;
        let sigMatched = 0;
        for (const qt of qTokensAll) {
          const qtS = stripArabicPrefix(qt);
          const isSig = !IASJ_GENERIC_STOPWORDS.has(qt) && !IASJ_GENERIC_STOPWORDS.has(qtS);
          let hit = false;
          for (let k = 0; k < jWords.length; k++) {
            const jw = jWords[k];
            const jwS = jStripped[k];
            if (jw === qt || jwS === qtS) { hit = true; break; }
            if (qtS.length >= 3 && (jw.startsWith(qt) || jwS.startsWith(qtS))) { hit = true; break; }
            if (qtS.length >= 4 && isWithinOneEdit(qtS, jwS)) { hit = true; break; }
          }
          if (hit) {
            allMatched++;
            if (isSig) sigMatched++;
          }
        }

        const allRatio = allMatched / qTokensAll.length;
        const sigRatio = qTokensSig.length > 0 ? (sigMatched / qTokensSig.length) : 0;

        if (hasArabic) {
          if (allMatched === qTokensAll.length) {
            score = 68;
          } else if (qTokensSig.length > 0 && sigMatched >= 1 && (sigRatio >= 0.5 || allRatio >= 0.5)) {
            score = Math.round(42 + sigRatio * 22 + allRatio * 8);
          } else if (qTokensSig.length === 0 && allRatio >= 0.65) {
            score = Math.round(35 + allRatio * 20);
          }
        } else {
          // Strict enough for English so international journals like "Nature Reviews Clinical Oncology" stay clean!
          if (allMatched === qTokensAll.length && sigMatched >= 1) {
            score = 68;
          } else if (qTokensSig.length >= 1 && sigMatched === qTokensSig.length && allRatio >= 0.6) {
            score = Math.round(48 + allRatio * 18);
          } else if (qTokensAll.length === 1 && sigMatched === 1 && qNorm.length >= 4) {
            score = 56;
          }
        }

        // Arabic bigram similarity fallback for minor typos in multi-char Arabic phrases
        if (score === 0 && hasArabic && qNorm.length >= 5) {
          const dice = Math.max(diceSimilarity(qNorm, arTitle), diceSimilarity(qNorm, arFull) * 0.9);
          if (dice >= 0.52) {
            score = Math.round(dice * 65);
          }
        }
      }

      if (score >= 38) {
        scored.push({ journal: j, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit || 8).map(x => x.journal);
  }

  function renderIasjAutocomplete(query) {
    const dropdown = document.getElementById("iasj-autocomplete-dropdown");
    const list = document.getElementById("iasj-autocomplete-list");
    const countEl = document.getElementById("iasj-auto-count");
    if (!dropdown || !list) return;

    if (!query || query.length < 2 || normalizeIssnInput(query)) {
      hideIasjAutocomplete();
      return;
    }

    const matches = searchIasjLocal(query, 8);
    if (matches.length === 0) {
      hideIasjAutocomplete();
      return;
    }

    if (countEl) countEl.textContent = `${matches.length} اقتراح`;
    list.innerHTML = matches.map(j => `
      <button type="button" data-pick-iasj-id="${escapeHtml(j.id)}"
              class="w-full text-right px-4 py-2.5 hover:bg-emerald-50/80 transition flex items-start justify-between gap-3 cursor-pointer">
        <div class="min-w-0 flex-1">
          <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">${escapeHtml(j.ar)}</div>
          <div class="text-[11px] text-slate-500 leading-snug break-words mt-0.5" dir="ltr">${escapeHtml(j.en)}</div>
        </div>
        <span class="shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold font-mono mt-0.5">
          #${escapeHtml(j.id)}
        </span>
      </button>
    `).join("");

    dropdown.classList.remove("hidden");
  }

  function hideIasjAutocomplete() {
    const dropdown = document.getElementById("iasj-autocomplete-dropdown");
    if (dropdown) dropdown.classList.add("hidden");
  }

  function selectIasjJournalById(id, runImmediately) {
    if (typeof IASJ_MASTER_JOURNALS === "undefined") return;
    const found = IASJ_MASTER_JOURNALS.find(j => String(j.id) === String(id));
    if (!found) return;

    state.selectedIasj = found;
    setQueryInput(found.ar);
    hideIasjAutocomplete();

    const pill = document.getElementById("selected-iasj-pill");
    const pillTitle = document.getElementById("selected-iasj-title");
    const pillMeta = document.getElementById("selected-iasj-meta");
    if (pill && pillTitle && pillMeta) {
      pillTitle.textContent = found.ar;
      pillMeta.textContent = `IASJ #${found.id} • ${found.en}`;
      pill.classList.remove("hidden");
    }

    updateLivePredatoryWarning(found.en || found.ar);

    if (runImmediately) {
      executeVerification();
    }
  }

  function clearIasjSelection(clearPillOnly = true) {
    state.selectedIasj = null;
    const pill = document.getElementById("selected-iasj-pill");
    if (pill && clearPillOnly !== false) pill.classList.add("hidden");
    if (pill) pill.classList.add("hidden");
  }

  function updateLivePredatoryWarning(val) {
    const alertBox = document.getElementById("live-predatory-alert");
    const alertText = document.getElementById("live-predatory-alert-text");
    if (!alertBox || !alertText) return;

    if (!val || val.length < 3 || typeof checkPredatoryStatus !== "function") {
      alertBox.classList.add("hidden");
      alertText.textContent = "";
      return;
    }

    const pred = checkPredatoryStatus(val);
    if (pred && pred.isPredatory) {
      alertText.textContent = `الاسم المدخل مطابق للسجل "${pred.name}" المدرج في: ${pred.sourceName}`;
      alertBox.classList.remove("hidden");
    } else {
      alertBox.classList.add("hidden");
      alertText.textContent = "";
    }
  }

  function runExampleQuery(query) {
    clearIasjSelection();
    setQueryInput(query);
    if (/[\u0600-\u06FF]/.test(query)) {
      const iasjAuto = searchIasjLocal(query, 1);
      if (iasjAuto[0]) {
        selectIasjJournalById(iasjAuto[0].id, true);
        return;
      }
    }
    executeVerification();
  }

  function resetToHome() {
    clearIasjSelection();
    setQueryInput("");
    updateSmartDetectHint("");
    updateLivePredatoryWarning("");
    hideIasjAutocomplete();
    document.getElementById("results-dashboard").classList.add("hidden");
    document.getElementById("checking-loader-section").classList.add("hidden");
    document.getElementById("empty-welcome-section").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==========================================================================
   * 4. Core Verification Flow (Cloudflare Worker + IASJ + 6 Predatory Sources)
   * ========================================================================== */

  async function executeVerification() {
    const input = document.getElementById("journal-query-input");
    const rawQuery = (input ? input.value : "").trim();

    if (!rawQuery && !state.selectedIasj) {
      Swal.fire({
        icon: "info",
        title: "يرجى إدخال بيانات الفحص",
        text: "أدخل اسم المجلة، رقم ISSN، أو اسم دار النشر للبدء بالفحص.",
        confirmButtonText: "حسناً",
        confirmButtonColor: "#082f49"
      });
      return;
    }

    hideIasjAutocomplete();

    // Check if query strictly matches an Iraqi IASJ journal locally
    let localIasjMatch = null;
    if (state.selectedIasj) {
      localIasjMatch = {
        journal: state.selectedIasj,
        matchType: "selected",
        directUrl: `https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(state.selectedIasj.id)}`
      };
    } else if (!normalizeIssnInput(rawQuery)) {
      localIasjMatch = findStrictIasjMatch(rawQuery);
    }

    const reqSeq = ++state.activeRequestSeq;
    setLoadingState(true);

    try {
      const workerPayload = {
        action: "check_journal",
        mode: "auto",
        query: rawQuery,
        iasjId: localIasjMatch?.journal?.id || "",
        iasjTitleEn: localIasjMatch?.journal?.en || ""
      };

      const apiData = await callWorkerApi(workerPayload);
      if (reqSeq !== state.activeRequestSeq) return;

      // Cross-check resolved Scopus or OpenAlex/Crossref title strictly against IASJ if not already matched (e.g. ISSN search for an Iraqi journal)
      let liveIasjDetails = apiData?.iasjDetails || null;
      if (!localIasjMatch) {
        const resolvedTitle = apiData?.primary?.title || apiData?.externalMeta?.title || "";
        if (resolvedTitle) {
          const secondaryIasj = findStrictIasjMatch(resolvedTitle);
          if (secondaryIasj) {
            localIasjMatch = secondaryIasj;
            if (!liveIasjDetails) {
              try {
                const det = await callWorkerApi({ action: "iasj_details", id: secondaryIasj.journal.id });
                if (reqSeq !== state.activeRequestSeq) return;
                if (det?.details) liveIasjDetails = det.details;
              } catch {
                // Non-fatal: still render local IASJ info
              }
            }
          }
        }
      }

      // Comprehensive Predatory Verification (Query + Resolved Journal Title + Resolved Publisher + IASJ English Title)
      const scopusPrimary = apiData?.primary || null;
      const extMeta = apiData?.externalMeta || null;
      const resolvedMode = apiData?.mode || "title";
      const resolvedTitle = scopusPrimary?.title || extMeta?.title || localIasjMatch?.journal?.en || rawQuery;
      const resolvedPublisher = scopusPrimary?.publisher || extMeta?.publisher || liveIasjDetails?.institution || "";

      const rawHit = checkPredatoryMulti([rawQuery]);
      const isRawPublisherHit = Boolean(rawHit?.isPredatory && isPublisherPredatorySource(rawHit));

      const predatoryJournal = (!isRawPublisherHit && rawHit)
        ? rawHit
        : checkPredatoryMulti([
            resolvedMode === "publisher" ? "" : resolvedTitle,
            localIasjMatch?.journal?.en || ""
          ]);

      const predatoryPublisher = isRawPublisherHit
        ? rawHit
        : checkPredatoryMulti([
            resolvedMode === "publisher" ? rawQuery : "",
            resolvedPublisher
          ]);

      const verificationResult = {
        id: `CHK-${Date.now().toString(36).toUpperCase()}`,
        checkedAt: apiData?.checkedAt || new Date().toISOString(),
        mode: (isRawPublisherHit && !scopusPrimary) ? "publisher" : resolvedMode,
        query: apiData?.query || rawQuery,
        foundInScopus: Boolean(apiData?.foundInScopus),
        upstreamUnavailable: Boolean(apiData?.upstreamUnavailable),
        scopusAuthBlocked: Boolean(apiData?.scopusAuthBlocked),
        cached: Boolean(apiData?.cached),
        primary: scopusPrimary,
        matches: Array.isArray(apiData?.matches) ? apiData.matches : [],
        externalMeta: extMeta,
        publisherSummary: apiData?.publisherSummary || null,
        iasjMatch: localIasjMatch,
        iasjDetails: liveIasjDetails,
        predatoryJournal,
        predatoryPublisher
      };

      state.lastResult = verificationResult;
      saveToHistory(verificationResult);
      renderVerificationDashboard(verificationResult);
    } catch (err) {
      if (reqSeq !== state.activeRequestSeq) return;
      Swal.fire({
        icon: "error",
        title: "تعذر إتمام الفحص",
        text: err?.message || "حدث خطأ أثناء الاتصال بخادم الفحص الآمن. يرجى المحاولة مرة أخرى.",
        confirmButtonText: "حسناً",
        confirmButtonColor: "#082f49"
      });
      setLoadingState(false);
    }
  }

  function isPublisherPredatorySource(hit) {
    const url = String(hit?.sourceUrl || "").toLowerCase();
    const name = String(hit?.sourceName || "").toLowerCase();
    return url.includes("/publishers")
      || url.includes("dis_pub.php")
      || (url.includes("beallslist.net") && !url.includes("standalone"))
      || name.includes("دور النشر")
      || name.includes("predatory publishers");
  }

  function checkPredatoryMulti(candidates) {
    if (typeof checkPredatoryStatus !== "function") return null;
    for (const raw of candidates) {
      const text = String(raw || "").trim();
      if (text.length < 3) continue;
      const hit = checkPredatoryStatus(text);
      if (hit && hit.isPredatory) return hit;
    }
    return null;
  }

  async function callWorkerApi(bodyObj) {
    const res = await fetch(CFG.apiBaseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [CFG.requestHeaderName]: CFG.requestHeaderValue
      },
      body: JSON.stringify(bodyObj)
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok || !data || data.ok === false) {
      throw new Error(data?.error || `خطأ من الخادم (HTTP ${res.status})`);
    }
    return data;
  }

  function setLoadingState(loading) {
    state.isLoading = loading;
    const loader = document.getElementById("checking-loader-section");
    const empty = document.getElementById("empty-welcome-section");
    const results = document.getElementById("results-dashboard");
    const btn = document.getElementById("btn-run-check");

    if (loading) {
      empty.classList.add("hidden");
      results.classList.add("hidden");
      loader.classList.remove("hidden");
      if (btn) btn.disabled = true;
    } else {
      loader.classList.add("hidden");
      if (btn) btn.disabled = false;
    }
  }

  /* ==========================================================================
   * 5. Verdict Engine & Results Dashboard Rendering
   * ========================================================================== */

  function computeVerdict(res) {
    const isPredJ = Boolean(res.predatoryJournal?.isPredatory);
    const isPredP = Boolean(res.predatoryPublisher?.isPredatory);
    const sc = res.primary;
    const hasIasj = Boolean(res.iasjMatch);

    // Priority 1: Predatory / Rejected list match ALWAYS triggers warning!
    if (isPredJ || isPredP) {
      const reasonParts = [];
      if (isPredJ) reasonParts.push(`اسم المجلة مطابق لسجل "${res.predatoryJournal.name}" (${res.predatoryJournal.sourceName})`);
      if (isPredP) reasonParts.push(`دار النشر مطابقة لسجل "${res.predatoryPublisher.name}" (${res.predatoryPublisher.sourceName})`);
      return {
        level: "danger",
        badge: "غير رصينة / مفترسة أو مرفوضة",
        title: res.mode === "publisher"
          ? "تحذير: دار نشر غير معتمدة (مدرجة في قوائم دور النشر المفترسة أو التجارية)"
          : "تحذير شديد: المجلة أو دار النشر غير رصينة (مدرجة في القوائم المفترسة / المرفوضة)",
        description: reasonParts.join(" — ") + ". لا يُنصح بالنشر فيها لأغراض الدراسات العليا أو الترقية العلمية.",
        icon: "fa-triangle-exclamation"
      };
    }

    // Priority 2: Publisher Mode
    if (res.mode === "publisher") {
      if (res.scopusAuthBlocked) {
        return {
          level: "info",
          badge: "سليمة في القوائم المفترسة",
          title: "دار النشر غير مدرجة في القوائم المفترسة والرفض الوزاري",
          description: "لم يتم رصد دار النشر في أي من القوائم الست للمجلات ودور النشر المفترسة. (ملاحظة: استعلام قائمة مجلات الدار من سكوباس بانتظار إكمال تفعيل ربط خادم سكوباس).",
          icon: "fa-shield-halved"
        };
      }
      if (res.publisherSummary && res.publisherSummary.activeCount > 0) {
        return {
          level: "success",
          badge: "دار نشر معتمدة ولديها مجلات في Scopus",
          title: `دار النشر "${res.query}" غير مفترسة وتمتلك مجلات مفهرسة ونشطة في سكوباس`,
          description: `تم فحص عينة (${res.publisherSummary.sampleCount} مجلة) منها (${res.publisherSummary.activeCount} مجلة بتغطية مستمرة حالياً). يرجى دائماً فحص المجلة المحددة قبل التقديم.`,
          icon: "fa-circle-check"
        };
      }
      return {
        level: "warning",
        badge: "غير مفترسة — غير ظاهرة في عينة سكوباس",
        title: `دار النشر "${res.query}" غير مدرجة في القوائم المفترسة، ولم تظهر لها مجلات نشطة بهذا الاسم في سكوباس`,
        description: "تأكد من كتابة الاسم الإنجليزي الكامل لدار النشر أو افحص اسم المجلة نفسها أو رقم ISSN مباشرة.",
        icon: "fa-circle-question"
      };
    }

    // Priority 3: Active in Scopus (and optionally also Iraqi IASJ)
    if (sc && sc.isCovered) {
      const qLabel = sc.bestQuartile ? `ضمن الربع ${sc.bestQuartile}` : "مفهرسة في سكوباس";
      if (hasIasj) {
        return {
          level: "success",
          badge: `مجلة عراقية رصينة • Scopus ${sc.bestQuartile || "مفهرسة"} + IASJ`,
          title: `مجلة عراقية رصينة ومعتمدة محلياً وعالمياً (${qLabel})`,
          description: `المجلة معتمدة في بوابة المجلات العراقية (IASJ) ومفهرسة في مستوعب Scopus بتغطية مستمرة (${sc.coverageYearsAr})، وخالية تماماً من قوائم المجلات المفترسة والمرفوضة.`,
          icon: "fa-award"
        };
      }
      return {
        level: "success",
        badge: `مجلة رصينة ومعتمدة • Scopus ${sc.bestQuartile || "Active"}`,
        title: `مجلة عالمية رصينة ومعتمدة في مستوعب سكوباس (${qLabel})`,
        description: `تغطية المجلة في سكوباس مستمرة حالياً (${sc.coverageYearsAr})، ولم يُرصد اسم المجلة أو دار النشر في أي من القوائم الست للمجلات المفترسة أو المرفوضة.`,
        icon: "fa-circle-check"
      };
    }

    // Priority 4: Discontinued from Scopus
    if (sc && sc.isDiscontinued) {
      return {
        level: "warning",
        badge: hasIasj ? "متوقفة في سكوباس • مدرجة محلياً في IASJ" : "خارج سكوباس (تغطية متوقفة Discontinued)",
        title: "تحذير: هذه المجلة متوقفة التغطية في مستوعب سكوباس (Discontinued)",
        description: hasIasj
          ? `توقفت تغطية المجلة في سكوباس (${sc.coverageYearsAr})، لكنها ما زالت مدرجة كمجلة عراقية محلية ضمن بوابة IASJ (#${res.iasjMatch.journal.id}). يُرجى مراعاة ضوابط النشر المطلوبة لدراستك.`
          : `كانت المجلة مفهرسة سابقاً ثم توقفت تغطيتها في سكوباس (${sc.coverageYearsAr}) ولا تمتلك CiteScore Tracker نشطاً. لا تُحتسب حالياً ضمن مستوعب سكوباس.`,
        icon: "fa-circle-exclamation"
      };
    }

    // Priority 5: Official Local Iraqi Journal (IASJ)
    if (hasIasj) {
      const noteScopus = res.scopusAuthBlocked
        ? " (ملاحظة: فحص شمولها في سكوباس بانتظار إكمال تفعيل ربط خادم سكوباس)."
        : " وهي غير مفهرسة حالياً ضمن مستوعب سكوباس (مجلة محلية معتمدة).";
      return {
        level: "teal",
        badge: `مجلة عراقية محلية معتمدة (IASJ #${res.iasjMatch.journal.id})`,
        title: "مجلة علمية عراقية رصينة ومعتمدة ضمن بوابة المجلات العراقية (IASJ)",
        description: `المجلة مسجلة رسمياً في بوابة وزارة التعليم العالي والبحث العلمي للمجلات العراقية وسليمة من القوائم المفترسة.${noteScopus}`,
        icon: "fa-landmark"
      };
    }

    // Priority 6: Scopus API upstream blocked (e.g. Cloudflare IPv6 pending InstToken / Relay Auth)
    if (res.scopusAuthBlocked || res.upstreamUnavailable) {
      return {
        level: "info",
        badge: "سليمة في القوائم المفترسة • تعذر اتصال سكوباس",
        title: "لم تُرصد المجلة في القوائم المفترسة، لكن تعذر استكمال فحص خادم سكوباس حالياً",
        description: "تم التحقق من قوائم المجلات المفترسة (6 مصادر) وبوابة المجلات العراقية (IASJ) بنجاح. للتحقق من سكوباس، تأكد من تفعيل ربط خادم Elsevier أو استخدم رابط التحقق المباشر أدناه.",
        icon: "fa-plug-circle-exclamation"
      };
    }

    // Priority 7: Not found in Scopus and not in IASJ
    return {
      level: "neutral",
      badge: "خارج تصنيف سكوباس وغير مدرجة في IASJ",
      title: "المجلة غير مفهرسة في مستوعب سكوباس وغير مسجلة ضمن المجلات العراقية",
      description: "لم تظهر المجلة في القوائم المفترسة، لكنها غير مفهرسة في Scopus ولا في IASJ. يُنصح بالتأكد من كتابة الاسم الإنجليزي الكامل أو البحث برقم ISSN، والتحقق من شمولها في Clarivate Web of Science إذا كانت عالمية.",
      icon: "fa-circle-question"
    };
  }

  function renderVerificationDashboard(res) {
    setLoadingState(false);
    document.getElementById("empty-welcome-section").classList.add("hidden");
    const dash = document.getElementById("results-dashboard");
    dash.classList.remove("hidden");

    const verdict = computeVerdict(res);
    renderVerdictBanner(res, verdict);
    renderScopusMetricsAndQuartiles(res);
    renderBiblioDetailsCard(res);
    renderPredatoryAuditCard(res);
    renderIasjResultCard(res);
    renderOtherMatchesCard(res);
    buildPrintableVerificationCard(res, verdict);

    dash.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderVerdictBanner(res, verdict) {
    const card = document.getElementById("verdict-banner-card");
    const palettes = {
      success: "bg-gradient-to-l from-emerald-50 via-white to-emerald-50/70 border-emerald-400 text-emerald-950",
      teal: "bg-gradient-to-l from-teal-50 via-white to-sky-50/70 border-teal-400 text-teal-950",
      danger: "bg-gradient-to-l from-rose-50 via-white to-red-50/80 border-rose-500 text-rose-950",
      warning: "bg-gradient-to-l from-amber-50 via-white to-orange-50/70 border-amber-400 text-amber-950",
      info: "bg-gradient-to-l from-sky-50 via-white to-slate-50 border-sky-400 text-slate-900",
      neutral: "bg-gradient-to-l from-slate-50 via-white to-slate-100/70 border-slate-300 text-slate-900"
    };
    const iconBgs = {
      success: "bg-emerald-600 text-white shadow-emerald-600/30",
      teal: "bg-teal-600 text-white shadow-teal-600/30",
      danger: "bg-rose-600 text-white shadow-rose-600/30",
      warning: "bg-amber-500 text-white shadow-amber-500/30",
      info: "bg-sky-600 text-white shadow-sky-600/30",
      neutral: "bg-slate-600 text-white shadow-slate-600/20"
    };
    const badgeBgs = {
      success: "bg-emerald-600 text-white",
      teal: "bg-teal-700 text-white",
      danger: "bg-rose-600 text-white",
      warning: "bg-amber-600 text-white",
      info: "bg-sky-700 text-white",
      neutral: "bg-slate-700 text-white"
    };

    card.className = `rounded-3xl border-2 p-5 sm:p-7 shadow-lg ${palettes[verdict.level] || palettes.neutral}`;

    const displayTitle = res.primary?.title || res.iasjMatch?.journal?.ar || res.externalMeta?.title || res.query;
    const sc = res.primary;
    const qInfo = sc?.bestQuartile ? getQuartileStyle(sc.bestQuartile) : null;

    card.innerHTML = `
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div class="flex items-start gap-4 min-w-0">
          <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl ${iconBgs[verdict.level] || iconBgs.neutral} shadow-lg flex items-center justify-center text-2xl sm:text-3xl shrink-0">
            <i class="fa-solid ${verdict.icon}"></i>
          </div>
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${badgeBgs[verdict.level] || badgeBgs.neutral}">
                ${escapeHtml(verdict.badge)}
              </span>
              ${sc?.bestQuartile ? `
                <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black font-mono ${qInfo.cls}">
                  Scopus ${escapeHtml(sc.bestQuartile)} ${sc.bestPercentile !== null ? `(${escapeHtml(sc.bestPercentile)}%)` : ""}
                </span>
              ` : ""}
              <span class="text-[11px] font-mono text-slate-500 bg-white/80 px-2.5 py-0.5 rounded-lg border border-slate-200">
                ${escapeHtml(res.id)}
              </span>
            </div>
            <h2 class="text-base sm:text-xl font-black leading-snug break-words">${escapeHtml(verdict.title)}</h2>
            <p class="text-xs sm:text-sm opacity-90 leading-relaxed">${escapeHtml(verdict.description)}</p>
            <div class="text-xs font-bold text-slate-700 pt-1">
              <span class="text-slate-500 font-semibold">الهدف المفحوص:</span>
              <span class="mr-1">${escapeHtml(displayTitle)}</span>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap sm:flex-nowrap lg:flex-col gap-2 shrink-0">
          <button type="button" data-action="print-card" class="flex-1 lg:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-900 hover:bg-primary-800 text-white text-xs sm:text-sm font-bold shadow transition active:scale-95 cursor-pointer">
            <i class="fa-solid fa-file-pdf text-amber-300"></i>
            <span>طباعة بطاقة الفحص (PDF)</span>
          </button>
          <button type="button" data-action="copy-summary" class="flex-1 lg:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-bold shadow-sm transition active:scale-95 cursor-pointer">
            <i class="fa-regular fa-copy text-primary-700"></i>
            <span>نسخ خلاصة الفحص</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderScopusMetricsAndQuartiles(res) {
    const section = document.getElementById("scopus-metrics-section");
    const grid = document.getElementById("scopus-metrics-grid");
    const qCard = document.getElementById("subject-quartiles-card");
    const qSub = document.getElementById("subject-quartiles-subtitle");
    const qTbody = document.getElementById("subject-quartiles-tbody");

    const sc = res.primary;
    if (!sc) {
      // If publisher mode with summary stats, show publisher quartile summary!
      if (res.mode === "publisher" && res.publisherSummary && res.publisherSummary.sampleCount > 0) {
        const ps = res.publisherSummary;
        section.classList.remove("hidden");
        qCard.classList.add("hidden");
        grid.innerHTML = `
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
            <div class="text-xs font-bold text-slate-500 mb-1">مجلات نشطة في سكوباس (عينة)</div>
            <div class="text-2xl sm:text-3xl font-black text-emerald-700 font-mono">${ps.activeCount}</div>
            <div class="text-[11px] text-slate-500 mt-1">من أصل ${ps.sampleCount} مجلة في العينة</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
            <div class="text-xs font-bold text-slate-500 mb-1">مجلات الربع الأول (Q1)</div>
            <div class="text-2xl sm:text-3xl font-black text-emerald-600 font-mono">${ps.quartiles.Q1}</div>
            <div class="text-[11px] text-slate-500 mt-1">ضمن العينة المفحوصة</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
            <div class="text-xs font-bold text-slate-500 mb-1">الربع الثاني والثالث (Q2 / Q3)</div>
            <div class="text-2xl sm:text-3xl font-black text-sky-700 font-mono">${ps.quartiles.Q2} / ${ps.quartiles.Q3}</div>
            <div class="text-[11px] text-slate-500 mt-1">Q2: ${ps.quartiles.Q2} • Q3: ${ps.quartiles.Q3}</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
            <div class="text-xs font-bold text-slate-500 mb-1">متوقفة التغطية (عينة)</div>
            <div class="text-2xl sm:text-3xl font-black ${ps.discontinuedCount > 0 ? "text-amber-600" : "text-slate-700"} font-mono">${ps.discontinuedCount}</div>
            <div class="text-[11px] text-slate-500 mt-1">تغطية متوقفة في سكوباس</div>
          </div>
        `;
        return;
      }

      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    const qInfo = getQuartileStyle(sc.bestQuartile);

    grid.innerHTML = `
      <!-- 1. الربع التصنيفي -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="text-xs font-bold text-slate-500">الربع التصنيفي (Quartile)</span>
          <i class="fa-solid fa-ranking-star text-primary-600"></i>
        </div>
        <div class="flex items-center gap-3">
          <span class="inline-flex items-center justify-center min-w-[60px] h-12 px-3 rounded-2xl text-xl sm:text-2xl font-black font-mono ${qInfo.cls}">
            ${escapeHtml(sc.bestQuartile || "N/A")}
          </span>
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-slate-800">${escapeHtml(qInfo.labelAr)}</div>
            <div class="text-[11px] text-slate-500 font-mono mt-0.5">
              ${sc.bestPercentile !== null ? `أعلى نسبة: ${escapeHtml(sc.bestPercentile)}%` : "لا تتوفر نسبة مئوية"}
              ${sc.quartileYear ? ` (${escapeHtml(sc.quartileYear)})` : ""}
            </div>
          </div>
        </div>
      </div>

      <!-- 2. تغطية سكوباس -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="text-xs font-bold text-slate-500">تغطية سكوباس (Coverage)</span>
          <i class="fa-solid ${sc.isCovered ? "fa-circle-check text-emerald-600" : "fa-ban text-rose-600"}"></i>
        </div>
        <div>
          <div class="text-sm sm:text-base font-black ${sc.isCovered ? "text-emerald-700" : "text-rose-700"}">
            ${sc.isCovered ? "تغطية مستمرة (Active)" : "تغطية متوقفة (Discontinued)"}
          </div>
          <div class="text-xs font-semibold text-slate-600 mt-1">${escapeHtml(sc.coverageYearsAr)}</div>
        </div>
      </div>

      <!-- 3. معامل CiteScore -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="text-xs font-bold text-slate-500">CiteScore الرسمي</span>
          <i class="fa-solid fa-chart-simple text-sky-600"></i>
        </div>
        <div>
          <div class="flex items-baseline gap-2">
            <span class="text-2xl sm:text-3xl font-black text-primary-900 font-mono">${escapeHtml(sc.citeScore || sc.citeScoreTracker || "—")}</span>
            ${sc.citeScoreYear ? `<span class="text-xs font-bold text-slate-400 font-mono">(${escapeHtml(sc.citeScoreYear)})</span>` : ""}
          </div>
          <div class="text-[11px] text-slate-600 mt-1 font-mono">
            ${sc.citeScoreTracker ? `Tracker ${escapeHtml(sc.citeScoreTrackerYear)}: <strong class="text-emerald-700">${escapeHtml(sc.citeScoreTracker)}</strong>` : "لا يوجد Tracker نشط"}
          </div>
        </div>
      </div>

      <!-- 4. مؤشرات SJR و SNIP -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="text-xs font-bold text-slate-500">مؤشرات SJR &amp; SNIP</span>
          <i class="fa-solid fa-arrow-trend-up text-amber-600"></i>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
            <div class="text-[10px] font-bold text-slate-500">SJR ${sc.sjrYear ? `(${escapeHtml(sc.sjrYear)})` : ""}</div>
            <div class="text-sm sm:text-base font-black text-slate-900 font-mono">${escapeHtml(sc.sjr || "—")}</div>
          </div>
          <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
            <div class="text-[10px] font-bold text-slate-500">SNIP ${sc.snipYear ? `(${escapeHtml(sc.snipYear)})` : ""}</div>
            <div class="text-sm sm:text-base font-black text-slate-900 font-mono">${escapeHtml(sc.snip || "—")}</div>
          </div>
        </div>
        ${sc.citationCount ? `<div class="text-[10px] text-slate-500 mt-1.5 font-mono">Citations: ${escapeHtml(formatNumber(sc.citationCount))} • Docs: ${escapeHtml(formatNumber(sc.scholarlyOutput))}</div>` : ""}
      </div>
    `;

    // Subject Area Quartiles Breakdown Table
    if (Array.isArray(sc.subjectRankings) && sc.subjectRankings.length > 0) {
      qCard.classList.remove("hidden");
      qSub.textContent = `البيانات الرسمية حسب CiteScore ${sc.quartileYear || ""} (${sc.quartileStatus === "Complete" ? "تصنيف سنوي مكتمل" : "تقدير قيد التحديث In-Progress"})`;
      qTbody.innerHTML = sc.subjectRankings.map(r => {
        const qs = getQuartileStyle(r.quartile);
        const pct = Math.max(0, Math.min(100, Number(r.percentile) || 0));
        return `
          <tr class="hover:bg-slate-50/80 transition">
            <td class="py-3 px-3.5">
              <div class="font-bold text-slate-900" dir="ltr">${escapeHtml(r.subjectName)}</div>
              <div class="text-[10px] text-slate-400 font-mono">ASJC Code: ${escapeHtml(r.subjectCode)} ${r.abbrev ? `• ${escapeHtml(r.abbrev)}` : ""}</div>
            </td>
            <td class="py-3 px-3 text-center font-mono font-bold text-slate-700">${r.rank ? `#${escapeHtml(r.rank)}` : "—"}</td>
            <td class="py-3 px-3.5">
              <div class="flex items-center gap-2.5">
                <div class="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                  <div class="h-full rounded-full ${qs.barCls}" style="width: ${pct}%"></div>
                </div>
                <span class="font-mono font-extrabold text-slate-800 w-10 text-left">${pct}%</span>
              </div>
            </td>
            <td class="py-3 px-3 text-center">
              <span class="inline-block px-2.5 py-1 rounded-lg border text-xs font-black font-mono ${qs.chipCls}">
                ${escapeHtml(r.quartile)}
              </span>
            </td>
          </tr>
        `;
      }).join("");
    } else {
      qCard.classList.add("hidden");
    }
  }

  function renderBiblioDetailsCard(res) {
    const card = document.getElementById("biblio-details-card");
    const sc = res.primary;
    const ext = res.externalMeta;
    const iasjD = res.iasjDetails;

    const title = sc?.title || iasjD?.title || ext?.title || res.iasjMatch?.journal?.ar || res.query;
    const publisher = sc?.publisher || ext?.publisher || iasjD?.institution || "غير متوفر";
    const printIssn = sc?.issn || iasjD?.printIssn || ext?.issns?.[0] || "—";
    const eIssn = sc?.eIssn || iasjD?.eIssn || ext?.issns?.[1] || "—";
    const typeLabel = sc ? translateAggregationType(sc.aggregationType) : (res.iasjMatch ? "مجلة أكاديمية عراقية (IASJ)" : translateAggregationType(ext?.type));
    const oaLabel = sc ? (sc.openAccess ? "نعم (Open Access)" : "اشتراك / هجين") : "غير محدد";
    const scopusUrl = sanitizeUrl(sc?.scopusUrl) || `https://www.scopus.com/sources.uri?search=${encodeURIComponent(title)}`;
    const scimagoUrl = `https://www.scimagojr.com/journalsearch.php?q=${encodeURIComponent(printIssn !== "—" ? printIssn : title)}`;
    const clarivateUrl = `https://mjl.clarivate.com/search-results?issn=${encodeURIComponent(printIssn !== "—" ? printIssn : title)}`;
    const ministryUrl = "https://jor.rdd.edu.iq/";

    const pubIsPred = Boolean(res.predatoryPublisher?.isPredatory);

    card.innerHTML = `
      <div class="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div class="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center">
          <i class="fa-solid fa-id-card"></i>
        </div>
        <div>
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900">البطاقة التعريفية للمجلة والناشر</h3>
          <p class="text-[11px] text-slate-500">البيانات الببليوغرافية والروابط الرسمية للتحقق</p>
        </div>
      </div>

      <dl class="divide-y divide-slate-100 text-xs sm:text-sm">
        <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <dt class="font-bold text-slate-500 shrink-0">اسم المجلة الرسمي:</dt>
          <dd class="font-extrabold text-slate-900 sm:text-left break-words">${escapeHtml(title)}</dd>
        </div>
        <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <dt class="font-bold text-slate-500 shrink-0">دار النشر / الجهة المصدرة:</dt>
          <dd class="font-bold sm:text-left break-words flex items-center sm:justify-end gap-2 flex-wrap">
            <span class="${pubIsPred ? "text-rose-700" : "text-slate-800"}">${escapeHtml(publisher)}</span>
            ${publisher !== "غير متوفر" ? (pubIsPred
              ? `<span class="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-extrabold">دار نشر غير معتمدة</span>`
              : `<span class="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">سليمة من القوائم المفترسة</span>`
            ) : ""}
          </dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">الرقم المعياري Print ISSN:</dt>
          <dd class="font-mono font-extrabold text-primary-800" dir="ltr">${escapeHtml(printIssn)}</dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">الرقم الإلكتروني e-ISSN:</dt>
          <dd class="font-mono font-extrabold text-primary-800" dir="ltr">${escapeHtml(eIssn)}</dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">نوع المصدر:</dt>
          <dd class="font-semibold text-slate-800">${escapeHtml(typeLabel)}</dd>
        </div>
        ${sc ? `
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500">الوصول المفتوح (Open Access):</dt>
            <dd class="font-semibold text-slate-800">${escapeHtml(oaLabel)}</dd>
          </div>
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500">معرّف سكوباس (Source ID):</dt>
            <dd class="font-mono font-bold text-slate-700">${escapeHtml(sc.sourceId || "—")}</dd>
          </div>
        ` : ""}
      </dl>

      <!-- روابط التحقق الرسمية -->
      <div class="pt-3 border-t border-slate-100">
        <div class="text-[11px] font-bold text-slate-500 mb-2">روابط التحقق المباشرة في المواقع الرسمية:</div>
        <div class="flex flex-wrap gap-2">
          <a href="${escapeHtml(sanitizeUrl(scopusUrl))}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> Scopus الرسمي
          </a>
          <a href="${escapeHtml(sanitizeUrl(scimagoUrl))}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-bold transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> ScimagoJR
          </a>
          <a href="${escapeHtml(sanitizeUrl(clarivateUrl))}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-bold transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> Clarivate MJL
          </a>
          <a href="${escapeHtml(sanitizeUrl(ministryUrl))}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> بوابة الرصانة الوزارية
          </a>
        </div>
      </div>
    `;
  }

  function renderPredatoryAuditCard(res) {
    const card = document.getElementById("predatory-audit-card");
    const sources = (typeof PREDATORY_VERIFICATION_SOURCES !== "undefined" && Array.isArray(PREDATORY_VERIFICATION_SOURCES))
      ? PREDATORY_VERIFICATION_SOURCES
      : [];

    const hitJ = res.predatoryJournal;
    const hitP = res.predatoryPublisher;
    const anyHit = Boolean(hitJ?.isPredatory || hitP?.isPredatory);

    const matchesSource = (hit, src) => {
      if (!hit?.isPredatory) return false;
      if (hit.sourceName && hit.sourceName === src.name) return true;
      if (hit.sourceUrl && src.url && hit.sourceUrl.replace(/\/+$/, "") === src.url.replace(/\/+$/, "")) return true;
      return false;
    };

    const rowsHtml = sources.map(src => {
      const matchedThis = matchesSource(hitJ, src) || matchesSource(hitP, src);
      const safeUrl = sanitizeUrl(src.url);
      return `
        <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border ${matchedThis ? "bg-rose-50 border-rose-300" : "bg-slate-50/70 border-slate-200/80"}">
          <div class="flex items-center gap-2 min-w-0">
            <i class="fa-solid ${matchedThis ? "fa-circle-xmark text-rose-600" : "fa-circle-check text-emerald-600"} text-sm shrink-0"></i>
            <span class="text-xs font-bold ${matchedThis ? "text-rose-900" : "text-slate-700"} truncate">${escapeHtml(src.name)}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${matchedThis ? "bg-rose-600 text-white" : "bg-emerald-100 text-emerald-800"}">
              ${matchedThis ? "مطابقة سلبية!" : "سليمة"}
            </span>
            ${safeUrl ? `
              <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" title="فتح المصدر الرسمي" class="text-slate-400 hover:text-primary-700 transition">
                <i class="fa-solid fa-arrow-up-right-from-square text-[11px]"></i>
              </a>
            ` : ""}
          </div>
        </div>
      `;
    }).join("");

    card.innerHTML = `
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl ${anyHit ? "bg-rose-50 text-rose-700 border-rose-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"} border flex items-center justify-center">
            <i class="fa-solid ${anyHit ? "fa-skull-crossbones" : "fa-shield-check"}"></i>
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900">فحص القوائم المفترسة والمرفوضة (6 مصادر)</h3>
            <p class="text-[11px] text-slate-500">تدقيق تلقائي لاسم المجلة ودار النشر مع التحديث السحابي</p>
          </div>
        </div>
        <span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold ${anyHit ? "bg-rose-100 text-rose-800 border border-rose-300" : "bg-emerald-100 text-emerald-800 border border-emerald-300"}">
          ${anyHit ? "رُصد تحذير" : "خالية 100%"}
        </span>
      </div>

      ${anyHit ? `
        <div class="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1.5">
          ${hitJ?.isPredatory ? `<div><strong>• تطابق اسم المجلة:</strong> ${escapeHtml(hitJ.name)} — <em>${escapeHtml(hitJ.sourceName)}</em></div>` : ""}
          ${hitP?.isPredatory ? `<div><strong>• تطابق دار النشر:</strong> ${escapeHtml(hitP.name)} — <em>${escapeHtml(hitP.sourceName)}</em></div>` : ""}
        </div>
      ` : ""}

      <div class="space-y-2">${rowsHtml}</div>
    `;
  }

  function renderIasjResultCard(res) {
    const card = document.getElementById("iasj-result-card");
    if (!res.iasjMatch) {
      card.classList.add("hidden");
      return;
    }

    const j = res.iasjMatch.journal;
    const live = res.iasjDetails;
    const directUrl = sanitizeUrl(res.iasjMatch.directUrl || `https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(j.id)}`);
    const websiteUrl = sanitizeUrl(live?.website || "");

    const indexedHtml = (live && Array.isArray(live.indexedIn) && live.indexedIn.length > 0)
      ? live.indexedIn.map(item => {
          const href = sanitizeUrl(item.url);
          if (href) {
            return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold transition">${escapeHtml(item.name)}</a>`;
          }
          return `<span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold">${escapeHtml(item.name)}</span>`;
        }).join("")
      : "";

    card.classList.remove("hidden");
    card.innerHTML = `
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 mb-4 border-b border-emerald-100">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-xl shadow-md shadow-emerald-600/20 shrink-0">
            <i class="fa-solid fa-landmark"></i>
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-sm sm:text-base font-extrabold text-emerald-950">بطاقة المجلة العراقية المعتمدة (IASJ)</h3>
              <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-extrabold font-mono">IASJ #${escapeHtml(j.id)}</span>
            </div>
            <p class="text-xs text-emerald-700 mt-0.5">بوابة المجلات العلمية الأكاديمية العراقية — وزارة التعليم العالي والبحث العلمي</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <a href="${escapeHtml(directUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
            <span>فتح الصفحة الرسمية في IASJ</span>
          </a>
          ${websiteUrl ? `
            <a href="${escapeHtml(websiteUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold transition">
              <i class="fa-solid fa-globe text-[10px]"></i>
              <span>موقع المجلة الرسمي</span>
            </a>
          ` : ""}
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div class="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-200/80">
          <span class="block text-[11px] text-emerald-700 font-bold mb-1">الاسم الرسمي بالعربية</span>
          <span class="font-extrabold text-slate-900 leading-snug block">${escapeHtml(j.ar)}</span>
        </div>
        <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <span class="block text-[11px] text-slate-500 font-bold mb-1">الاسم الرسمي بالإنجليزية</span>
          <span class="font-bold text-slate-800 leading-snug block" dir="ltr">${escapeHtml(j.en)}</span>
        </div>
        <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <span class="block text-[11px] text-slate-500 font-bold mb-1">الرقم المعياري (من بوابة IASJ)</span>
          <div class="font-mono font-bold text-primary-800 space-y-0.5" dir="ltr">
            <div>Print: ${escapeHtml(live?.printIssn || "غير مدرج")}</div>
            <div>e-ISSN: ${escapeHtml(live?.eIssn || "غير مدرج")}</div>
          </div>
        </div>
        <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <span class="block text-[11px] text-slate-500 font-bold mb-1">الأعداد المنشورة في IASJ</span>
          <span class="text-lg font-black text-emerald-700 font-mono">${live?.issuesCount !== null && live?.issuesCount !== undefined ? escapeHtml(formatNumber(live.issuesCount)) : "متاح عبر البوابة"}</span>
        </div>
      </div>

      ${indexedHtml ? `
        <div class="mt-4 pt-3 border-t border-emerald-100 flex flex-wrap items-center gap-2">
          <span class="text-xs font-bold text-slate-600">فهرسة المجلة المعلنة في IASJ:</span>
          ${indexedHtml}
        </div>
      ` : ""}
    `;
  }

  function renderOtherMatchesCard(res) {
    const card = document.getElementById("other-matches-card");
    const list = Array.isArray(res.matches) ? res.matches : [];

    // Hide similar-name table when a specific primary journal match is already identified
    if (res.mode !== "publisher" && res.primary) {
      card.classList.add("hidden");
      card.innerHTML = "";
      return;
    }

    const showList = list;
    if (showList.length === 0) {
      card.classList.add("hidden");
      card.innerHTML = "";
      return;
    }

    const heading = res.mode === "publisher"
      ? `عينة من المجلات المفهرسة لدار النشر "${res.query}" في سكوباس (${showList.length} مجلة)`
      : `نتائج مطابقة أخرى في سكوباس (${showList.length} مجلة — اضغط على أي مجلة لفحصها بالتفصيل)`;

    card.classList.remove("hidden");
    card.innerHTML = `
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-700 border border-primary-200 flex items-center justify-center">
            <i class="fa-solid fa-table-list"></i>
          </div>
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900">${escapeHtml(heading)}</h3>
        </div>
      </div>

      <div class="overflow-x-auto custom-scroll rounded-2xl border border-slate-200">
        <table class="w-full text-right text-xs border-collapse bg-white">
          <thead class="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
            <tr>
              <th class="py-3 px-3.5">اسم المجلة</th>
              <th class="py-3 px-3">دار النشر</th>
              <th class="py-3 px-3 text-center">ISSN</th>
              <th class="py-3 px-3 text-center">التغطية في سكوباس</th>
              <th class="py-3 px-3 text-center">CiteScore</th>
              <th class="py-3 px-3 text-center">الربع</th>
              <th class="py-3 px-3 text-center">فحص</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${showList.map(m => {
              const qs = getQuartileStyle(m.bestQuartile);
              const bestIssn = m.issn || m.eIssn || "";
              return `
                <tr class="hover:bg-sky-50/50 transition">
                  <td class="py-3 px-3.5 font-bold text-slate-900" dir="ltr">${escapeHtml(m.title)}</td>
                  <td class="py-3 px-3 text-slate-600" dir="ltr">${escapeHtml(m.publisher || "—")}</td>
                  <td class="py-3 px-3 text-center font-mono text-primary-800" dir="ltr">${escapeHtml(bestIssn || "—")}</td>
                  <td class="py-3 px-3 text-center">
                    <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${m.isCovered ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}">
                      ${m.isCovered ? "مستمرة" : "متوقفة"}
                    </span>
                  </td>
                  <td class="py-3 px-3 text-center font-mono font-bold text-slate-800">${escapeHtml(m.citeScore || m.citeScoreTracker || "—")}</td>
                  <td class="py-3 px-3 text-center">
                    <span class="inline-block px-2 py-0.5 rounded-md border text-[10px] font-black font-mono ${qs.chipCls}">
                      ${escapeHtml(m.bestQuartile || "—")}
                    </span>
                  </td>
                  <td class="py-3 px-3 text-center">
                    <button type="button"
                            ${bestIssn ? `data-inspect-issn="${escapeHtml(bestIssn)}"` : `data-inspect-title="${escapeHtml(m.title)}"`}
                            class="px-3 py-1.5 rounded-lg bg-primary-800 hover:bg-primary-900 text-white text-[11px] font-bold transition cursor-pointer">
                      عرض التفاصيل
                    </button>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  /* ==========================================================================
   * 6. Printable Official Verification Card (PDF) & Copy Summary
   * ========================================================================== */

  function buildPrintableVerificationCard(res, verdict) {
    const el = document.getElementById("print-verification-card");
    if (!el) return;

    const sc = res.primary;
    const iasj = res.iasjMatch?.journal;
    const nowStr = new Date().toLocaleString("ar-IQ");
    const title = sc?.title || iasj?.ar || res.externalMeta?.title || res.query;
    const publisher = sc?.publisher || res.externalMeta?.publisher || res.iasjDetails?.institution || "غير متوفر";
    const printIssn = sc?.issn || res.iasjDetails?.printIssn || "—";
    const eIssn = sc?.eIssn || res.iasjDetails?.eIssn || "—";

    const ranksRows = (sc?.subjectRankings || []).map(r => `
      <tr>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:left;" dir="ltr">${escapeHtml(r.subjectName)}</td>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:center;">${r.rank ? "#" + escapeHtml(r.rank) : "—"}</td>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:center;">${escapeHtml(r.percentile)}%</td>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:center;font-weight:bold;">${escapeHtml(r.quartile)}</td>
      </tr>
    `).join("");

    el.innerHTML = `
      <div style="border-bottom:2px solid #082f49;padding-bottom:12px;margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:12px;line-height:1.7;">
          <div style="font-weight:900;font-size:14px;">جمهورية العراق — وزارة التعليم العالي والبحث العلمي</div>
          <div style="font-weight:700;">جامعة الكوفة — كلية التخطيط العمراني</div>
          <div>بوابة فحص رصانة المجلات العلمية للباحثين وطلبة الدراسات العليا</div>
        </div>
        <img src="logo.png" alt="Logo" style="width:70px;height:70px;object-fit:contain;">
        <div style="font-size:11px;text-align:left;line-height:1.7;" dir="ltr">
          <div><strong>Report ID:</strong> ${escapeHtml(res.id)}</div>
          <div><strong>Date:</strong> ${escapeHtml(nowStr)}</div>
          <div><strong>Portal:</strong> jor.physplan.com</div>
        </div>
      </div>

      <h2 style="text-align:center;font-size:16px;font-weight:900;margin:0 0 14px 0;">بطاقة فحص رصانة مجلة علمية</h2>

      <div style="border:2px solid #082f49;border-radius:10px;padding:12px 14px;margin-bottom:16px;background:#f8fafc;">
        <div style="font-size:13px;font-weight:900;margin-bottom:4px;">النتيجة النهائية: ${escapeHtml(verdict.badge)}</div>
        <div style="font-size:12px;line-height:1.7;">${escapeHtml(verdict.description)}</div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
        <tbody>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;width:30%;text-align:right;">اسم المجلة</th>
            <td style="border:1px solid #334155;padding:7px;font-weight:bold;">${escapeHtml(title)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">دار النشر / المؤسسة</th>
            <td style="border:1px solid #334155;padding:7px;">${escapeHtml(publisher)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">ISSN / e-ISSN</th>
            <td style="border:1px solid #334155;padding:7px;font-family:monospace;">Print: ${escapeHtml(printIssn)} &nbsp;|&nbsp; Electronic: ${escapeHtml(eIssn)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">حالة التغطية في Scopus</th>
            <td style="border:1px solid #334155;padding:7px;">${sc ? `${escapeHtml(sc.coverageStatusAr)} — ${escapeHtml(sc.coverageYearsAr)}` : ((res.scopusAuthBlocked || res.upstreamUnavailable) ? "تعذر التحقق من سكوباس حالياً (بانتظار إكمال تفعيل ربط الخادم)" : "غير مفهرسة في سكوباس")}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">الربع التصنيفي ومعامل CiteScore</th>
            <td style="border:1px solid #334155;padding:7px;">
              ${sc ? `Quartile: <strong>${escapeHtml(sc.bestQuartile || "—")}</strong> (${sc.bestPercentile !== null ? escapeHtml(sc.bestPercentile) + "%" : "—"}) | CiteScore: ${escapeHtml(sc.citeScore || "—")} | SJR: ${escapeHtml(sc.sjr || "—")} | SNIP: ${escapeHtml(sc.snip || "—")}` : "—"}
            </td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">بوابة المجلات العراقية (IASJ)</th>
            <td style="border:1px solid #334155;padding:7px;">${iasj ? `معتمدة ضمن IASJ (#${escapeHtml(iasj.id)}) — ${escapeHtml(iasj.ar)}` : "ليست ضمن المجلات المحلية العراقية"}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">فحص القوائم المفترسة والمرفوضة</th>
            <td style="border:1px solid #334155;padding:7px;font-weight:bold;">
              ${(res.predatoryJournal?.isPredatory || res.predatoryPublisher?.isPredatory)
                ? "تحذير: تم رصد تطابق في القوائم المفترسة / المرفوضة!"
                : "سليمة — غير مدرجة في أي من القوائم الست (وزارة التعليم العالي + Beall's List + PredatoryJournals)"}
            </td>
          </tr>
        </tbody>
      </table>

      ${ranksRows ? `
        <h3 style="font-size:13px;font-weight:900;margin:0 0 8px 0;">التصنيف حسب التخصصات في سكوباس (Scopus Subject Quartiles):</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #334155;padding:6px 8px;text-align:left;">Subject Area</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:center;">Rank</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:center;">Percentile</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:center;">Quartile</th>
            </tr>
          </thead>
          <tbody>${ranksRows}</tbody>
        </table>
      ` : ""}

      <div style="margin-top:20px;padding-top:10px;border-top:1px dashed #64748b;font-size:10px;color:#475569;text-align:center;">
        صدرت هذه البطاقة إلكترونياً لأغراض الاسترشاد الأكاديمي للباحثين وطلبة الدراسات العليا عبر بوابة jor.physplan.com — جامعة الكوفة / كلية التخطيط العمراني.
      </div>
    `;
  }

  function printVerificationCard() {
    if (!state.lastResult) return;
    window.print();
  }

  async function copyVerificationSummary() {
    if (!state.lastResult) return;
    const res = state.lastResult;
    const v = computeVerdict(res);
    const sc = res.primary;
    const lines = [
      `نتيجة فحص رصانة المجلة — بوابة جامعة الكوفة (jor.physplan.com)`,
      `المجلة / الهدف: ${sc?.title || res.iasjMatch?.journal?.ar || res.query}`,
      `الحكم: ${v.badge}`,
      sc ? `سكوباس: ${sc.coverageStatusAr} | ${sc.coverageYearsAr} | الربع: ${sc.bestQuartile || "—"} | CiteScore: ${sc.citeScore || "—"}` : ((res.scopusAuthBlocked || res.upstreamUnavailable) ? `سكوباس: تعذر التحقق حالياً (بانتظار إكمال تفعيل ربط الخادم)` : `سكوباس: غير مفهرسة`),
      res.iasjMatch ? `المجلات العراقية (IASJ): معتمدة (#${res.iasjMatch.journal.id})` : null,
      `القوائم المفترسة: ${(res.predatoryJournal?.isPredatory || res.predatoryPublisher?.isPredatory) ? "تحذير! مدرجة في القوائم المفترسة" : "سليمة (غير مدرجة)"}`
    ].filter(Boolean).join("\n");

    try {
      await navigator.clipboard.writeText(lines);
      Swal.fire({
        toast: true,
        position: "top-start",
        icon: "success",
        title: "تم نسخ خلاصة الفحص بنجاح",
        showConfirmButton: false,
        timer: 2000
      });
    } catch {
      Swal.fire({ icon: "info", title: "خلاصة الفحص", text: lines, confirmButtonText: "إغلاق" });
    }
  }

  /* ==========================================================================
   * 7. Dynamic Predatory Catalog Sync (Proxied Securely via Cloudflare Worker)
   * ========================================================================== */

  function loadCachedCatalog() {
    try {
      const raw = localStorage.getItem(STORAGE_CATALOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          window.CUSTOM_PREDATORY_ENTRIES = parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  async function syncCatalogFromWorker(silent) {
    if (silent) {
      const lastTs = Number(localStorage.getItem(STORAGE_CATALOG_TS_KEY) || 0);
      if (lastTs && Date.now() - lastTs < CATALOG_CACHE_MS && Array.isArray(window.CUSTOM_PREDATORY_ENTRIES)) {
        return;
      }
    }

    const icon = document.getElementById("sync-catalog-icon");
    if (icon) icon.classList.add("fa-spin");

    try {
      const data = await callWorkerApi({ action: "catalog_updates" });
      if (Array.isArray(data.entries) && data.entries.length > 0) {
        window.CUSTOM_PREDATORY_ENTRIES = data.entries;
        try {
          localStorage.setItem(STORAGE_CATALOG_KEY, JSON.stringify(data.entries));
          localStorage.setItem(STORAGE_CATALOG_TS_KEY, String(Date.now()));
        } catch {
          // LocalStorage quota exceeded — keep in memory
        }
        updateDatasetStats();
        if (!silent) {
          Swal.fire({
            toast: true,
            position: "top-start",
            icon: "success",
            title: `تم تحديث القوائم السحابية (${data.entries.length.toLocaleString("en-US")} سجل)`,
            showConfirmButton: false,
            timer: 3000
          });
        }
      }
    } catch {
      if (!silent) {
        Swal.fire({
          toast: true,
          position: "top-start",
          icon: "warning",
          title: "يتم استخدام القوائم المحلية المدمجة حالياً",
          showConfirmButton: false,
          timer: 2500
        });
      }
    } finally {
      if (icon) icon.classList.remove("fa-spin");
    }
  }

  function updateDatasetStats() {
    const iasjEl = document.getElementById("stat-iasj-total");
    const predEl = document.getElementById("stat-predatory-total");

    const iasjCount = (typeof IASJ_MASTER_JOURNALS !== "undefined" && Array.isArray(IASJ_MASTER_JOURNALS))
      ? IASJ_MASTER_JOURNALS.length
      : 0;
    const basePred = (typeof PREDATORY_MASTER_ENTRIES !== "undefined" && Array.isArray(PREDATORY_MASTER_ENTRIES))
      ? PREDATORY_MASTER_ENTRIES.length
      : 0;
    const extraPred = Array.isArray(window.CUSTOM_PREDATORY_ENTRIES) ? window.CUSTOM_PREDATORY_ENTRIES.length : 0;

    if (iasjEl) iasjEl.textContent = iasjCount.toLocaleString("en-US");
    if (predEl) predEl.textContent = (basePred + extraPred).toLocaleString("en-US");
  }

  /* ==========================================================================
   * 8. Local Researcher History (Device-Only, Zero PII Sent to Server)
   * ========================================================================== */

  function getHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveToHistory(res) {
    try {
      const verdict = computeVerdict(res);
      const item = {
        query: res.query,
        mode: res.mode,
        title: res.primary?.title || res.iasjMatch?.journal?.ar || res.externalMeta?.title || res.query,
        iasjId: res.iasjMatch?.journal?.id || "",
        quartile: res.primary?.bestQuartile || "",
        badge: verdict.badge,
        level: verdict.level,
        time: new Date().toLocaleString("ar-IQ")
      };
      const existing = getHistory().filter(h => !(h.query === item.query && h.mode === item.mode));
      existing.unshift(item);
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(existing.slice(0, MAX_HISTORY_ITEMS)));
      updateHistoryBadge();
    } catch {
      // Ignore storage errors
    }
  }

  function updateHistoryBadge() {
    const badge = document.getElementById("history-count-badge");
    if (!badge) return;
    const count = getHistory().length;
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);
  }

  function renderHistoryModal() {
    const list = document.getElementById("history-modal-list");
    if (!list) return;
    const items = getHistory();
    if (items.length === 0) {
      list.innerHTML = `<div class="p-10 text-center text-xs text-slate-400">لا توجد عمليات فحص محفوظة في سجل هذا الجهاز بعد.</div>`;
      return;
    }

    const colorMap = {
      success: "bg-emerald-100 text-emerald-800 border-emerald-200",
      teal: "bg-teal-100 text-teal-800 border-teal-200",
      danger: "bg-rose-100 text-rose-800 border-rose-200",
      warning: "bg-amber-100 text-amber-800 border-amber-200",
      info: "bg-sky-100 text-sky-800 border-sky-200",
      neutral: "bg-slate-100 text-slate-700 border-slate-200"
    };

    list.innerHTML = items.map((h, idx) => `
      <button type="button" data-history-idx="${idx}" class="w-full text-right p-3.5 rounded-2xl border border-slate-200 hover:border-primary-400 hover:bg-primary-50/40 transition flex items-center justify-between gap-3 cursor-pointer">
        <div class="min-w-0 flex-1">
          <div class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${escapeHtml(h.title)}</div>
          <div class="flex flex-wrap items-center gap-2 mt-1">
            <span class="px-2 py-0.5 rounded-md border text-[10px] font-bold ${colorMap[h.level] || colorMap.neutral}">${escapeHtml(h.badge)}</span>
            <span class="text-[10px] text-slate-400 font-mono">${escapeHtml(h.time)}</span>
          </div>
        </div>
        <i class="fa-solid fa-arrow-left text-slate-400 text-xs shrink-0"></i>
      </button>
    `).join("");
  }

  function replayHistoryItem(idx) {
    const items = getHistory();
    const item = items[idx];
    if (!item) return;
    toggleModal("modal-history", false);
    if (item.iasjId) {
      selectIasjJournalById(item.iasjId, true);
      return;
    }
    clearIasjSelection();
    setQueryInput(item.query);
    executeVerification();
  }

  function clearHistory() {
    localStorage.removeItem(STORAGE_HISTORY_KEY);
    updateHistoryBadge();
    renderHistoryModal();
  }

  function toggleModal(id, show) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("hidden", !show);
  }
})();
