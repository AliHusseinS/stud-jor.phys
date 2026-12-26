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
    remoteSuggestTimer: null,
    remoteSuggestController: null,
    remoteSuggestSeq: 0,
    suggestCache: new Map(),
    predatoryAnimTimers: [],
    predatoryAnimSeq: 0,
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
    if (t === "journal") return "مجلة عالمية";
    if (t === "conferenceproceeding") return "وقائع مؤتمر علمي (Conference Proceeding)";
    if (t === "bookseries") return "سلسلة كتب علمية (Book Series)";
    if (t === "tradejournal") return "دورية مهنية (Trade Journal)";
    return type ? String(type) : "مجلة عالمية";
  }

  function getQuartileStyle(q) {
    const upper = String(q || "").toUpperCase();
    if (upper === "Q1") return { cls: "q-badge-q1", labelAr: "الربع الأول (أعلى 25%)", chipCls: "bg-primary-900 text-white border-primary-900", barCls: "bg-primary-900" };
    if (upper === "Q2") return { cls: "q-badge-q2", labelAr: "الربع الثاني (50% – 74%)", chipCls: "bg-primary-100 text-primary-900 border-primary-200", barCls: "bg-primary-700" };
    if (upper === "Q3") return { cls: "q-badge-q3", labelAr: "الربع الثالث (25% – 49%)", chipCls: "bg-primary-50 text-primary-800 border-primary-200", barCls: "bg-primary-500" };
    if (upper === "Q4") return { cls: "q-badge-q4", labelAr: "الربع الرابع (أقل من 25%)", chipCls: "bg-slate-100 text-slate-700 border-slate-300", barCls: "bg-slate-500" };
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

      const suggestedPick = e.target.closest("[data-pick-suggested-title]");
      if (suggestedPick) {
        const title = suggestedPick.getAttribute("data-pick-suggested-title") || "";
        const issn = suggestedPick.getAttribute("data-pick-suggested-issn") || "";
        pickSuggestedJournal(title, issn);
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
        cancelPendingRemoteSuggestions();
        hideIasjAutocomplete();
      }
    });

    // Escape closes dropdowns & modals
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        cancelPendingRemoteSuggestions();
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

    // Main Input Typing (Live Smart Auto-Detect + Live IASJ Autocomplete)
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

        if (state.autocompleteTimer) clearTimeout(state.autocompleteTimer);
        state.autocompleteTimer = setTimeout(() => {
          renderIasjAutocomplete(trimmed);
        }, 60);

        scheduleRemoteSuggestions(trimmed);
      });

      queryInput.addEventListener("focus", () => {
        const trimmed = queryInput.value.trim();
        if (trimmed.length >= 2 && !state.selectedIasj) {
          renderIasjAutocomplete(trimmed);
          scheduleRemoteSuggestions(trimmed);
        }
      });

      queryInput.addEventListener("keydown", (e) => {
        const dropdown = document.getElementById("iasj-autocomplete-dropdown");
        if (!dropdown || dropdown.classList.contains("hidden")) return;
        const items = Array.from(dropdown.querySelectorAll("[data-pick-iasj-id], [data-pick-suggested-title]"));
        if (items.length === 0) return;

        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const curIdx = items.findIndex(el => el.classList.contains("bg-primary-100"));
          const nextIdx = e.key === "ArrowDown"
            ? (curIdx + 1) % items.length
            : (curIdx <= 0 ? items.length - 1 : curIdx - 1);
          items.forEach((el, idx) => el.classList.toggle("bg-primary-100", idx === nextIdx));
          items[nextIdx].scrollIntoView({ block: "nearest" });
        } else if (e.key === "Enter") {
          const active = items.find(el => el.classList.contains("bg-primary-100"));
          if (active) {
            e.preventDefault();
            if (active.hasAttribute("data-pick-iasj-id")) {
              selectIasjJournalById(active.getAttribute("data-pick-iasj-id"), true);
            } else {
              pickSuggestedJournal(
                active.getAttribute("data-pick-suggested-title") || "",
                active.getAttribute("data-pick-suggested-issn") || ""
              );
            }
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
        cancelPendingRemoteSuggestions();
        setQueryInput("");
        clearIasjSelection();
        updateSmartDetectHint("");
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

  function cancelPendingRemoteSuggestions() {
    if (state.remoteSuggestTimer) {
      clearTimeout(state.remoteSuggestTimer);
      state.remoteSuggestTimer = null;
    }
    if (state.remoteSuggestController) {
      try { state.remoteSuggestController.abort(); } catch {}
      state.remoteSuggestController = null;
    }
    state.remoteSuggestSeq++;
    const spin = document.getElementById("autocomplete-loading");
    if (spin) spin.classList.add("hidden");
  }

  function scheduleRemoteSuggestions(query) {
    cancelPendingRemoteSuggestions();
    if (!query || query.length < 3 || normalizeIssnInput(query) || state.selectedIasj) {
      return;
    }

    const cacheKey = query.toLowerCase();
    if (state.suggestCache.has(cacheKey)) {
      renderIasjAutocomplete(query, state.suggestCache.get(cacheKey), false);
      return;
    }

    const seq = ++state.remoteSuggestSeq;
    state.remoteSuggestTimer = setTimeout(async () => {
      const input = document.getElementById("journal-query-input");
      const current = (input ? input.value : "").trim();
      if (current !== query || state.isLoading || state.selectedIasj) return;

      renderIasjAutocomplete(query, null, true);

      const controller = new AbortController();
      state.remoteSuggestController = controller;
      try {
        const res = await callWorkerApi({ action: "suggest_journals", query }, controller.signal);
        if (seq !== state.remoteSuggestSeq || state.isLoading) return;
        const list = Array.isArray(res?.suggestions) ? res.suggestions : [];
        if (state.suggestCache.size > 60) state.suggestCache.clear();
        state.suggestCache.set(cacheKey, list);
        const stillSame = ((document.getElementById("journal-query-input")?.value) || "").trim() === query;
        if (stillSame && !state.selectedIasj) {
          renderIasjAutocomplete(query, list, false);
        }
      } catch {
        if (seq === state.remoteSuggestSeq) {
          const stillSame = ((document.getElementById("journal-query-input")?.value) || "").trim() === query;
          if (stillSame && !state.selectedIasj) {
            renderIasjAutocomplete(query, [], false);
          }
        }
      } finally {
        if (seq === state.remoteSuggestSeq) {
          const sp = document.getElementById("autocomplete-loading");
          if (sp) sp.classList.add("hidden");
          if (state.remoteSuggestController === controller) {
            state.remoteSuggestController = null;
          }
        }
      }
    }, 200);
  }

  function pickSuggestedJournal(title, issn) {
    clearIasjSelection();
    stopPredatoryAuditAnimation();
    cancelPendingRemoteSuggestions();
    hideIasjAutocomplete();
    setQueryInput(title || issn || "");
    executeVerification({ preferredIssn: issn || "" });
  }

  function renderIasjAutocomplete(query, remoteSuggestionsOverride = null, showLoading = false) {
    const dropdown = document.getElementById("iasj-autocomplete-dropdown");
    const list = document.getElementById("iasj-autocomplete-list");
    const countEl = document.getElementById("iasj-auto-count");
    const spin = document.getElementById("autocomplete-loading");
    if (!dropdown || !list) return;

    if (!query || query.length < 2 || normalizeIssnInput(query)) {
      hideIasjAutocomplete();
      return;
    }

    const iasjMatches = searchIasjLocal(query, 6);
    const cachedRemote = remoteSuggestionsOverride !== null
      ? remoteSuggestionsOverride
      : (state.suggestCache.get(query.toLowerCase()) || []);

    // Deduplicate remote suggestions against already-shown IASJ titles
    const norm = typeof normalizeArabicText === "function" ? normalizeArabicText : (s => String(s || "").trim().toLowerCase());
    const iasjNormSet = new Set();
    for (const j of iasjMatches) {
      iasjNormSet.add(norm(j.ar));
      iasjNormSet.add(norm(String(j.ar || "").split("-")[0]));
      iasjNormSet.add(norm(j.en));
      iasjNormSet.add(norm(String(j.en || "").split("-")[0]));
    }
    const remoteMatches = (Array.isArray(cachedRemote) ? cachedRemote : [])
      .filter(r => r && r.title && !iasjNormSet.has(norm(r.title)))
      .slice(0, 5);

    const totalCount = iasjMatches.length + remoteMatches.length;
    if (totalCount === 0) {
      if (showLoading) {
        if (spin) spin.classList.remove("hidden");
        list.innerHTML = `<div class="px-4 py-3 text-xs text-slate-500 text-center">جاري البحث عن المجلات المقترحة...</div>`;
        dropdown.classList.remove("hidden");
      } else {
        hideIasjAutocomplete();
      }
      return;
    }

    if (spin) spin.classList.toggle("hidden", !showLoading);
    if (countEl) countEl.textContent = `${totalCount} اقتراح`;

    // Show high-similarity global suggestions first (e.g., close title matches), then local IASJ journals
    const topRemote = remoteMatches.filter(r => (Number(r.score) || 0) >= 70);
    const restRemote = remoteMatches.filter(r => (Number(r.score) || 0) < 70);

    const renderRemoteRow = (r) => {
      const bestIssn = Array.isArray(r.issns) && r.issns[0] ? r.issns[0] : "";
      const isArabicTitle = /[\u0600-\u06FF]/.test(r.title);
      return `
        <button type="button"
                data-pick-suggested-title="${escapeHtml(r.title)}"
                data-pick-suggested-issn="${escapeHtml(bestIssn)}"
                class="w-full text-right px-4 py-2.5 hover:bg-primary-50/80 transition flex items-start justify-between gap-3 cursor-pointer">
          <div class="min-w-0 flex-1">
            <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words" dir="${isArabicTitle ? "rtl" : "ltr"}">${escapeHtml(r.title)}</div>
            <div class="text-[11px] text-slate-500 leading-snug break-words mt-0.5 flex flex-wrap items-center gap-1.5">
              ${r.publisher ? `<span>${escapeHtml(r.publisher)}</span>` : ""}
              ${r.publisher && bestIssn ? `<span>•</span>` : ""}
              ${bestIssn ? `<span class="font-mono text-primary-700" dir="ltr">ISSN: ${escapeHtml(bestIssn)}</span>` : ""}
            </div>
          </div>
          <span class="shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold mt-0.5">
            عالمية
          </span>
        </button>
      `;
    };

    const renderIasjRow = (j) => `
      <button type="button" data-pick-iasj-id="${escapeHtml(j.id)}"
              class="w-full text-right px-4 py-2.5 hover:bg-primary-50/80 transition flex items-start justify-between gap-3 cursor-pointer">
        <div class="min-w-0 flex-1">
          <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">${escapeHtml(j.ar)}</div>
          <div class="text-[11px] text-slate-500 leading-snug break-words mt-0.5" dir="ltr">${escapeHtml(j.en)}</div>
        </div>
        <span class="shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg bg-primary-50 text-primary-800 border border-primary-200 text-[10px] font-bold font-mono mt-0.5">
          محلية #${escapeHtml(j.id)}
        </span>
      </button>
    `;

    list.innerHTML = [
      ...topRemote.map(renderRemoteRow),
      ...iasjMatches.map(renderIasjRow),
      ...restRemote.map(renderRemoteRow)
    ].join("");

    dropdown.classList.remove("hidden");
  }

  function hideIasjAutocomplete() {
    const dropdown = document.getElementById("iasj-autocomplete-dropdown");
    if (dropdown) dropdown.classList.add("hidden");
    const spin = document.getElementById("autocomplete-loading");
    if (spin) spin.classList.add("hidden");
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
    stopPredatoryAuditAnimation();
    cancelPendingRemoteSuggestions();
    clearIasjSelection();
    setQueryInput("");
    updateSmartDetectHint("");
    hideIasjAutocomplete();
    document.getElementById("results-dashboard").classList.add("hidden");
    document.getElementById("checking-loader-section").classList.add("hidden");
    document.getElementById("empty-welcome-section").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==========================================================================
   * 4. Core Verification Flow (Cloudflare Worker + IASJ + 6 Predatory Sources)
   * ========================================================================== */

  async function executeVerification(opts = {}) {
    const input = document.getElementById("journal-query-input");
    const rawQuery = (input ? input.value : "").trim();
    const preferredIssn = normalizeIssnInput(opts?.preferredIssn || "");

    if (!rawQuery && !state.selectedIasj && !preferredIssn) {
      Swal.fire({
        icon: "info",
        title: "يرجى إدخال بيانات الفحص",
        text: "أدخل اسم المجلة، رقم ISSN، أو اسم دار النشر للبدء بالفحص.",
        confirmButtonText: "حسناً",
        confirmButtonColor: "#082f49"
      });
      return;
    }

    stopPredatoryAuditAnimation();
    cancelPendingRemoteSuggestions();
    hideIasjAutocomplete();

    // Check if query strictly matches an Iraqi IASJ journal locally
    let localIasjMatch = null;
    if (state.selectedIasj) {
      localIasjMatch = {
        journal: state.selectedIasj,
        matchType: "selected",
        directUrl: `https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(state.selectedIasj.id)}`
      };
    } else if (!normalizeIssnInput(rawQuery) && !preferredIssn) {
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
        iasjTitleEn: localIasjMatch?.journal?.en || "",
        preferredIssn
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
            let detObj = liveIasjDetails;
            if (!detObj) {
              try {
                const det = await callWorkerApi({ action: "iasj_details", id: secondaryIasj.journal.id });
                if (reqSeq !== state.activeRequestSeq) return;
                if (det?.details) detObj = det.details;
              } catch {
                // Non-fatal: still evaluate local IASJ match
              }
            }
            const rPrint = normalizeIssnInput(apiData?.primary?.issn);
            const rElec = normalizeIssnInput(apiData?.primary?.eIssn);
            const resolvedIssns = [...new Set([
              normalizeIssnInput(rawQuery),
              rPrint,
              rElec,
              ...(Array.isArray(apiData?.externalMeta?.issns) ? apiData.externalMeta.issns.map(normalizeIssnInput) : [])
            ].filter(Boolean))];
            const iPrint = normalizeIssnInput(detObj?.printIssn);
            const iElec = normalizeIssnInput(detObj?.eIssn);
            const iasjIssns = [...new Set([iPrint, iElec].filter(Boolean))];
            const hasOverlap = resolvedIssns.some(x => iasjIssns.includes(x));
            const hasConflict = resolvedIssns.length > 0 && iasjIssns.length > 0 && !hasOverlap && (
              iasjIssns.length >= 2
              || resolvedIssns.length >= 2
              || (Boolean(iPrint) && Boolean(rPrint) && iPrint !== rPrint)
              || (Boolean(iElec) && Boolean(rElec) && iElec !== rElec)
            );
            if (!hasConflict) {
              localIasjMatch = secondaryIasj;
              if (detObj) liveIasjDetails = detObj;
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

      const rawMatches = Array.isArray(apiData?.matches) ? apiData.matches : [];
      const rawSuggestions = Array.isArray(apiData?.suggestions) ? apiData.suggestions : [];
      const finalMode = (isRawPublisherHit && !scopusPrimary) ? "publisher" : resolvedMode;
      const didYouMean = (!scopusPrimary && !localIasjMatch && !extMeta && finalMode !== "publisher")
        ? buildDidYouMeanSuggestions(apiData?.query || rawQuery, rawMatches, rawSuggestions)
        : [];

      const verificationResult = {
        id: `CHK-${Date.now().toString(36).toUpperCase()}`,
        checkedAt: apiData?.checkedAt || new Date().toISOString(),
        mode: finalMode,
        query: apiData?.query || rawQuery,
        foundInScopus: Boolean(apiData?.foundInScopus),
        upstreamUnavailable: Boolean(apiData?.upstreamUnavailable),
        scopusAuthBlocked: Boolean(apiData?.scopusAuthBlocked),
        cached: Boolean(apiData?.cached),
        primary: scopusPrimary,
        matches: rawMatches,
        suggestions: rawSuggestions,
        didYouMean,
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

  function buildDidYouMeanSuggestions(query, scopusMatches, externalSuggestions) {
    const items = [];
    const seen = new Set();
    const norm = typeof normalizeArabicText === "function" ? normalizeArabicText : (s => String(s || "").trim().toLowerCase());

    const pushUnique = (item) => {
      const key = norm(item.title);
      if (!key || seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };

    // 1. Close external matches (Crossref / OpenAlex / DOAJ) — e.g. Arabic/international journals with slightly different words
    for (const ext of (Array.isArray(externalSuggestions) ? externalSuggestions : [])) {
      if (!ext || !ext.title) continue;
      pushUnique({
        kind: "external",
        title: ext.title,
        subtitle: ext.publisher || "",
        issn: Array.isArray(ext.issns) && ext.issns[0] ? ext.issns[0] : "",
        badge: "مجلة عالمية",
        quartile: ""
      });
    }

    // 2. Close Scopus matches (when English title wasn't an exact 100% match)
    for (const sc of (Array.isArray(scopusMatches) ? scopusMatches : [])) {
      if (!sc || !sc.title) continue;
      pushUnique({
        kind: "scopus",
        title: sc.title,
        subtitle: sc.publisher || "",
        issn: sc.issn || sc.eIssn || "",
        badge: sc.isCovered ? (sc.bestQuartile ? `Scopus ${sc.bestQuartile}` : "Scopus") : "متوقفة في Scopus",
        quartile: sc.bestQuartile || "",
        isCovered: Boolean(sc.isCovered)
      });
    }

    // 3. Close local Iraqi IASJ journals (when query is not an ISSN)
    if (query && !normalizeIssnInput(query)) {
      const localIasj = searchIasjLocal(query, 5);
      for (const j of localIasj) {
        pushUnique({
          kind: "iasj",
          iasjId: j.id,
          title: j.ar,
          subtitle: j.en || "",
          issn: "",
          badge: `مجلة محلية • IASJ #${j.id}`,
          quartile: ""
        });
      }
    }

    return items.slice(0, 8);
  }

  async function callWorkerApi(bodyObj, signal = null) {
    const fetchOpts = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [CFG.requestHeaderName]: CFG.requestHeaderValue
      },
      body: JSON.stringify(bodyObj)
    };
    if (signal) fetchOpts.signal = signal;
    const res = await fetch(CFG.apiBaseUrl, fetchOpts);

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

    // Priority 1: Predatory / Rejected list match — simple, clean alert without cluttered text
    if (isPredJ || isPredP) {
      return {
        level: "danger",
        badge: "غير معتمدة",
        title: res.mode === "publisher" ? "تنبيه: دار نشر غير معتمدة" : "تنبيه: مجلة غير معتمدة",
        description: "",
        icon: "fa-triangle-exclamation"
      };
    }

    // Priority 2: Publisher Mode
    if (res.mode === "publisher") {
      if (res.publisherSummary && res.publisherSummary.activeCount > 0) {
        return {
          level: "success",
          badge: "دار نشر ضمن تصنيف Scopus",
          title: "",
          description: "",
          icon: "fa-circle-check"
        };
      }
      return {
        level: "neutral",
        badge: "دار نشر",
        title: "",
        description: "",
        icon: "fa-building-columns"
      };
    }

    // Priority 3: Active in Scopus (and optionally also Iraqi IASJ)
    if (sc && sc.isCovered) {
      if (hasIasj) {
        return {
          level: "success",
          badge: "مجلة محلية ضمن تصنيف Scopus",
          title: "",
          description: "",
          icon: "fa-award"
        };
      }
      return {
        level: "success",
        badge: "مجلة عالمية ضمن تصنيف Scopus",
        title: "",
        description: "",
        icon: "fa-circle-check"
      };
    }

    // Priority 4: Discontinued from Scopus
    if (sc && sc.isDiscontinued) {
      return {
        level: "warning",
        badge: hasIasj ? "مجلة محلية — متوقفة في Scopus" : "متوقفة في Scopus",
        title: "",
        description: "",
        icon: "fa-circle-exclamation"
      };
    }

    // Priority 5: Official Local Iraqi Journal (IASJ)
    if (hasIasj) {
      return {
        level: "teal",
        badge: "مجلة محلية",
        title: "",
        description: "",
        icon: "fa-landmark"
      };
    }

    // Priority 6: Scopus API upstream unavailable (with external metadata)
    if (res.scopusAuthBlocked || res.upstreamUnavailable) {
      if (!res.externalMeta) {
        return {
          level: "warning",
          badge: "تنبيه",
          title: "لا توجد معلومات حول هذه المجلة",
          description: "يُنصح بالبحث عبر رقم الـ ISSN لدقة النتائج.",
          hideDisplayTitle: true,
          hidePrint: true,
          icon: "fa-circle-exclamation"
        };
      }
      return {
        level: "info",
        badge: "",
        title: "مجلة عالمية",
        description: "",
        hideDisplayTitle: true,
        icon: "fa-globe"
      };
    }

    // Priority 7: Not found in Scopus and not in IASJ
    if (!res.externalMeta) {
      const hasDidYouMean = Array.isArray(res.didYouMean) && res.didYouMean.length > 0;
      return {
        level: "warning",
        badge: "تنبيه",
        title: hasDidYouMean ? "لم يتم العثور على مجلة مطابقة تماماً لهذا الاسم" : "لا توجد معلومات حول هذه المجلة",
        description: hasDidYouMean
          ? "اختر المجلة المقصودة من الاقتراحات أدناه، أو ابحث عبر رقم الـ ISSN لدقة النتائج."
          : "يُنصح بالبحث عبر رقم الـ ISSN لدقة النتائج.",
        hideDisplayTitle: true,
        hidePrint: true,
        icon: "fa-circle-exclamation"
      };
    }

    return {
      level: "neutral",
      badge: "خارج تصنيف Scopus",
      title: "مجلة عالمية",
      description: "",
      hideDisplayTitle: true,
      icon: "fa-globe"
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

    const detailsGrid = document.getElementById("details-and-predatory-grid");
    if (verdict.hidePrint) {
      if (detailsGrid) detailsGrid.classList.add("hidden");
    } else {
      if (detailsGrid) detailsGrid.classList.remove("hidden");
      renderBiblioDetailsCard(res);
      renderPredatoryAuditCard(res);
    }

    renderIasjResultCard(res);
    renderOtherMatchesCard(res);
    buildPrintableVerificationCard(res, verdict);

    dash.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderVerdictBanner(res, verdict) {
    const card = document.getElementById("verdict-banner-card");
    const palettes = {
      success: "bg-gradient-to-l from-primary-50 via-white to-primary-50/60 border-primary-700 text-primary-900",
      teal: "bg-gradient-to-l from-primary-50 via-white to-primary-50/60 border-primary-700 text-primary-900",
      danger: "bg-gradient-to-l from-slate-100 via-white to-primary-50/40 border-primary-900 text-slate-900",
      warning: "bg-gradient-to-l from-slate-100 via-white to-primary-50/40 border-primary-900 text-slate-900",
      info: "bg-gradient-to-l from-slate-50 via-white to-primary-50/30 border-slate-300 text-slate-900",
      neutral: "bg-gradient-to-l from-slate-50 via-white to-slate-100/70 border-slate-300 text-slate-900"
    };
    const iconBgs = {
      success: "bg-primary-800 text-white shadow-primary-900/25",
      teal: "bg-primary-800 text-white shadow-primary-900/25",
      danger: "bg-primary-900 text-white shadow-primary-900/30",
      warning: "bg-primary-900 text-white shadow-primary-900/30",
      info: "bg-slate-700 text-white shadow-slate-700/20",
      neutral: "bg-slate-700 text-white shadow-slate-700/20"
    };
    const badgeBgs = {
      success: "bg-primary-800 text-white",
      teal: "bg-primary-800 text-white",
      danger: "bg-slate-900 text-white",
      warning: "bg-slate-900 text-white",
      info: "bg-slate-700 text-white",
      neutral: "bg-slate-700 text-white"
    };

    card.className = `rounded-3xl border-2 p-5 sm:p-7 shadow-lg ${palettes[verdict.level] || palettes.neutral}`;

    const displayTitle = res.primary?.title || res.iasjMatch?.journal?.ar || res.externalMeta?.title || res.query;
    const sc = res.primary;
    const qInfo = sc?.bestQuartile ? getQuartileStyle(sc.bestQuartile) : null;

    card.innerHTML = `
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="min-w-0 space-y-1.5">
          ${(verdict.level !== "danger" && (verdict.badge || sc?.bestQuartile)) ? `
            <div class="flex flex-wrap items-center gap-2">
              ${verdict.badge ? `
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${badgeBgs[verdict.level] || badgeBgs.neutral}">
                  ${escapeHtml(verdict.badge)}
                </span>
              ` : ""}
              ${sc?.bestQuartile ? `
                <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black font-mono ${qInfo.cls}">
                  Scopus ${escapeHtml(sc.bestQuartile)}
                </span>
              ` : ""}
            </div>
          ` : ""}
          ${verdict.title
            ? `<h2 class="text-base sm:text-lg font-black leading-snug break-words">${escapeHtml(verdict.title)}</h2>`
            : `<h2 class="text-base sm:text-lg font-black leading-snug break-words">${escapeHtml(displayTitle)}</h2>`
          }
          ${verdict.description ? `<p class="text-xs sm:text-sm opacity-90 leading-relaxed">${escapeHtml(verdict.description)}</p>` : ""}
          ${(verdict.title && !verdict.hideDisplayTitle) ? `<div class="text-xs font-semibold text-slate-600 break-words">${escapeHtml(displayTitle)}</div>` : ""}
        </div>

        ${!verdict.hidePrint ? `
          <div class="flex shrink-0">
            <button type="button" data-action="print-card" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary-900 hover:bg-primary-800 text-white text-xs sm:text-sm font-bold shadow transition active:scale-95 cursor-pointer">
              <i class="fa-solid fa-print text-primary-200"></i>
              <span>طباعة</span>
            </button>
          </div>
        ` : ""}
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
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">عدد المجلات ضمن دار النشر</div>
            <div class="flex-1 flex items-center justify-center py-1">
              <span class="text-sm sm:text-base font-bold text-slate-700 font-mono">${ps.sampleCount}</span>
            </div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">عدد المجلات ضمن دار النشر من الربع الأول</div>
            <div class="flex-1 flex items-center justify-center py-1">
              <span class="text-sm sm:text-base font-bold text-slate-700 font-mono">${ps.quartiles.Q1 || 0}</span>
            </div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">عدد المجلات ضمن دار النشر من الربع الثاني والثالث والرابع</div>
            <div class="flex-1 w-full flex flex-col items-center justify-center">
              <div class="grid grid-cols-3 gap-1.5 w-full">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                  <div class="text-[10px] font-bold text-slate-500">Q2</div>
                  <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${ps.quartiles.Q2 || 0}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                  <div class="text-[10px] font-bold text-slate-500">Q3</div>
                  <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${ps.quartiles.Q3 || 0}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                  <div class="text-[10px] font-bold text-slate-500">Q4</div>
                  <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${ps.quartiles.Q4 || 0}</div>
                </div>
              </div>
            </div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">تغطية سكوباس</div>
            <div class="flex-1 flex flex-col items-center justify-center">
              <div class="text-xs sm:text-sm font-bold text-slate-700">
                ${ps.activeCount > 0 ? "ضمن تصنيف سكوباس" : "تغطية متوقفة"}
              </div>
              <div class="text-[11px] font-semibold text-slate-500 mt-1">
                ${ps.discontinuedCount > 0 ? `متوقفة التغطية: ${ps.discontinuedCount}` : "تغطية مستمرة"}
              </div>
            </div>
          </div>
        `;
        return;
      }

      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    const qInfo = getQuartileStyle(sc.bestQuartile);
    const curYear = new Date().getUTCFullYear();
    const endYrNum = parseInt(sc.coverageEndYear || "", 10);
    let coverageRangeShort = "";
    if (sc.isCovered) {
      if (sc.coverageStartYear && sc.coverageEndYear && !isNaN(endYrNum) && endYrNum >= curYear - 1) {
        coverageRangeShort = `${sc.coverageStartYear} حتى ${sc.coverageEndYear}`;
      } else if (sc.coverageStartYear) {
        coverageRangeShort = `${sc.coverageStartYear} حتى الآن`;
      }
    } else if (sc.coverageStartYear && sc.coverageEndYear) {
      coverageRangeShort = `${sc.coverageStartYear} حتى ${sc.coverageEndYear}`;
    } else {
      coverageRangeShort = sc.coverageYearsAr || "";
    }

    const primaryCsVal = sc.citeScoreTracker || sc.citeScore || "—";
    const primaryCsYear = sc.citeScoreTracker ? sc.citeScoreTrackerYear : sc.citeScoreYear;

    grid.innerHTML = `
      <!-- 1. تقع ضمن الربع -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">تقع ضمن الربع :</div>
        <div class="flex-1 flex items-center justify-center py-1">
          <span class="text-sm sm:text-base font-bold text-slate-700 font-mono">
            ${escapeHtml(sc.bestQuartile || "—")}
          </span>
        </div>
      </div>

      <!-- 2. تغطية سكوباس -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">تغطية سكوباس</div>
        <div class="flex-1 flex flex-col items-center justify-center">
          <div class="text-xs sm:text-sm font-bold text-slate-700">
            ${sc.isCovered ? "ضمن تصنيف سكوباس" : "تغطية متوقفة"}
          </div>
          ${coverageRangeShort ? `<div class="text-[11px] font-semibold text-slate-500 mt-1">${escapeHtml(coverageRangeShort)}</div>` : ""}
        </div>
      </div>

      <!-- 3. معامل التأثير / Cs -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">معامل التأثير / Cs</div>
        <div class="flex-1 flex flex-col items-center justify-center">
          <div class="text-sm sm:text-base font-bold text-slate-700 font-mono" dir="ltr">${escapeHtml(primaryCsVal)}</div>
          ${primaryCsYear ? `<div class="text-[11px] font-semibold text-slate-500 mt-1 font-mono">(${escapeHtml(primaryCsYear)})</div>` : ""}
        </div>
      </div>

      <!-- 4. SJR / SNIP -->
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">SJR / SNIP</div>
        <div class="flex-1 w-full flex flex-col items-center justify-center">
          <div class="grid grid-cols-2 gap-2 w-full">
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
              <div class="text-[10px] font-bold text-slate-500">SJR ${sc.sjrYear ? `(${escapeHtml(sc.sjrYear)})` : ""}</div>
              <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${escapeHtml(sc.sjr || "—")}</div>
            </div>
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
              <div class="text-[10px] font-bold text-slate-500">SNIP ${sc.snipYear ? `(${escapeHtml(sc.snipYear)})` : ""}</div>
              <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${escapeHtml(sc.snip || "—")}</div>
            </div>
          </div>
          ${sc.citationCount ? `<div class="text-[10px] text-slate-500 mt-1.5 font-mono text-center">Citations: ${escapeHtml(formatNumber(sc.citationCount))} • Docs: ${escapeHtml(formatNumber(sc.scholarlyOutput))}</div>` : ""}
        </div>
      </div>
    `;

    // Subject Area Quartiles Breakdown Table
    if (Array.isArray(sc.subjectRankings) && sc.subjectRankings.length > 0) {
      qCard.classList.remove("hidden");
      if (qSub) qSub.textContent = "";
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

  function isLocalIraqiPublisher(name, res) {
    if (res?.iasjMatch) return true;
    const raw = String(name || "").trim();
    if (!raw) return false;
    const lower = raw.toLowerCase();
    if (/\b(iraq|iraqi|baghdad|kufa|basrah|basra|mosul|mustansiriyah|babylon|qadisiyah|anbar|tikrit|karbala|kerbala|diyala|wasit|wassit|misan|muthanna|thi-?qar|kirkuk|duhok|erbil|salahaddin|sulaimani|najaf|nahrain)\b/i.test(lower)) {
      return true;
    }
    if (/(العراق|العراقية|بغداد|الكوفة|البصرة|الموصل|المستنصرية|بابل|القادسية|الانبار|الأنبار|تكريت|كربلاء|ديالى|واسط|ميسان|المثنى|ذي قار|كركوك|دهوك|أربيل|اربيل|صلاح الدين|السليمانية|النجف|النهرين|وزارة التعليم العالي)/.test(raw)) {
      return true;
    }
    if (typeof IASJ_MASTER_JOURNALS !== "undefined" && Array.isArray(IASJ_MASTER_JOURNALS)) {
      const norm = typeof normalizeArabicText === "function" ? normalizeArabicText : (s => String(s || "").trim().toLowerCase());
      const qn = norm(raw);
      if (qn.length >= 4) {
        return IASJ_MASTER_JOURNALS.some(j => {
          const arParts = String(j.ar || "").split(" - ");
          const enParts = String(j.en || "").split(" - ");
          const arInst = arParts.length > 1 ? norm(arParts[arParts.length - 1]) : "";
          const enInst = enParts.length > 1 ? norm(enParts[enParts.length - 1]) : "";
          return (arInst && arInst === qn) || (enInst && enInst === qn);
        });
      }
    }
    return false;
  }

  function renderBiblioDetailsCard(res) {
    const card = document.getElementById("biblio-details-card");
    const sc = res.primary;
    const ext = res.externalMeta;
    const iasjD = res.iasjDetails;
    const isPublisherMode = res.mode === "publisher";
    const pubIsPred = Boolean(res.predatoryPublisher?.isPredatory);

    if (isPublisherMode) {
      const pubName = res.matches?.[0]?.publisher || res.publisherSummary?.query || res.query || "غير متوفر";
      const pubTypeLabel = isLocalIraqiPublisher(pubName, res) ? "محلي" : "عالمي";
      const ps = res.publisherSummary;

      card.innerHTML = `
        <div class="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center">
            <i class="fa-solid fa-id-card"></i>
          </div>
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900">معلومات تفصيلية</h3>
        </div>

        <dl class="divide-y divide-slate-100 text-xs sm:text-sm">
          <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
            <dt class="font-bold text-slate-500 shrink-0">دار النشر :</dt>
            <dd class="font-extrabold sm:text-left break-words flex items-center sm:justify-end gap-2 flex-wrap">
              <span class="text-slate-900">${escapeHtml(pubName)}</span>
              ${pubIsPred
                ? `<span class="px-2 py-0.5 rounded-md bg-rose-600 text-white border border-rose-600 text-[10px] font-extrabold">دار نشر غير معتمد</span>`
                : ""}
            </dd>
          </div>
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500">تصنيف دار النشر :</dt>
            <dd class="font-semibold text-slate-800">${escapeHtml(pubTypeLabel)}</dd>
          </div>
          ${ps ? `
            <div class="py-2.5 flex justify-between gap-2">
              <dt class="font-bold text-slate-500">تغطية سكوباس :</dt>
              <dd class="font-semibold text-slate-800">${ps.activeCount > 0 ? "ضمن تصنيف سكوباس" : "خارج تصنيف سكوباس"}</dd>
            </div>
            <div class="py-2.5 flex justify-between gap-2">
              <dt class="font-bold text-slate-500">عدد المجلات ضمن دار النشر :</dt>
              <dd class="font-mono font-bold text-primary-800">${escapeHtml(ps.sampleCount)}</dd>
            </div>
          ` : ""}
        </dl>
      `;
      return;
    }

    const title = sc?.title || iasjD?.title || ext?.title || res.iasjMatch?.journal?.ar || res.query;
    const publisher = sc?.publisher || ext?.publisher || iasjD?.institution || "غير متوفر";
    const printIssn = sc?.issn || iasjD?.printIssn || ext?.issns?.[0] || "—";
    const eIssn = sc?.eIssn || iasjD?.eIssn || ext?.issns?.[1] || "—";
    const hasResolvedInfo = Boolean(sc || ext || iasjD || res.iasjMatch);
    const typeLabel = sc
      ? translateAggregationType(sc.aggregationType)
      : (res.iasjMatch ? "مجلة محلية" : (hasResolvedInfo ? translateAggregationType(ext?.type) : "غير متوفر"));
    const oaLabel = sc ? (sc.openAccess ? "نعم (Open Access)" : "اشتراك / هجين") : "غير محدد";

    card.innerHTML = `
      <div class="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center">
          <i class="fa-solid fa-id-card"></i>
        </div>
        <h3 class="text-sm sm:text-base font-extrabold text-slate-900">معلومات تفصيلية</h3>
      </div>

      <dl class="divide-y divide-slate-100 text-xs sm:text-sm">
        <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <dt class="font-bold text-slate-500 shrink-0">المجلة :</dt>
          <dd class="font-extrabold text-slate-900 sm:text-left break-words">${escapeHtml(title)}</dd>
        </div>
        <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <dt class="font-bold text-slate-500 shrink-0">دار النشر :</dt>
          <dd class="font-bold sm:text-left break-words flex items-center sm:justify-end gap-2 flex-wrap">
            <span class="${pubIsPred ? "text-slate-900" : "text-slate-800"}">${escapeHtml(publisher)}</span>
            ${publisher !== "غير متوفر" && pubIsPred
              ? `<span class="px-2 py-0.5 rounded-md bg-slate-900 text-white border border-slate-900 text-[10px] font-extrabold">دار نشر غير معتمدة</span>`
              : ""}
          </dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">Print ISSN:</dt>
          <dd class="font-mono font-extrabold text-primary-800" dir="ltr">${escapeHtml(printIssn)}</dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">e-ISSN:</dt>
          <dd class="font-mono font-extrabold text-primary-800" dir="ltr">${escapeHtml(eIssn)}</dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">تصنيف المجلة :</dt>
          <dd class="font-semibold text-slate-800">${escapeHtml(typeLabel)}</dd>
        </div>
        ${sc ? `
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500">هل المجلة <span dir="ltr">Open Access</span> ؟</dt>
            <dd class="font-semibold text-slate-800">${escapeHtml(oaLabel)}</dd>
          </div>
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500" dir="ltr">Source ID</dt>
            <dd class="font-mono font-bold text-slate-700">${escapeHtml(sc.sourceId || "—")}</dd>
          </div>
        ` : ""}
      </dl>
    `;
  }

  function stopPredatoryAuditAnimation() {
    state.predatoryAnimSeq++;
    if (Array.isArray(state.predatoryAnimTimers)) {
      for (const tid of state.predatoryAnimTimers) {
        clearTimeout(tid);
      }
    }
    state.predatoryAnimTimers = [];
  }

  function detectPredatoryDbCategory(hit) {
    if (!hit?.isPredatory) return "";
    const url = String(hit.sourceUrl || "").toLowerCase();
    const name = String(hit.sourceName || "").toLowerCase();
    if (url.includes("rdd.edu.iq") || name.includes("وزارة التعليم العالي")) return "mohesr";
    if (url.includes("beallslist.net") || name.includes("beall") || name.includes("بيل")) return "beall";
    if (url.includes("predatoryjournals.org") || name.includes("predatory")) return "predatory";
    return "predatory";
  }

  function renderPredatoryAuditCard(res) {
    stopPredatoryAuditAnimation();
    const animSeq = state.predatoryAnimSeq;
    const card = document.getElementById("predatory-audit-card");
    if (!card) return;

    const hitJ = res.predatoryJournal;
    const hitP = res.predatoryPublisher;
    const anyHit = Boolean(hitJ?.isPredatory || hitP?.isPredatory);
    const isPublisherMode = res.mode === "publisher";

    const cardTitle = isPublisherMode ? "هل دار النشر معتمد؟" : "هل المجلة معتمدة؟";
    const step1Msg = isPublisherMode ? "يتم التحقق الآن من دار النشر..." : "يتم التحقق الآن من المجلة...";
    const step2Msg = isPublisherMode
      ? "فحص دار النشر ضمن دور النشر المفترسة والمزيفة والتجارية..."
      : "فحص المجلة ضمن المجلات المفترسة والمزيفة والتجارية...";
    const ringFinalSub = isPublisherMode
      ? (anyHit ? "دار نشر غير معتمد" : "دار نشر معتمد")
      : (anyHit ? "" : "المجلة معتمدة");
    const stageFinalClean = isPublisherMode ? "اكتمل الفحص — دار النشر معتمد" : "اكتمل الفحص — المجلة معتمدة";
    const stageFinalFlagged = isPublisherMode ? "دار نشر غير معتمد !" : "مجلة غير معتمدة !";
    const badgeFlaggedLabel = isPublisherMode ? "غير معتمد" : "غير معتمدة";
    const badgeCleanLabel = isPublisherMode ? "سليم 100%" : "سليمة 100%";
    const reasonPrefix = isPublisherMode
      ? "دار النشر غير معتمد وذلك بسبب ظهوره في قاعدة بيانات:"
      : "المجلة غير معتمدة وذلك بسبب ظهورها في قاعدة بيانات:";

    const hitCategories = new Set([
      detectPredatoryDbCategory(hitJ),
      detectPredatoryDbCategory(hitP)
    ].filter(Boolean));

    const detectedDatabases = [];
    const detectedLinks = [];
    for (const hit of [hitJ, hitP]) {
      if (!hit?.isPredatory) continue;
      const cleanName = String(hit.sourceName || "").replace(/\s+/g, " ").trim();
      if (cleanName && !detectedDatabases.includes(cleanName)) {
        detectedDatabases.push(cleanName);
      }
      const isPredatorySource = detectPredatoryDbCategory(hit) === "predatory";
      const safeUrl = sanitizeUrl(hit.sourceUrl);
      if (!isPredatorySource && safeUrl && !detectedLinks.some(l => l.url === safeUrl)) {
        detectedLinks.push({ label: cleanName || "المصدر الرسمي", url: safeUrl });
      }
    }
    const dbNamesText = detectedDatabases.join(" و ");

    const ringRadius = 74;
    const circumference = 2 * Math.PI * ringRadius;

    card.innerHTML = `
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2.5">
          <div id="pred-header-icon" class="w-9 h-9 rounded-xl bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center transition-colors duration-300">
            <i class="fa-solid fa-shield-halved"></i>
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900">${escapeHtml(cardTitle)}</h3>
          </div>
        </div>
        <span id="pred-audit-badge" class="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-primary-50 text-primary-800 border border-primary-200 inline-flex items-center gap-1.5 transition-all duration-300 shrink-0">
          <i class="fa-solid fa-circle-notch fa-spin text-[10px]"></i>
          <span>جاري الفحص...</span>
        </span>
      </div>

      <div class="flex flex-col items-center justify-center py-2 space-y-4">
        <!-- دائرة الفحص التفاعلية -->
        <div class="relative w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center">
          <div id="pred-halo" class="audit-halo-pulse absolute inset-2 rounded-full bg-primary-100/70 blur-md pointer-events-none"></div>
          <svg class="w-full h-full -rotate-90 relative z-10" viewBox="0 0 180 180" aria-hidden="true">
            <defs>
              <linearGradient id="predScanGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#0284c7" />
                <stop offset="100%" stop-color="#082f49" />
              </linearGradient>
            </defs>
            <!-- حلقة مسح دوارة خارجية -->
            <circle id="pred-orbit" cx="90" cy="90" r="84" fill="none" stroke="#bae6fd" stroke-width="2" stroke-dasharray="28 18 10 18" stroke-linecap="round" class="audit-orbit-ring" />
            <!-- المسار الدائري الخلفي -->
            <circle cx="90" cy="90" r="${ringRadius}" fill="#ffffff" stroke="#e2e8f0" stroke-width="10" />
            <!-- قوس التقدم الدائري -->
            <circle id="pred-ring-arc"
                    cx="90" cy="90" r="${ringRadius}"
                    fill="none"
                    stroke="url(#predScanGrad)"
                    stroke-width="10"
                    stroke-linecap="round"
                    stroke-dasharray="${circumference.toFixed(2)}"
                    stroke-dashoffset="${circumference.toFixed(2)}"
                    class="audit-ring-arc" />
          </svg>

          <!-- المعلومات داخل دائرة الفحص -->
          <div class="absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-5">
            <div id="pred-ring-icon-wrap" class="w-9 h-9 rounded-full bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center mb-1.5 transition-all duration-300">
              <i id="pred-ring-icon" class="fa-solid fa-shield-halved text-sm"></i>
            </div>
            <div id="pred-ring-percent" class="text-2xl sm:text-3xl font-black text-primary-900 font-mono leading-none">0%</div>
            <div id="pred-ring-sublabel" class="text-[11px] font-extrabold text-slate-600 mt-1.5 leading-tight">بدء الفحص</div>
          </div>
        </div>

        <!-- نص المرحلة الحالية + شريط التحميل الاحترافي -->
        <div class="w-full space-y-2.5">
          <div id="pred-stage-box" class="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/90 flex items-center justify-center gap-2 text-center transition-all duration-300">
            <i id="pred-stage-dot" class="fa-solid fa-circle-notch fa-spin text-primary-700 text-xs shrink-0"></i>
            <span id="pred-stage-text" class="text-xs sm:text-sm font-bold text-slate-800 audit-step-enter">${escapeHtml(step1Msg)}</span>
          </div>

          <!-- شريط التقدم -->
          <div class="space-y-1.5">
            <div class="w-full h-3 rounded-full bg-slate-100 border border-slate-200 overflow-hidden relative shadow-inner">
              <div id="pred-progress-fill" class="audit-progress-fill h-full rounded-full bg-gradient-to-l from-primary-600 via-primary-800 to-primary-900 relative overflow-hidden" style="width: 4%;">
                <div id="pred-progress-shimmer" class="audit-shimmer absolute inset-0"></div>
              </div>
            </div>

            <!-- مؤشرات القواعد الثلاث -->
            <div class="grid grid-cols-3 gap-1.5 pt-1">
              <div id="pred-pill-mohesr" class="px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[10px] font-bold text-slate-500 flex items-center justify-center gap-1 transition-all duration-300 text-center">
                <i class="fa-regular fa-circle text-[9px] shrink-0"></i>
                <span class="truncate">وزارة التعليم العالي</span>
              </div>
              <div id="pred-pill-beall" class="px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[10px] font-bold text-slate-500 flex items-center justify-center gap-1 transition-all duration-300 text-center">
                <i class="fa-regular fa-circle text-[9px] shrink-0"></i>
                <span class="truncate">Beall's</span>
              </div>
              <div id="pred-pill-predatory" class="px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[10px] font-bold text-slate-500 flex items-center justify-center gap-1 transition-all duration-300 text-center">
                <i class="fa-regular fa-circle text-[9px] shrink-0"></i>
                <span class="truncate">Predatory</span>
              </div>
            </div>
          </div>
        </div>

        <!-- تفاصيل النتيجة النهائية بعد اكتمال الفحص -->
        <div id="pred-final-details" class="hidden w-full"></div>
      </div>
    `;

    const setPillState = (key, mode) => {
      const el = document.getElementById(`pred-pill-${key}`);
      if (!el) return;
      const icon = el.querySelector("i");
      if (mode === "scanning") {
        el.className = "px-2 py-1.5 rounded-xl bg-primary-50 border border-primary-300 text-[10px] font-extrabold text-primary-900 flex items-center justify-center gap-1 transition-all duration-300 text-center shadow-sm";
        if (icon) icon.className = "fa-solid fa-circle-notch fa-spin text-primary-700 text-[9px] shrink-0";
      } else if (mode === "clean") {
        el.className = "px-2 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[10px] font-extrabold text-emerald-800 flex items-center justify-center gap-1 transition-all duration-300 text-center";
        if (icon) icon.className = "fa-solid fa-circle-check text-emerald-600 text-[10px] shrink-0";
      } else if (mode === "flagged") {
        el.className = "px-2 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-[10px] font-extrabold text-rose-800 flex items-center justify-center gap-1 transition-all duration-300 text-center";
        if (icon) icon.className = "fa-solid fa-circle-xmark text-rose-600 text-[10px] shrink-0";
      }
    };

    const setProgress = (pct, ringSublabel, stageMsg) => {
      const arc = document.getElementById("pred-ring-arc");
      const pctEl = document.getElementById("pred-ring-percent");
      const subEl = document.getElementById("pred-ring-sublabel");
      const bar = document.getElementById("pred-progress-fill");
      const msgEl = document.getElementById("pred-stage-text");

      const clamped = Math.max(0, Math.min(100, pct));
      if (arc) arc.style.strokeDashoffset = (circumference * (1 - clamped / 100)).toFixed(2);
      if (pctEl) pctEl.textContent = `${clamped}%`;
      if (subEl && ringSublabel !== undefined) {
        subEl.textContent = ringSublabel;
        subEl.classList.toggle("hidden", !ringSublabel);
      }
      if (bar) bar.style.width = `${clamped}%`;
      if (msgEl && stageMsg) {
        msgEl.classList.remove("audit-step-enter");
        void msgEl.offsetWidth;
        msgEl.textContent = stageMsg;
        msgEl.classList.add("audit-step-enter");
      }
    };

    const steps = [
      { delay: 60, pct: 16, sub: "بدء التحقق", msg: step1Msg },
      { delay: 540, pct: 36, sub: "فحص شامل", msg: step2Msg },
      {
        delay: 1080,
        pct: 58,
        sub: "وزارة التعليم العالي",
        msg: "يتم الفحص في قاعدة بيانات وزارة التعليم العالي...",
        onEnter: () => setPillState("mohesr", "scanning")
      },
      {
        delay: 1620,
        pct: 78,
        sub: "Beall's List",
        msg: "يتم الفحص في قاعدة بيانات Beall's...",
        onEnter: () => {
          setPillState("mohesr", hitCategories.has("mohesr") ? "flagged" : "clean");
          setPillState("beall", "scanning");
        }
      },
      {
        delay: 2140,
        pct: 94,
        sub: "Predatory",
        msg: "يتم الفحص في قاعدة بيانات Predatory...",
        onEnter: () => {
          setPillState("beall", hitCategories.has("beall") ? "flagged" : "clean");
          setPillState("predatory", "scanning");
        }
      },
      {
        delay: 2660,
        pct: 100,
        sub: ringFinalSub,
        msg: anyHit ? stageFinalFlagged : stageFinalClean,
        onEnter: () => {
          setPillState("predatory", hitCategories.has("predatory") ? "flagged" : "clean");

          const arc = document.getElementById("pred-ring-arc");
          const orbit = document.getElementById("pred-orbit");
          const halo = document.getElementById("pred-halo");
          const iconWrap = document.getElementById("pred-ring-icon-wrap");
          const iconEl = document.getElementById("pred-ring-icon");
          const pctEl = document.getElementById("pred-ring-percent");
          const subEl = document.getElementById("pred-ring-sublabel");
          const bar = document.getElementById("pred-progress-fill");
          const shimmer = document.getElementById("pred-progress-shimmer");
          const badge = document.getElementById("pred-audit-badge");
          const headerIcon = document.getElementById("pred-header-icon");
          const stageBox = document.getElementById("pred-stage-box");
          const stageDot = document.getElementById("pred-stage-dot");
          const stageText = document.getElementById("pred-stage-text");
          const finalDetails = document.getElementById("pred-final-details");

          if (orbit) orbit.style.opacity = "0";
          if (shimmer) shimmer.classList.add("hidden");

          if (anyHit) {
            if (arc) arc.setAttribute("stroke", "#dc2626");
            if (halo) {
              halo.classList.remove("audit-halo-pulse", "bg-primary-100/70");
              halo.classList.add("bg-rose-100/80");
            }
            if (iconWrap) iconWrap.className = "w-10 h-10 rounded-full bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mb-1.5 audit-pop-in";
            if (iconEl) iconEl.className = "fa-solid fa-triangle-exclamation text-base";
            if (pctEl) pctEl.className = "text-2xl sm:text-3xl font-black text-rose-700 font-mono leading-none";
            if (subEl) {
              if (ringFinalSub) {
                subEl.textContent = ringFinalSub;
                subEl.className = "text-[11px] font-black text-rose-700 mt-1.5 leading-tight";
              } else {
                subEl.textContent = "";
                subEl.classList.add("hidden");
              }
            }
            if (bar) bar.className = "audit-progress-fill h-full rounded-full bg-gradient-to-l from-rose-500 to-rose-700";
            if (headerIcon) headerIcon.className = "w-9 h-9 rounded-xl bg-rose-600 text-white border border-rose-600 flex items-center justify-center transition-colors duration-300";
            if (badge) {
              badge.className = "px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-rose-600 text-white border border-rose-600 inline-flex items-center gap-1 shrink-0 audit-pop-in";
              badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-[10px]"></i><span>${escapeHtml(badgeFlaggedLabel)}</span>`;
            }
            if (stageBox) stageBox.className = "px-3.5 py-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center gap-2 text-center";
            if (stageDot) stageDot.className = "fa-solid fa-circle-xmark text-rose-600 text-sm shrink-0";
            if (stageText) {
              stageText.className = "text-xs sm:text-sm font-extrabold text-rose-900 audit-step-enter";
              stageText.textContent = stageFinalFlagged;
            }
            if (finalDetails) {
              finalDetails.classList.remove("hidden");
              finalDetails.innerHTML = `
                <div class="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 text-xs text-rose-950 space-y-2 audit-step-enter">
                  <div class="font-bold leading-relaxed">
                    ${escapeHtml(reasonPrefix)}
                    <span class="font-black text-rose-700">${escapeHtml(dbNamesText || "القوائم المفترسة والمرفوضة")}</span>
                  </div>
                  ${hitJ?.isPredatory ? `<div class="text-[11px] text-rose-900">• <strong>المجلة المرصودة:</strong> ${escapeHtml(hitJ.name)}</div>` : ""}
                  ${hitP?.isPredatory ? `<div class="text-[11px] text-rose-900">• <strong>دار النشر المرصودة:</strong> ${escapeHtml(hitP.name)}</div>` : ""}
                  ${detectedLinks.length > 0 ? `
                    <div class="flex flex-wrap gap-2 pt-1">
                      ${detectedLinks.map(l => `
                        <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-bold transition">
                          <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                          <span>التحقق من المصدر الرسمي</span>
                        </a>
                      `).join("")}
                    </div>
                  ` : ""}
                </div>
              `;
            }
          } else {
            if (arc) arc.setAttribute("stroke", "#059669");
            if (halo) {
              halo.classList.remove("audit-halo-pulse", "bg-primary-100/70");
              halo.classList.add("bg-emerald-100/75");
            }
            if (iconWrap) iconWrap.className = "w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mb-1.5 audit-pop-in";
            if (iconEl) iconEl.className = "fa-solid fa-circle-check text-lg";
            if (pctEl) pctEl.className = "text-2xl sm:text-3xl font-black text-emerald-700 font-mono leading-none";
            if (subEl) {
              subEl.textContent = ringFinalSub;
              subEl.className = "text-xs font-black text-emerald-700 mt-1.5 leading-tight";
            }
            if (bar) bar.className = "audit-progress-fill h-full rounded-full bg-gradient-to-l from-emerald-500 to-emerald-700";
            if (headerIcon) headerIcon.className = "w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center transition-colors duration-300";
            if (badge) {
              badge.className = "px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1 shrink-0 audit-pop-in";
              badge.innerHTML = `<i class="fa-solid fa-circle-check text-[10px]"></i><span>${escapeHtml(badgeCleanLabel)}</span>`;
            }
            if (stageBox) stageBox.className = "px-3.5 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2 text-center";
            if (stageDot) stageDot.className = "fa-solid fa-circle-check text-emerald-600 text-sm shrink-0";
            if (stageText) {
              stageText.className = "text-xs sm:text-sm font-extrabold text-emerald-900 audit-step-enter";
              stageText.textContent = stageFinalClean;
            }
            if (finalDetails) {
              finalDetails.classList.remove("hidden");
              finalDetails.innerHTML = `
                <div class="px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 text-center font-semibold audit-step-enter">
                  لم يُرصد أي تطابق في قواعد بيانات وزارة التعليم العالي أو Beall's أو Predatory.
                </div>
              `;
            }
          }
        }
      }
    ];

    for (const step of steps) {
      const tid = setTimeout(() => {
        if (animSeq !== state.predatoryAnimSeq) return;
        setProgress(step.pct, step.sub, step.msg);
        if (typeof step.onEnter === "function") step.onEnter();
      }, step.delay);
      state.predatoryAnimTimers.push(tid);
    }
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
            return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-900 border border-primary-200 text-[11px] font-bold transition">${escapeHtml(item.name)}</a>`;
          }
          return `<span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold">${escapeHtml(item.name)}</span>`;
        }).join("")
      : "";

    card.classList.remove("hidden");
    card.innerHTML = `
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 mb-4 border-b border-primary-100">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl bg-primary-800 text-white flex items-center justify-center text-xl shadow-md shadow-primary-900/20 shrink-0">
            <i class="fa-solid fa-landmark"></i>
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-sm sm:text-base font-extrabold text-primary-900">بطاقة المجلة العراقية المعتمدة (IASJ)</h3>
              <span class="px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-800 border border-primary-200 text-[11px] font-extrabold font-mono">IASJ #${escapeHtml(j.id)}</span>
            </div>
            <p class="text-xs text-slate-600 mt-0.5">بوابة المجلات العلمية الأكاديمية العراقية — وزارة التعليم العالي والبحث العلمي</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <a href="${escapeHtml(directUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-800 hover:bg-primary-900 text-white text-xs font-bold shadow transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
            <span>فتح الصفحة الرسمية في IASJ</span>
          </a>
          ${websiteUrl ? `
            <a href="${escapeHtml(websiteUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-primary-50 text-primary-800 border border-primary-200 text-xs font-bold transition">
              <i class="fa-solid fa-globe text-[10px]"></i>
              <span>موقع المجلة الرسمي</span>
            </a>
          ` : ""}
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div class="p-3 rounded-2xl bg-primary-50/70 border border-primary-200/80">
          <span class="block text-[11px] text-primary-800 font-bold mb-1">الاسم الرسمي بالعربية</span>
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
          <span class="text-lg font-black text-primary-900 font-mono">${live?.issuesCount !== null && live?.issuesCount !== undefined ? escapeHtml(formatNumber(live.issuesCount)) : "متاح عبر البوابة"}</span>
        </div>
      </div>

      ${indexedHtml ? `
        <div class="mt-4 pt-3 border-t border-primary-100 flex flex-wrap items-center gap-2">
          <span class="text-xs font-bold text-slate-600">فهرسة المجلة المعلنة في IASJ:</span>
          ${indexedHtml}
        </div>
      ` : ""}
    `;
  }

  function renderOtherMatchesCard(res) {
    const card = document.getElementById("other-matches-card");
    const list = Array.isArray(res.matches) ? res.matches : [];
    const didYouMean = Array.isArray(res.didYouMean) ? res.didYouMean : [];

    // Hide similar-name table when a specific primary journal match is already identified
    if (res.mode !== "publisher" && (res.primary || res.iasjMatch || res.externalMeta)) {
      card.classList.add("hidden");
      card.innerHTML = "";
      return;
    }

    // "Did you mean?" suggestions view when exact journal name was not found
    if (res.mode !== "publisher" && didYouMean.length > 0) {
      const heading = didYouMean.length === 1
        ? "هل تقصد هذه المجلة؟"
        : `هل تقصد إحدى هذه المجلات؟ (${didYouMean.length} اقتراح)`;

      card.classList.remove("hidden");
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center shrink-0">
              <i class="fa-solid fa-lightbulb"></i>
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-extrabold text-slate-900">${escapeHtml(heading)}</h3>
              <p class="text-[11px] text-slate-500">اضغط على المجلة المقصودة لتعبئتها في شريط البحث وفحصها مباشرة</p>
            </div>
          </div>
        </div>

        <div class="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
          ${didYouMean.map(item => {
            const isArabic = /[\u0600-\u06FF]/.test(item.title);
            const badgeCls = item.kind === "iasj"
              ? "bg-primary-50 text-primary-800 border-primary-200"
              : (item.kind === "scopus" && item.isCovered)
                ? "bg-primary-900 text-white border-primary-900"
                : "bg-slate-100 text-slate-700 border-slate-200";
            const actionAttrs = item.kind === "iasj"
              ? `data-pick-iasj-id="${escapeHtml(item.iasjId)}"`
              : `data-pick-suggested-title="${escapeHtml(item.title)}" data-pick-suggested-issn="${escapeHtml(item.issn || "")}"`;
            return `
              <div class="p-3.5 sm:p-4 hover:bg-primary-50/50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${badgeCls}">
                      ${escapeHtml(item.badge)}
                    </span>
                    ${item.issn ? `<span class="text-[11px] font-mono font-bold text-primary-800" dir="ltr">ISSN: ${escapeHtml(item.issn)}</span>` : ""}
                  </div>
                  <div class="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug break-words" dir="${isArabic ? "rtl" : "ltr"}">
                    ${escapeHtml(item.title)}
                  </div>
                  ${item.subtitle ? `<div class="text-[11px] text-slate-500 break-words" dir="auto">${escapeHtml(item.subtitle)}</div>` : ""}
                </div>
                <button type="button" ${actionAttrs}
                        class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary-800 hover:bg-primary-900 text-white text-xs font-bold shadow-sm transition active:scale-95 cursor-pointer">
                  <i class="fa-solid fa-magnifying-glass text-[10px] text-primary-200"></i>
                  <span>فحص هذه المجلة</span>
                </button>
              </div>
            `;
          }).join("")}
        </div>
      `;
      return;
    }

    const showList = list;
    if (showList.length === 0) {
      card.classList.add("hidden");
      card.innerHTML = "";
      return;
    }

    const heading = res.mode === "publisher"
      ? `المجلات المفهرسة لدار النشر "${res.query}" في سكوباس (${showList.length} مجلة)`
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
                <tr class="hover:bg-primary-50/50 transition">
                  <td class="py-3 px-3.5 font-bold text-slate-900" dir="ltr">${escapeHtml(m.title)}</td>
                  <td class="py-3 px-3 text-slate-600" dir="ltr">${escapeHtml(m.publisher || "—")}</td>
                  <td class="py-3 px-3 text-center font-mono text-primary-800" dir="ltr">${escapeHtml(bestIssn || "—")}</td>
                  <td class="py-3 px-3 text-center">
                    <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${m.isCovered ? "bg-primary-50 text-primary-800 border border-primary-200" : "bg-slate-900 text-white"}">
                      ${m.isCovered ? "مستمرة" : "متوقفة"}
                    </span>
                  </td>
                  <td class="py-3 px-3 text-center font-mono font-bold text-slate-800">${escapeHtml(m.citeScoreTracker || m.citeScore || "—")}</td>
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
    const isPub = res.mode === "publisher";
    const title = isPub ? "—" : (sc?.title || iasj?.ar || res.externalMeta?.title || res.query);
    const publisher = isPub
      ? (res.matches?.[0]?.publisher || res.publisherSummary?.query || res.query || "غير متوفر")
      : (sc?.publisher || res.externalMeta?.publisher || res.iasjDetails?.institution || "غير متوفر");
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
        <div style="font-size:13px;font-weight:900;margin-bottom:4px;">النتيجة النهائية: ${escapeHtml(verdict.badge || verdict.title)}</div>
        ${verdict.description ? `<div style="font-size:12px;line-height:1.7;">${escapeHtml(verdict.description)}</div>` : ""}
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
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">الربع التصنيفي ومعامل التأثير (Cs Tracker)</th>
            <td style="border:1px solid #334155;padding:7px;">
              ${sc ? `Quartile: <strong>${escapeHtml(sc.bestQuartile || "—")}</strong> | Cs Tracker: <strong>${escapeHtml(sc.citeScoreTracker || sc.citeScore || "—")}</strong> | SJR: ${escapeHtml(sc.sjr || "—")} | SNIP: ${escapeHtml(sc.snip || "—")}` : "—"}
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
      success: "bg-primary-50 text-primary-800 border-primary-200",
      teal: "bg-primary-50 text-primary-800 border-primary-200",
      danger: "bg-slate-900 text-white border-slate-900",
      warning: "bg-slate-900 text-white border-slate-900",
      info: "bg-slate-100 text-slate-700 border-slate-200",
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
