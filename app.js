(function(){"use strict";const W=window.UOK_PORTAL_CONFIG||{apiBaseUrl:"https://uok-journal-checker-api.uok-physplan.workers.dev",requestHeaderName:"X-Requested-With",requestHeaderValue:"UOK-Journal-Checker",institutionAr:"جامعة الكوفة - كلية التخطيط العمراني",portalTitleAr:"بوابة فحص رصانة المجلات العلمية"},ie="uok_student_predatory_cache_v1",ne="uok_student_predatory_cache_ts_v1",ge=720*60*1e3,c={mode:"auto",selectedIasj:null,lastResult:null,isLoading:!1,autocompleteTimer:null,remoteSuggestTimer:null,remoteSuggestController:null,remoteSuggestSeq:0,suggestCache:new Map,predatoryAnimTimers:[],predatoryAnimSeq:0,activeRequestSeq:0};function l(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function V(e){const t=String(e||"").trim();if(!t)return"";try{const s=new URL(t);return s.protocol==="https:"||s.protocol==="http:"?s.href:""}catch{return""}}function T(e){const t=String(e||"").toUpperCase().replace(/[^0-9X]/g,"");return/^\d{7}[\dX]$/.test(t)?`${t.slice(0,4)}-${t.slice(4)}`:""}function G(e){if(e==null||e==="")return"-";const t=Number(e);return isNaN(t)?String(e):t.toLocaleString("en-US")}function ae(e){const t=String(e||"").toLowerCase();return t==="journal"?"مجلة عالمية":t==="conferenceproceeding"?"وقائع مؤتمر علمي (Conference Proceeding)":t==="bookseries"?"سلسلة كتب علمية (Book Series)":t==="tradejournal"?"دورية مهنية (Trade Journal)":e?String(e):"مجلة عالمية"}function Y(e){const t=String(e||"").toUpperCase();return t==="Q1"?{cls:"q-badge-q1",labelAr:"الربع الأول (أعلى 25%)",chipCls:"bg-primary-900 text-white border-primary-900",barCls:"bg-primary-900"}:t==="Q2"?{cls:"q-badge-q2",labelAr:"الربع الثاني (50% – 74%)",chipCls:"bg-primary-100 text-primary-900 border-primary-200",barCls:"bg-primary-700"}:t==="Q3"?{cls:"q-badge-q3",labelAr:"الربع الثالث (25% – 49%)",chipCls:"bg-primary-50 text-primary-800 border-primary-200",barCls:"bg-primary-500"}:t==="Q4"?{cls:"q-badge-q4",labelAr:"الربع الرابع (أقل من 25%)",chipCls:"bg-slate-100 text-slate-700 border-slate-300",barCls:"bg-slate-500"}:{cls:"q-badge-none",labelAr:"غير محدد الربع",chipCls:"bg-slate-100 text-slate-600 border-slate-300",barCls:"bg-slate-400"}}document.addEventListener("DOMContentLoaded",()=>{Me(),be(),Ne(),Qe()});function be(){document.addEventListener("click",s=>{const i=s.target.closest("[data-action]");if(i){const d=i.getAttribute("data-action");le(d,i);return}const r=s.target.closest("[data-pick-iasj-id]");if(r){const d=r.getAttribute("data-pick-iasj-id");fe(d,!0);return}const n=s.target.closest("[data-pick-suggested-title]");if(n){const d=n.getAttribute("data-pick-suggested-title")||"",x=n.getAttribute("data-pick-suggested-issn")||"";ue(d,x);return}const o=s.target.closest("[data-inspect-issn], [data-inspect-title]");if(o){const d=o.getAttribute("data-inspect-issn"),x=o.getAttribute("data-inspect-title");U(),J(d||x||""),H();return}const a=s.target.closest("[data-backdrop-close]");if(a&&s.target===a){le(a.getAttribute("data-backdrop-close"),a);return}const p=document.getElementById("search-input-wrapper");p&&!p.contains(s.target)&&(R(),P())}),document.addEventListener("keydown",s=>{s.key==="Escape"&&(R(),P(),te("modal-about",!1),te("modal-hijacked",!1),te("modal-report",!1))});const e=document.getElementById("journal-search-form");e&&e.addEventListener("submit",s=>{s.preventDefault(),H()});const rf=document.getElementById("report-issue-form");rf&&rf.addEventListener("submit",s=>{s.preventDefault(),Xe()});const rs=document.getElementById("report-issue-type");rs&&rs.addEventListener("change",()=>{const ow=document.getElementById("report-other-wrap"),cm=document.getElementById("report-custom-message"),al=document.getElementById("report-modal-alert");al&&al.classList.add("hidden"),ow&&ow.classList.toggle("hidden",rs.value!=="other"),rs.value==="other"&&cm&&cm.focus()});const t=document.getElementById("journal-query-input");t&&(t.addEventListener("input",()=>{const i=t.value.trim(),r=document.getElementById("btn-clear-input");r&&r.classList.toggle("hidden",!i),c.selectedIasj&&i!==c.selectedIasj.ar&&i!==c.selectedIasj.en&&U(),c.autocompleteTimer&&clearTimeout(c.autocompleteTimer),c.autocompleteTimer=setTimeout(()=>{_(i)},60),pe(i)}),t.addEventListener("focus",()=>{const s=t.value.trim();s.length>=2&&!c.selectedIasj&&(_(s),pe(s))}),t.addEventListener("keydown",s=>{const i=document.getElementById("iasj-autocomplete-dropdown");if(!i||i.classList.contains("hidden"))return;const r=Array.from(i.querySelectorAll("[data-pick-iasj-id], [data-pick-suggested-title]"));if(r.length!==0){if(s.key==="ArrowDown"||s.key==="ArrowUp"){s.preventDefault();const n=r.findIndex(a=>a.classList.contains("bg-primary-100")),o=s.key==="ArrowDown"?(n+1)%r.length:n<=0?r.length-1:n-1;r.forEach((a,p)=>a.classList.toggle("bg-primary-100",p===o)),r[o].scrollIntoView({block:"nearest"})}else if(s.key==="Enter"){const n=r.find(o=>o.classList.contains("bg-primary-100"));n&&(s.preventDefault(),n.hasAttribute("data-pick-iasj-id")?fe(n.getAttribute("data-pick-iasj-id"),!0):ue(n.getAttribute("data-pick-suggested-title")||"",n.getAttribute("data-pick-suggested-issn")||""))}}}))}function le(e){switch(e){case"reset-search":ye();break;case"clear-input":R(),J(""),U(),P();break;case"open-about":te("modal-about",!0);break;case"close-about":te("modal-about",!1);break;case"open-hijacked":Ve();break;case"close-hijacked":te("modal-hijacked",!1);break;case"open-report":We();break;case"close-report":te("modal-report",!1);break;case"print-card":Be();break;default:break}}function J(e){const t=document.getElementById("journal-query-input"),s=document.getElementById("btn-clear-input");t&&(t.value=e||""),s&&s.classList.toggle("hidden",!(e||"").trim())}function splitIasjParts(e){const t=String(e||"").trim(),s=t.lastIndexOf(" - ");return s>2?{title:t.slice(0,s).trim(),inst:t.slice(s+3).trim()}:{title:t,inst:""}}function cleanIasjKey(e){const t=typeof normalizeArabicText=="function"?normalizeArabicText:(r=>String(r||"").trim().toLowerCase()),s=t(e);return s.replace(/^the\s+/,"").trim()}function stripParensTitle(e){return String(e||"").replace(/\s*\([^)]*\)/g," ").replace(/\s+/g," ").trim()}function getIasjMatchKeys(e){const t=new Set,s=o=>{const a=cleanIasjKey(o);if(a.length>=4)t.add(a);const p=cleanIasjKey(stripParensTitle(o));if(p.length>=4)t.add(p)},i=splitIasjParts(e.ar),r=splitIasjParts(e.en);return s(e.ar),s(i.title),s(e.en),s(r.title),t}function isDistinctIraqiTitle(e){const t=String(e||"").trim();return/[\u0600-\u06FF]/.test(t)||/\b(iraq|iraqi|baghdad|kufa|basrah|basra|mosul|mustansiriyah|mostansiriyah|babylon|qadisiyah|qadisiya|anbar|tikrit|karbala|kerbala|diyala|wasit|wassit|misan|muthanna|thi[\s\-]?qar|kirkuk|duhok|dohuk|erbil|salahaddin|sulaimani|najaf|nahrain|rafidain|rafidayn|furat|dijlah|khwarizmi|kindy|samarra|fallujah|shatrah|sumer|hamdaniya|mustaqbal|kitab|turath|farabi|esraa|mansour|nisour|mawrid|alustath|albahith|alkadhim|alkadhum|almustafa|alrafidain|altoosi|alturath|auiq|dirasat|hawlyat|hammurabi|ishraqat)\b/i.test(t)||/\bal-[a-z]{3,}/i.test(t)||t.includes(" - ")}function findIasjByIssns(e){if(!Array.isArray(e)||e.length===0||typeof IASJ_MASTER_JOURNALS>"u"||!Array.isArray(IASJ_MASTER_JOURNALS))return null;const t=new Set(e.map(T).filter(Boolean));if(t.size===0)return null;const s=IASJ_MASTER_JOURNALS.find(i=>{const r=T(i.pi),n=T(i.ei);return r&&t.has(r)||n&&t.has(n)});return s?{journal:s,matchType:"issn",directUrl:`https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(s.id)}`}:null}function hasInstOverlap(e,t){const s=r=>String(r||"").toLowerCase().replace(/mustansiriyah|mostansiriyah/g,"mustansiriya").replace(/kerbala/g,"karbala").replace(/wassit/g,"wasit").replace(/basrah/g,"basra").replace(/dohuk/g,"duhok").replace(/qadisiyah/g,"qadisiya").replace(/[^a-z0-9\u0600-\u06FF\s]/g," ").split(/\s+/).filter(n=>n.length>=3&&!["university","college","faculty","the","for","and","iraq","iraqi","ministry","center","centre","society","association","institute","journal","of"].includes(n)),i=new Set(s(e));if(i.size===0)return!1;return s(t).some(r=>i.has(r))}function oe(e,t={}){if(typeof IASJ_MASTER_JOURNALS>"u"||!Array.isArray(IASJ_MASTER_JOURNALS))return null;const s=Array.isArray(t?.issns)?t.issns.map(T).filter(Boolean):[];if(s.length>0){const a=findIasjByIssns(s);if(a)return a}if(!e||typeof e!="string")return null;const i=cleanIasjKey(e),r=cleanIasjKey(stripParensTitle(e));if((!i||i.length<4)&&(!r||r.length<4))return null;const n=IASJ_MASTER_JOURNALS.filter(a=>{const p=getIasjMatchKeys(a);return i.length>=4&&p.has(i)||r.length>=4&&p.has(r)});if(n.length===0)return null;const o=String(t?.publisher||"").trim(),u=n.filter(a=>{if(s.length===0)return!0;const p=[T(a.pi),T(a.ei)].filter(Boolean);return p.length===0||p.some(d=>s.includes(d))});if(u.length===0)return null;if(o&&!$e(o)){const a=u.find(p=>{const d=[T(p.pi),T(p.ei)].filter(Boolean);return d.length>0&&d.some(x=>s.includes(x))});return a?{journal:a,matchType:"issn",directUrl:`https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(a.id)}`}:null}if(t?.preFetch){if(u.length>1)return null;if(!isDistinctIraqiTitle(e))return null}let C=u[0];if(u.length>1&&o){const a=u.find(p=>hasInstOverlap(splitIasjParts(p.en).inst+" "+splitIasjParts(p.ar).inst,o));if(a)C=a;else return null}else if(u.length>1)return null;return{journal:C,matchType:"exact",directUrl:`https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(C.id)}`}}function isMajorLegitPublisher(e){const t=String(e||"").trim();return!!t&&!/\bhindawi\b/i.test(t)&&/\b(elsevier|springer|nature|wiley|john wiley|ieee|institute of electrical|institution of engineering and technology|american association for the advancement of science|aaas|oxford university press|cambridge university press|taylor\s*(?:&|and)\s*francis|american chemical society|royal society of chemistry|sage publications|iop publishing|bmj|cell press|aip publishing|american physical society|association for computing machinery|acm|siam|wolters kluwer|lippincott|de gruyter|brill|emerald|karger|thieme|annual reviews|plos|public library of science)\b/i.test(t)}function isSafeSingleWordHomonym(e,t,s){if(!e?.isPredatory||e.isAdminAdded||!t?.isCovered||ee(e)==="mohesr"||!isMajorLegitPublisher(s))return!1;const i=typeof normalizePredatoryText=="function"?normalizePredatoryText(e.name):String(e.name||"").trim().toLowerCase();if(!i)return!1;if(!i.includes(" "))return!0;const r=new Set(["the","of","and","in","on","for","journal","journals","international","science","sciences","engineering","medicine","medical","chemistry","physics","biology","mathematics","research","studies","review","reviews","letters","education","management","economics","health","applied","general","clinical","materials","energy","water","computer","computers","technology"]);const n=i.split(" ").filter(Boolean);return n.length<=4&&n.every(o=>r.has(o))}function K(e){let t=String(e||"");return(t.length>=5&&t.startsWith("ال")||t.length>=5&&t.startsWith("لل"))&&(t=t.slice(2)),t}function he(e,t){if(e===t)return!0;const s=e.length,i=t.length;if(Math.abs(s-i)>1||s<4||i<4)return!1;let r=0,n=0,o=0;for(;r<s&&n<i;)if(e[r]===t[n])r++,n++;else{if(++o>1)return!1;s>i?r++:(i>s||r++,n++)}return(r<s||n<i)&&o++,o<=1}function de(e,t){if(!e||!t||e.length<3||t.length<3)return 0;const s=new Map;for(let r=0;r<e.length-1;r++){const n=e.slice(r,r+2);s.set(n,(s.get(n)||0)+1)}let i=0;for(let r=0;r<t.length-1;r++){const n=t.slice(r,r+2),o=s.get(n)||0;o>0&&(i++,s.set(n,o-1))}return 2*i/(e.length-1+(t.length-1))}const Q=new Set(["مجله","جامعه","كليه","علوم","للعلوم","العلوم","العلميه","علميه","دراسات","بحوث","ابحاث","العراقيه","العراق","دوريه","في","من","على","عن","الي","مع","و","journal","journals","of","the","and","for","in","on","to","international","science","sciences","scientific","research","researches","studies","review","reviews","university","college","applied","academic","academy","medical","engineering"]);function ce(e,t){if(typeof IASJ_MASTER_JOURNALS>"u"||!Array.isArray(IASJ_MASTER_JOURNALS))return[];const s=String(e||"").trim();if(!s||s.length<2)return[];const i=typeof normalizeArabicText=="function"?normalizeArabicText:(d=>String(d||"").trim().toLowerCase()),r=i(s);if(!r)return[];const n=/[\u0600-\u06FF]/.test(s),o=r.split(" ").filter(d=>d.length>=2),a=o.filter(d=>!Q.has(d)&&!Q.has(K(d)));if(!n&&a.length===0&&o.length<3)return[];const p=[];for(const d of IASJ_MASTER_JOURNALS){const x=i(d.ar),v=i(d.en),m=i(splitIasjParts(d.ar).title),w=i(splitIasjParts(d.en).title);let f=0;if(String(d.id)===r)f=100;else if(x===r||v===r||m===r||w===r)f=98;else if(m.startsWith(r)||w.startsWith(r)||x.startsWith(r)||v.startsWith(r))f=88;else if((n&&r.length>=2||!n&&r.length>=4)&&(m.includes(r)||w.includes(r)||x.includes(r)||v.includes(r)))f=m.includes(r)||w.includes(r)?78:70;else if(o.length>0){const S=(x+" "+v).split(" ").filter(Boolean),u=S.map(K);let C=0,k=0;for(const B of o){const M=K(B),h=!Q.has(B)&&!Q.has(M);let b=!1;for(let g=0;g<S.length;g++){const y=S[g],j=u[g];if(y===B||j===M){b=!0;break}if(M.length>=3&&(y.startsWith(B)||j.startsWith(M))){b=!0;break}if(M.length>=4&&he(M,j)){b=!0;break}}b&&(C++,h&&k++)}const A=C/o.length,E=a.length>0?k/a.length:0;if(n?C===o.length?f=68:a.length>0&&k>=1&&(E>=.5||A>=.5)?f=Math.round(42+E*22+A*8):a.length===0&&A>=.65&&(f=Math.round(35+A*20)):C===o.length&&k>=1?f=68:a.length>=1&&k===a.length&&A>=.6?f=Math.round(48+A*18):o.length===1&&k===1&&r.length>=4&&(f=56),f===0&&n&&r.length>=5){const B=Math.max(de(r,m),de(r,x)*.9);B>=.52&&(f=Math.round(B*65))}}f>=38&&p.push({journal:d,score:f})}return p.sort((d,x)=>x.score-d.score),p.slice(0,t||8).map(d=>d.journal)}function R(){if(c.remoteSuggestTimer&&(clearTimeout(c.remoteSuggestTimer),c.remoteSuggestTimer=null),c.remoteSuggestController){try{c.remoteSuggestController.abort()}catch{}c.remoteSuggestController=null}c.remoteSuggestSeq++;const e=document.getElementById("autocomplete-loading");e&&e.classList.add("hidden")}function pe(e){if(R(),!e||e.length<3||T(e)||c.selectedIasj)return;const t=e.toLowerCase();if(c.suggestCache.has(t)){_(e,c.suggestCache.get(t),!1);return}const s=++c.remoteSuggestSeq;c.remoteSuggestTimer=setTimeout(async()=>{const i=document.getElementById("journal-query-input");if((i?i.value:"").trim()!==e||c.isLoading||c.selectedIasj)return;_(e,null,!0);const n=new AbortController;c.remoteSuggestController=n;try{const o=await z({action:"suggest_journals",query:e},n.signal);if(s!==c.remoteSuggestSeq||c.isLoading)return;const a=Array.isArray(o?.suggestions)?o.suggestions:[];c.suggestCache.size>60&&c.suggestCache.clear(),c.suggestCache.set(t,a),(document.getElementById("journal-query-input")?.value||"").trim()===e&&!c.selectedIasj&&_(e,a,!1)}catch{s===c.remoteSuggestSeq&&(document.getElementById("journal-query-input")?.value||"").trim()===e&&!c.selectedIasj&&_(e,[],!1)}finally{if(s===c.remoteSuggestSeq){const o=document.getElementById("autocomplete-loading");o&&o.classList.add("hidden"),c.remoteSuggestController===n&&(c.remoteSuggestController=null)}}},200)}function ue(e,t){U(),F(),R(),P(),J(e||t||""),H({preferredIssn:t||""})}function _(e,t=null,s=!1){const i=document.getElementById("iasj-autocomplete-dropdown"),r=document.getElementById("iasj-autocomplete-list"),n=document.getElementById("autocomplete-loading");if(!i||!r)return;if(!e||e.length<2||T(e)){P();return}const o=ce(e,6),a=t!==null?t:c.suggestCache.get(e.toLowerCase())||[],p=typeof normalizeArabicText=="function"?normalizeArabicText:(u=>String(u||"").trim().toLowerCase()),d=new Set,dIssn=new Set;for(const u of o){d.add(p(u.ar)),d.add(p(splitIasjParts(u.ar).title)),d.add(p(u.en)),d.add(p(splitIasjParts(u.en).title));const pi=T(u.pi),ei=T(u.ei);pi&&dIssn.add(pi),ei&&dIssn.add(ei)}const x=(Array.isArray(a)?a:[]).filter(u=>{if(!u||!u.title||d.has(p(u.title)))return!1;const uIssns=Array.isArray(u.issns)?u.issns.map(T).filter(Boolean):[];return!(uIssns.length>0&&uIssns.some(code=>dIssn.has(code)))}).slice(0,5);if(o.length+x.length===0){s?(n&&n.classList.remove("hidden"),r.innerHTML='<div class="px-4 py-3 text-xs text-slate-500 text-center">جاري البحث عن المجلات المقترحة...</div>',i.classList.remove("hidden")):P();return}n&&n.classList.toggle("hidden",!s);const m=x.filter(u=>(Number(u.score)||0)>=70),w=x.filter(u=>(Number(u.score)||0)<70),f=u=>{const C=Array.isArray(u.issns)&&u.issns[0]?u.issns[0]:"",k=/[\u0600-\u06FF]/.test(u.title);return`
        <button type="button"
                data-pick-suggested-title="${l(u.title)}"
                data-pick-suggested-issn="${l(C)}"
                class="w-full text-right px-4 py-2.5 hover:bg-primary-50/80 transition flex items-start justify-between gap-3 cursor-pointer">
          <div class="min-w-0 flex-1">
            <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words" dir="${k?"rtl":"ltr"}">${l(u.title)}</div>
            <div class="text-[11px] text-slate-500 leading-snug break-words mt-0.5 flex flex-wrap items-center gap-1.5">
              ${u.publisher?`<span>${l(u.publisher)}</span>`:""}
              ${u.publisher&&C?"<span>•</span>":""}
              ${C?`<span class="font-mono text-primary-700" dir="ltr">ISSN: ${l(C)}</span>`:""}
            </div>
          </div>
          <span class="shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold mt-0.5">
            عالمية
          </span>
        </button>
      `},S=u=>`
      <button type="button" data-pick-iasj-id="${l(u.id)}"
              class="w-full text-right px-4 py-2.5 hover:bg-primary-50/80 transition flex items-start justify-between gap-3 cursor-pointer">
        <div class="min-w-0 flex-1">
          <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">${l(u.ar)}</div>
          <div class="text-[11px] text-slate-500 leading-snug break-words mt-0.5" dir="ltr">${l(u.en)}</div>
        </div>
        <span class="shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg bg-primary-50 text-primary-800 border border-primary-200 text-[10px] font-bold font-mono mt-0.5">
          محلية #${l(u.id)}
        </span>
      </button>
    `;r.innerHTML=[...m.map(f),...o.map(S),...w.map(f)].join(""),i.classList.remove("hidden")}function P(){const e=document.getElementById("iasj-autocomplete-dropdown");e&&e.classList.add("hidden");const t=document.getElementById("autocomplete-loading");t&&t.classList.add("hidden")}function fe(e,t){if(typeof IASJ_MASTER_JOURNALS>"u")return;const s=IASJ_MASTER_JOURNALS.find(i=>String(i.id)===String(e));s&&(c.selectedIasj=s,J(s.ar),P(),t&&H())}function U(){c.selectedIasj=null}function ye(){F(),R(),U(),J(""),P(),document.getElementById("results-dashboard").classList.add("hidden"),document.getElementById("checking-loader-section").classList.add("hidden"),document.getElementById("empty-welcome-section").classList.remove("hidden"),window.scrollTo({top:0,behavior:"smooth"})}async function H(e={}){const t=document.getElementById("journal-query-input"),s=(t?t.value:"").trim(),i=T(e?.preferredIssn||"");if(!s&&!c.selectedIasj&&!i){Swal.fire({icon:"info",text:"أدخل اسم المجلة، او رقم ISSN، أو اسم دار النشر للبدء بالفحص.",confirmButtonText:"حسناً",confirmButtonColor:"#082f49"});return}F(),R(),P();let r=null;if(c.selectedIasj){r={journal:c.selectedIasj,matchType:"selected",directUrl:`https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(c.selectedIasj.id)}`}}else{const qIssns=[T(s),i].filter(Boolean);r=qIssns.length>0?findIasjByIssns(qIssns):oe(s,{preFetch:!0})}const n=++c.activeRequestSeq;Z(!0);try{const o={action:"check_journal",mode:"auto",query:s,iasjId:r?.journal?.id||"",iasjTitleEn:r?.journal?.en||"",preferredIssn:i||r?.journal?.pi||r?.journal?.ei||""},a=await z(o);if(n!==c.activeRequestSeq)return;if(a?.overrides){Ze(a.overrides);if(r&&typeof IASJ_MASTER_JOURNALS<"u"&&Array.isArray(IASJ_MASTER_JOURNALS)){const q2=IASJ_MASTER_JOURNALS.some(b=>String(b.id)===String(r.journal?.id));q2||(r=null)}if(!r){const qIssns=[T(s),i].filter(Boolean);r=qIssns.length>0?findIasjByIssns(qIssns):oe(s,{preFetch:!0})}}let p=r?a?.iasjDetails||null:null;if(!r){const resIssns=[...new Set([T(s),i,T(a?.primary?.issn),T(a?.primary?.eIssn),...Array.isArray(a?.externalMeta?.issns)?a.externalMeta.issns.map(T):[]].filter(Boolean))],resPub=a?.primary?.publisher||a?.externalMeta?.publisher||"",resTitle=a?.primary?.title||a?.externalMeta?.title||s,b=findIasjByIssns(resIssns)||oe(resTitle,{issns:resIssns,publisher:resPub})||oe(s,{issns:resIssns,publisher:resPub});if(b){let g=p;if(!g)try{const N=await z({action:"iasj_details",id:b.journal.id});if(n!==c.activeRequestSeq)return;N?.details&&(g=N.details)}catch{}const I=T(g?.printIssn||b.journal?.pi),$=T(g?.eIssn||b.journal?.ei),q=[...new Set([I,$].filter(Boolean))],D=resIssns.some(N=>q.includes(N)),y=T(a?.primary?.issn),j=T(a?.primary?.eIssn);resIssns.length>0&&q.length>0&&!D&&(q.length>=2||resIssns.length>=2||I&&y&&I!==y||$&&j&&$!==j)||(r=b,g&&(p=g))}}else if(r&&!p){try{const N=await z({action:"iasj_details",id:r.journal.id});if(n!==c.activeRequestSeq)return;N?.details&&(p=N.details)}catch{}}const d=a?.primary||null,x=a?.externalMeta||null,v=a?.mode||"title",m=d?.title||x?.title||r?.journal?.en||s,w=v==="publisher"?a?.matches?.[0]?.publisher||a?.publisherSummary?.query||s:d?.publisher||x?.publisher||p?.institution||"",O=!!(r||typeof isExemptPredatoryEntry=="function"&&(isExemptPredatoryEntry(s)||v!=="publisher"&&m&&isExemptPredatoryEntry(m)||w&&isExemptPredatoryEntry(w)||d?.issn&&isExemptPredatoryEntry(d.issn)||d?.eIssn&&isExemptPredatoryEntry(d.eIssn)||Array.isArray(x?.issns)&&x.issns.some(code=>isExemptPredatoryEntry(code)))),fRaw=O?null:X([s]),f=fRaw&&isSafeSingleWordHomonym(fRaw,d,w)?null:fRaw,S=!!(f?.isPredatory&&ve(f)),uRaw=O?null:!S&&f?f:X([v==="publisher"?"":m,r?.journal?.en||""]),u=uRaw&&isSafeSingleWordHomonym(uRaw,d,w)?null:uRaw,C=O?null:S?f:X([v==="publisher"?s:"",w]),k=Array.isArray(a?.matches)?a.matches:[],A=Array.isArray(a?.suggestions)?a.suggestions:[],E=S&&!d?"publisher":v,B=!d&&!r&&!x&&E!=="publisher"?we(a?.query||s,k,A):[],H_matches=!r&&E!=="publisher"&&(d||x||u||C)&&typeof window.findHijackedJournalMatches=="function"?window.findHijackedJournalMatches({titles:[s,d?.title||"",x?.title||""],issns:[T(s),d?.issn||"",d?.eIssn||"",...Array.isArray(x?.issns)?x.issns:[]]}):[],M={id:`CHK-${Date.now().toString(36).toUpperCase()}`,checkedAt:a?.checkedAt||new Date().toISOString(),mode:E,query:a?.query||s,foundInScopus:!!a?.foundInScopus,upstreamUnavailable:!!a?.upstreamUnavailable,scopusAuthBlocked:!!a?.scopusAuthBlocked,cached:!!a?.cached,primary:d,matches:k,suggestions:A,didYouMean:B,externalMeta:x,publisherSummary:a?.publisherSummary||null,iasjMatch:r,iasjDetails:p,predatoryJournal:u,predatoryPublisher:C,hijackedMatches:H_matches};c.lastResult=M,je(M)}catch(o){if(n!==c.activeRequestSeq)return;Swal.fire({icon:"error",title:"تعذر إتمام الفحص",text:o?.message||"حدث خطأ أثناء الاتصال . يرجى المحاولة مرة أخرى.",confirmButtonText:"حسناً",confirmButtonColor:"#082f49"}),Z(!1)}}function ve(e){const t=String(e?.sourceUrl||"").toLowerCase(),s=String(e?.sourceName||"").toLowerCase();return t.includes("/publishers")||t.includes("dis_pub.php")||t.includes("beallslist.net")&&!t.includes("standalone")||s.includes("دور النشر")||s.includes("predatory publishers")}function X(e){if(typeof checkPredatoryStatus!="function")return null;for(const t of e){const s=String(t||"").trim();if(s.length<3)continue;const i=checkPredatoryStatus(s);if(i&&i.isPredatory)return i}return null}function we(e,t,s){const i=[],r=new Set,n=typeof normalizeArabicText=="function"?normalizeArabicText:(a=>String(a||"").trim().toLowerCase()),o=a=>{const p=n(a.title);!p||r.has(p)||(r.add(p),i.push(a))};for(const a of Array.isArray(s)?s:[])!a||!a.title||o({kind:"external",title:a.title,subtitle:a.publisher||"",issn:Array.isArray(a.issns)&&a.issns[0]?a.issns[0]:"",badge:"مجلة عالمية",quartile:""});for(const a of Array.isArray(t)?t:[])!a||!a.title||o({kind:"scopus",title:a.title,subtitle:a.publisher||"",issn:a.issn||a.eIssn||"",badge:a.isCovered?a.bestQuartile?`Scopus ${a.bestQuartile}`:"Scopus":"متوقفة في Scopus",quartile:a.bestQuartile||"",isCovered:!!a.isCovered});if(e&&!T(e)){const a=ce(e,5);for(const p of a)o({kind:"iasj",iasjId:p.id,title:p.ar,subtitle:p.en||"",issn:"",badge:`مجلة محلية • IASJ #${p.id}`,quartile:""})}return i.slice(0,8)}async function z(e,t=null){const s={method:"POST",headers:{"Content-Type":"application/json",[W.requestHeaderName]:W.requestHeaderValue},body:JSON.stringify(e)};t&&(s.signal=t);const i=await fetch(W.apiBaseUrl,s);let r=null;try{r=await i.json()}catch{r=null}if(!i.ok||!r||r.ok===!1)throw new Error(r?.error||`server error (HTTP ${i.status})`);return r}function Z(e){c.isLoading=e;const t=document.getElementById("checking-loader-section"),s=document.getElementById("empty-welcome-section"),i=document.getElementById("results-dashboard"),r=document.getElementById("btn-run-check");e?(s.classList.add("hidden"),i.classList.add("hidden"),t.classList.remove("hidden"),r&&(r.disabled=!0)):(t.classList.add("hidden"),r&&(r.disabled=!1))}function Se(e){const t=!!e.predatoryJournal?.isPredatory,s=!!e.predatoryPublisher?.isPredatory,i=e.primary,r=!!e.iasjMatch;if(t||s)return{level:"danger",badge:"غير معتمدة",title:e.mode==="publisher"?"تنبيه: دار نشر غير معتمدة":"تنبيه: مجلة غير معتمدة",description:"",icon:"fa-triangle-exclamation"};if(e.mode==="publisher")return e.publisherSummary&&e.publisherSummary.activeCount>0?{level:"success",badge:"دار نشر ضمن تصنيف Scopus",title:"",description:"",icon:"fa-circle-check"}:{level:"neutral",badge:"دار نشر",title:"",description:"",icon:"fa-building-columns"};if(i&&i.isCovered)return r?{level:"success",badge:"مجلة محلية ضمن تصنيف Scopus",title:"",description:"",icon:"fa-award"}:{level:"success",badge:"مجلة عالمية ضمن تصنيف Scopus",title:"",description:"",icon:"fa-circle-check"};if(i&&i.isDiscontinued)return{level:"warning",badge:r?"مجلة محلية - متوقفة في Scopus":"متوقفة في Scopus",title:"",description:"",icon:"fa-circle-exclamation"};if(r)return{level:"teal",badge:"مجلة محلية",title:"",description:"",icon:"fa-landmark"};if(e.scopusAuthBlocked||e.upstreamUnavailable)return e.externalMeta?{level:"info",badge:"",title:"مجلة عالمية",description:"",hideDisplayTitle:!0,icon:"fa-globe"}:{level:"warning",badge:"تنبيه",title:"لا توجد معلومات حول هذه المجلة",description:"يُنصح بالبحث عبر رقم الـ ISSN لدقة النتائج.",hideDisplayTitle:!0,hidePrint:!0,icon:"fa-circle-exclamation"};if(!e.externalMeta){const n=Array.isArray(e.didYouMean)&&e.didYouMean.length>0;return{level:"warning",badge:"تنبيه",title:n?"لم يتم العثور على مجلة مطابقة تماماً لهذا الاسم":"لا توجد معلومات حول هذه المجلة",description:n?"اختر المجلة المقصودة من الاقتراحات أدناه، أو ابحث عبر رقم الـ ISSN لدقة النتائج.":"يُنصح بالبحث عبر رقم الـ ISSN لدقة النتائج.",hideDisplayTitle:!0,hidePrint:!0,icon:"fa-circle-exclamation"}}return{level:"neutral",badge:"خارج تصنيف Scopus",title:"مجلة عالمية",description:"",hideDisplayTitle:!0,icon:"fa-globe"}}function je(e){Z(!1),document.getElementById("empty-welcome-section").classList.add("hidden");const t=document.getElementById("results-dashboard");t.classList.remove("hidden");const s=Se(e);ke(e,s),Ie(e);const i=document.getElementById("details-and-predatory-grid");s.hidePrint?i&&i.classList.add("hidden"):(i&&i.classList.remove("hidden"),Ae(e),Ce(e)),Ee(e),Le(e),Te(e,s),t.scrollIntoView({behavior:"smooth",block:"start"})}function ke(e,t){const s=document.getElementById("verdict-banner-card"),i={success:"bg-gradient-to-l from-primary-50 via-white to-primary-50/60 border-primary-700 text-primary-900",teal:"bg-gradient-to-l from-primary-50 via-white to-primary-50/60 border-primary-700 text-primary-900",danger:"bg-gradient-to-l from-slate-100 via-white to-primary-50/40 border-primary-900 text-slate-900",warning:"bg-gradient-to-l from-slate-100 via-white to-primary-50/40 border-primary-900 text-slate-900",info:"bg-gradient-to-l from-slate-50 via-white to-primary-50/30 border-slate-300 text-slate-900",neutral:"bg-gradient-to-l from-slate-50 via-white to-slate-100/70 border-slate-300 text-slate-900"},r={success:"bg-primary-800 text-white",teal:"bg-primary-800 text-white",danger:"bg-slate-900 text-white",warning:"bg-slate-900 text-white",info:"bg-slate-700 text-white",neutral:"bg-slate-700 text-white"};s.className=`rounded-3xl border-2 p-5 sm:p-7 shadow-lg ${i[t.level]||i.neutral}`;const n=e.primary?.title||e.iasjMatch?.journal?.ar||e.externalMeta?.title||e.query,o=e.primary,a=o?.bestQuartile?Y(o.bestQuartile):null,hm=!t.hidePrint&&!e.iasjMatch&&Array.isArray(e.hijackedMatches)?e.hijackedMatches:[],hp=hm.length>0?`<button type="button" data-action="open-hijacked" class="hijacked-pill-pulse inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold bg-white text-primary-900 border-[1.5px] border-primary-900 transition active:scale-95 cursor-pointer shrink-0"><span class="hijacked-dot" aria-hidden="true"></span><i class="fa-solid fa-triangle-exclamation text-primary-900 text-[10px]"></i><span>تنبيه: توجد نسخة مزيفة من هذه المجلة!${hm.length>1?` (${hm.length})`:""}</span><span class="underline underline-offset-2 text-primary-700">عرض التفاصيل</span></button>`:"";s.innerHTML=`
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="min-w-0 space-y-1.5">
          ${t.level!=="danger"&&(t.badge||o?.bestQuartile)?`
            <div class="flex flex-wrap items-center gap-2">
              ${t.badge?`
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${r[t.level]||r.neutral}">
                  ${l(t.badge)}
                </span>
              `:""}
              ${o?.bestQuartile?`
                <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black font-mono ${a.cls}">
                  Scopus ${l(o.bestQuartile)}
                </span>
              `:""}
            </div>
          `:""}
          <div class="flex flex-wrap items-center gap-2.5">
            ${t.title?`<h2 class="text-base sm:text-lg font-black leading-snug break-words">${l(t.title)}</h2>`:`<h2 class="text-base sm:text-lg font-black leading-snug break-words">${l(n)}</h2>`}
            ${!t.title||t.hideDisplayTitle?hp:""}
          </div>
          ${t.description?`<p class="text-xs sm:text-sm opacity-90 leading-relaxed">${l(t.description)}</p>`:""}
          ${t.title&&!t.hideDisplayTitle?`<div class="flex flex-wrap items-center gap-2"><span class="text-xs font-semibold text-slate-600 break-words">${l(n)}</span>${hp}</div>`:""}
        </div>

        ${t.hidePrint?"":`
          <div class="flex shrink-0">
            <button type="button" data-action="print-card" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary-900 hover:bg-primary-800 text-white text-xs sm:text-sm font-bold shadow transition active:scale-95 cursor-pointer">
              <i class="fa-solid fa-print text-primary-200"></i>
              <span>طباعة</span>
            </button>
          </div>
        `}
      </div>
    `}function Ie(e){const t=document.getElementById("scopus-metrics-section"),s=document.getElementById("scopus-metrics-grid"),i=document.getElementById("subject-quartiles-card"),r=document.getElementById("subject-quartiles-tbody"),n=e.primary;if(!n){if(e.mode==="publisher"&&e.publisherSummary&&e.publisherSummary.sampleCount>0){const m=e.publisherSummary;t.classList.remove("hidden"),i.classList.add("hidden"),s.innerHTML=`
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">عدد المجلات ضمن دار النشر</div>
            <div class="flex-1 flex items-center justify-center py-1">
              <span class="text-sm sm:text-base font-bold text-slate-700 font-mono">${m.sampleCount}</span>
            </div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">عدد المجلات ضمن دار النشر من الربع الأول</div>
            <div class="flex-1 flex items-center justify-center py-1">
              <span class="text-sm sm:text-base font-bold text-slate-700 font-mono">${m.quartiles.Q1||0}</span>
            </div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">عدد المجلات ضمن دار النشر من الربع الثاني والثالث والرابع</div>
            <div class="flex-1 w-full flex flex-col items-center justify-center">
              <div class="grid grid-cols-3 gap-1.5 w-full">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                  <div class="text-[10px] font-bold text-slate-500">Q2</div>
                  <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${m.quartiles.Q2||0}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                  <div class="text-[10px] font-bold text-slate-500">Q3</div>
                  <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${m.quartiles.Q3||0}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                  <div class="text-[10px] font-bold text-slate-500">Q4</div>
                  <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${m.quartiles.Q4||0}</div>
                </div>
              </div>
            </div>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
            <div class="text-sm sm:text-base font-extrabold text-primary-900 mb-3 leading-snug">تغطية سكوباس</div>
            <div class="flex-1 flex items-center justify-center py-1">
              <div class="text-xs sm:text-sm font-bold text-slate-700">
                ${m.activeCount>0?"ضمن تصنيف سكوباس":"تغطية متوقفة"}
              </div>
            </div>
          </div>
        `;return}t.classList.add("hidden");return}t.classList.remove("hidden");const o=Y(n.bestQuartile),a=new Date().getUTCFullYear(),p=parseInt(n.coverageEndYear||"",10);let d="";n.isCovered?n.coverageStartYear&&n.coverageEndYear&&!isNaN(p)&&p>=a-1?d=`${n.coverageStartYear} حتى ${n.coverageEndYear}`:n.coverageStartYear&&(d=`${n.coverageStartYear} حتى الآن`):n.coverageStartYear&&n.coverageEndYear?d=`${n.coverageStartYear} حتى ${n.coverageEndYear}`:d=n.coverageYearsAr||"";const x=n.citeScoreTracker||n.citeScore||"-",v=n.citeScoreTracker?n.citeScoreTrackerYear:n.citeScoreYear;s.innerHTML=`
      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">تقع ضمن الربع :</div>
        <div class="flex-1 flex items-center justify-center py-1">
          <span class="text-sm sm:text-base font-bold text-slate-700 font-mono">
            ${l(n.bestQuartile||"-")}
          </span>
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">تغطية سكوباس</div>
        <div class="flex-1 flex flex-col items-center justify-center">
          <div class="text-xs sm:text-sm font-bold text-slate-700">
            ${n.isCovered?"ضمن تصنيف سكوباس":"تغطية متوقفة"}
          </div>
          ${d?`<div class="text-[11px] font-semibold text-slate-500 mt-1">${l(d)}</div>`:""}
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">معامل التأثير / Cs</div>
        <div class="flex-1 flex flex-col items-center justify-center">
          <div class="text-sm sm:text-base font-bold text-slate-700 font-mono" dir="ltr">${l(x)}</div>
          ${v?`<div class="text-[11px] font-semibold text-slate-500 mt-1 font-mono">(${l(v)})</div>`:""}
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col items-center text-center">
        <div class="text-base sm:text-lg font-extrabold text-primary-900 mb-3">SJR / SNIP</div>
        <div class="flex-1 w-full flex flex-col items-center justify-center">
          <div class="grid grid-cols-2 gap-2 w-full">
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
              <div class="text-[10px] font-bold text-slate-500">SJR ${n.sjrYear?`(${l(n.sjrYear)})`:""}</div>
              <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${l(n.sjr||"-")}</div>
            </div>
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
              <div class="text-[10px] font-bold text-slate-500">SNIP ${n.snipYear?`(${l(n.snipYear)})`:""}</div>
              <div class="text-xs sm:text-sm font-bold text-slate-700 font-mono">${l(n.snip||"-")}</div>
            </div>
          </div>
          ${n.citationCount?`<div class="text-[10px] text-slate-500 mt-1.5 font-mono text-center">Citations: ${l(G(n.citationCount))} • Docs: ${l(G(n.scholarlyOutput))}</div>`:""}
        </div>
      </div>
    `,Array.isArray(n.subjectRankings)&&n.subjectRankings.length>0?(i.classList.remove("hidden"),r.innerHTML=n.subjectRankings.map(m=>{const w=Y(m.quartile),f=Math.max(0,Math.min(100,Number(m.percentile)||0));return`
          <tr class="hover:bg-slate-50/80 transition">
            <td class="py-3 px-3.5">
              <div class="font-bold text-slate-900" dir="ltr">${l(m.subjectName)}</div>
              <div class="text-[10px] text-slate-400 font-mono">ASJC Code: ${l(m.subjectCode)} ${m.abbrev?`• ${l(m.abbrev)}`:""}</div>
            </td>
            <td class="py-3 px-3 text-center font-mono font-bold text-slate-700">${m.rank?`#${l(m.rank)}`:"-"}</td>
            <td class="py-3 px-3.5">
              <div class="flex items-center gap-2.5">
                <div class="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                  <div class="h-full rounded-full ${w.barCls}" style="width: ${f}%"></div>
                </div>
                <span class="font-mono font-extrabold text-slate-800 w-10 text-left">${f}%</span>
              </div>
            </td>
            <td class="py-3 px-3 text-center">
              <span class="inline-block px-2.5 py-1 rounded-lg border text-xs font-black font-mono ${w.chipCls}">
                ${l(m.quartile)}
              </span>
            </td>
          </tr>
        `}).join("")):i.classList.add("hidden")}function $e(e,t){if(t?.iasjMatch)return!0;const s=String(e||"").trim();if(!s)return!1;const i=s.toLowerCase();if(/\b(iraq|iraqi|baghdad|kufa|basrah|basra|mosul|mustansiriyah|babylon|qadisiyah|anbar|tikrit|karbala|kerbala|diyala|wasit|wassit|misan|muthanna|thi-?qar|kirkuk|duhok|erbil|salahaddin|sulaimani|najaf|nahrain)\b/i.test(i)||/(العراق|العراقية|بغداد|الكوفة|البصرة|الموصل|المستنصرية|بابل|القادسية|الانبار|الأنبار|تكريت|كربلاء|ديالى|واسط|ميسان|المثنى|ذي قار|كركوك|دهوك|أربيل|اربيل|صلاح الدين|السليمانية|النجف|النهرين|وزارة التعليم العالي)/.test(s))return!0;if(typeof IASJ_MASTER_JOURNALS<"u"&&Array.isArray(IASJ_MASTER_JOURNALS)){const r=typeof normalizeArabicText=="function"?normalizeArabicText:(o=>String(o||"").trim().toLowerCase()),n=r(s);if(n.length>=4)return IASJ_MASTER_JOURNALS.some(o=>{const a=String(o.ar||"").split(" - "),p=String(o.en||"").split(" - "),d=a.length>1?r(a[a.length-1]):"",x=p.length>1?r(p[p.length-1]):"";return d&&d===n||x&&x===n})}return!1}function Ae(e){const t=document.getElementById("biblio-details-card"),s=e.primary,i=e.externalMeta,r=e.iasjDetails,n=e.mode==="publisher",o=!!e.predatoryPublisher?.isPredatory;if(n){const f=e.matches?.[0]?.publisher||e.publisherSummary?.query||e.query||"غير متوفر",S=$e(f,e)?"محلي":"عالمي",u=e.publisherSummary;t.innerHTML=`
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
              <span class="text-slate-900">${l(f)}</span>
              ${o?'<span class="px-2 py-0.5 rounded-md bg-rose-600 text-white border border-rose-600 text-[10px] font-extrabold">دار نشر غير معتمد</span>':""}
            </dd>
          </div>
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500">تصنيف دار النشر :</dt>
            <dd class="font-semibold text-slate-800">${l(S)}</dd>
          </div>
          ${u?`
            <div class="py-2.5 flex justify-between gap-2">
              <dt class="font-bold text-slate-500">تغطية سكوباس :</dt>
              <dd class="font-semibold text-slate-800">${u.activeCount>0?"ضمن تصنيف سكوباس":"خارج تصنيف سكوباس"}</dd>
            </div>
            <div class="py-2.5 flex justify-between gap-2">
              <dt class="font-bold text-slate-500">عدد المجلات ضمن دار النشر :</dt>
              <dd class="font-mono font-bold text-primary-800">${l(u.sampleCount)}</dd>
            </div>
          `:""}
        </dl>
      `;return}const a=s?.title||r?.title||i?.title||e.iasjMatch?.journal?.ar||e.query,p=s?.publisher||i?.publisher||r?.institution||splitIasjParts(e.iasjMatch?.journal?.en||"").inst||"غير متوفر",d=s?.issn||r?.printIssn||e.iasjMatch?.journal?.pi||i?.issns?.[0]||"-",x=s?.eIssn||r?.eIssn||e.iasjMatch?.journal?.ei||i?.issns?.[1]||"-",v=!!(s||i||r||e.iasjMatch),m=e.iasjMatch?"مجلة محلية":s?ae(s.aggregationType):v?ae(i?.type):"غير متوفر",w=s?s.openAccess?"نعم (Open Access)":"Subscription & Open Access":"غير محدد";t.innerHTML=`
      <div class="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center">
          <i class="fa-solid fa-id-card"></i>
        </div>
        <h3 class="text-sm sm:text-base font-extrabold text-slate-900">معلومات تفصيلية</h3>
      </div>

      <dl class="divide-y divide-slate-100 text-xs sm:text-sm">
        <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <dt class="font-bold text-slate-500 shrink-0">المجلة :</dt>
          <dd class="font-extrabold text-slate-900 sm:text-left break-words">${l(a)}</dd>
        </div>
        <div class="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <dt class="font-bold text-slate-500 shrink-0">دار النشر :</dt>
          <dd class="font-bold sm:text-left break-words flex items-center sm:justify-end gap-2 flex-wrap">
            <span class="${o?"text-slate-900":"text-slate-800"}">${l(p)}</span>
            ${p!=="غير متوفر"&&o?'<span class="px-2 py-0.5 rounded-md bg-slate-900 text-white border border-slate-900 text-[10px] font-extrabold">دار نشر غير معتمدة</span>':""}
          </dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">Print ISSN:</dt>
          <dd class="font-mono font-extrabold text-primary-800" dir="ltr">${l(d)}</dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">e-ISSN:</dt>
          <dd class="font-mono font-extrabold text-primary-800" dir="ltr">${l(x)}</dd>
        </div>
        <div class="py-2.5 flex justify-between gap-2">
          <dt class="font-bold text-slate-500">تصنيف المجلة :</dt>
          <dd class="font-semibold text-slate-800">${l(m)}</dd>
        </div>
        ${s?`
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500">هل المجلة <span dir="ltr">Open Access</span> ؟</dt>
            <dd class="font-semibold text-slate-800" dir="${s.openAccess?"rtl":"ltr"}">${l(w)}</dd>
          </div>
          <div class="py-2.5 flex justify-between gap-2">
            <dt class="font-bold text-slate-500" dir="ltr">Source ID</dt>
            <dd class="font-mono font-bold text-slate-700">${l(s.sourceId||"-")}</dd>
          </div>
        `:""}
      </dl>
    `}function F(){if(c.predatoryAnimSeq++,Array.isArray(c.predatoryAnimTimers))for(const e of c.predatoryAnimTimers)clearTimeout(e);c.predatoryAnimTimers=[]}function ee(e){if(!e?.isPredatory)return"";const t=String(e.sourceUrl||"").toLowerCase(),s=String(e.sourceName||"").toLowerCase();return t.includes("rdd.edu.iq")||s.includes("وزارة التعليم العالي")?"mohesr":t.includes("beallslist.net")||s.includes("beall")||s.includes("بيل")?"beall":(t.includes("predatoryjournals.org")||s.includes("predatory"),"predatory")}function Ce(e){F();const t=c.predatoryAnimSeq,s=document.getElementById("predatory-audit-card");if(!s)return;const i=e.predatoryJournal,r=e.predatoryPublisher,n=!!(i?.isPredatory||r?.isPredatory),o=e.mode==="publisher",a=o?"هل دار النشر معتمد؟":"هل المجلة معتمدة؟",p=o?"يتم التحقق الآن من دار النشر...":"يتم التحقق الآن من المجلة...",d=o?"فحص دار النشر ضمن دور النشر المفترسة والمزيفة والتجارية...":"فحص المجلة ضمن المجلات المفترسة والمزيفة والتجارية...",x=o?n?"دار نشر غير معتمد":"دار نشر معتمد":n?"":"المجلة معتمدة",v=o?"اكتمل الفحص - دار النشر معتمد":"اكتمل الفحص - المجلة معتمدة",m=o?"دار نشر غير معتمد !":"مجلة غير معتمدة !",w=o?"دار النشر غير معتمد وذلك بسبب ظهوره في قاعدة بيانات:":"المجلة غير معتمدة وذلك بسبب ظهورها في قاعدة بيانات:",f=new Set([ee(i),ee(r)].filter(Boolean)),S=[],u=[];for(const h of[i,r]){if(!h?.isPredatory)continue;const b=String(h.sourceName||"").replace(/\s+/g," ").trim();b&&!S.includes(b)&&S.push(b);const g=ee(h)==="predatory",y=V(h.sourceUrl);!g&&y&&!u.some(j=>j.url===y)&&u.push({label:b||"المصدر الرسمي",url:y})}const C=S.join(" و "),k=74,A=2*Math.PI*k;s.innerHTML=`
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900">${l(a)}</h3>
        </div>
        <button type="button" data-action="open-report" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-primary-50 text-primary-900 border border-slate-200 hover:border-primary-300 text-[11px] sm:text-xs font-bold transition active:scale-95 cursor-pointer shrink-0"><i class="fa-regular fa-flag text-[11px] text-primary-700"></i><span>إبلاغ عن مشكلة</span></button>
      </div>

      <div class="flex flex-col items-center justify-center py-2 space-y-4">
        <div class="relative w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center">
          <div id="pred-halo" class="audit-halo-pulse absolute inset-2 rounded-full bg-primary-100/70 blur-md pointer-events-none"></div>
          <svg class="w-full h-full -rotate-90 relative z-10" viewBox="0 0 180 180" aria-hidden="true">
            <defs>
              <linearGradient id="predScanGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#0284c7" />
                <stop offset="100%" stop-color="#082f49" />
              </linearGradient>
            </defs>
            <circle id="pred-orbit" cx="90" cy="90" r="84" fill="none" stroke="#bae6fd" stroke-width="2" stroke-dasharray="28 18 10 18" stroke-linecap="round" class="audit-orbit-ring" />
            <circle cx="90" cy="90" r="${k}" fill="#ffffff" stroke="#e2e8f0" stroke-width="10" />
            <circle id="pred-ring-arc"
                    cx="90" cy="90" r="${k}"
                    fill="none"
                    stroke="url(#predScanGrad)"
                    stroke-width="10"
                    stroke-linecap="round"
                    stroke-dasharray="${A.toFixed(2)}"
                    stroke-dashoffset="${A.toFixed(2)}"
                    class="audit-ring-arc" />
          </svg>

          <div class="absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-5">
            <div id="pred-ring-icon-wrap" class="hidden w-9 h-9 rounded-full bg-primary-50 text-primary-800 border border-primary-200 items-center justify-center mb-1.5 transition-all duration-300">
              <i id="pred-ring-icon" class="fa-solid fa-circle-check text-sm"></i>
            </div>
            <div id="pred-ring-percent" class="text-2xl sm:text-3xl font-black text-primary-900 font-mono leading-none">0%</div>
            <div id="pred-ring-sublabel" class="text-[11px] font-extrabold text-slate-600 mt-1.5 leading-tight">بدء الفحص</div>
          </div>
        </div>

        <div class="w-full space-y-2.5">
          <div id="pred-stage-box" class="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/90 flex items-center justify-center gap-2 text-center transition-all duration-300">
            <i id="pred-stage-dot" class="fa-solid fa-circle-notch fa-spin text-primary-700 text-xs shrink-0"></i>
            <span id="pred-stage-text" class="text-xs sm:text-sm font-bold text-slate-800 audit-step-enter">${l(p)}</span>
          </div>

          <div class="space-y-1.5">
            <div class="w-full h-3 rounded-full bg-slate-100 border border-slate-200 overflow-hidden relative shadow-inner">
              <div id="pred-progress-fill" class="audit-progress-fill h-full rounded-full bg-gradient-to-l from-primary-600 via-primary-800 to-primary-900 relative overflow-hidden" style="width: 4%;">
                <div id="pred-progress-shimmer" class="audit-shimmer absolute inset-0"></div>
              </div>
            </div>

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

        <div id="pred-final-details" class="hidden w-full"></div>
      </div>
    `;const E=(h,b)=>{const g=document.getElementById(`pred-pill-${h}`);if(!g)return;const y=g.querySelector("i");b==="scanning"?(g.className="px-2 py-1.5 rounded-xl bg-primary-50 border border-primary-300 text-[10px] font-extrabold text-primary-900 flex items-center justify-center gap-1 transition-all duration-300 text-center shadow-sm",y&&(y.className="fa-solid fa-circle-notch fa-spin text-primary-700 text-[9px] shrink-0")):b==="clean"?(g.className="px-2 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[10px] font-extrabold text-emerald-800 flex items-center justify-center gap-1 transition-all duration-300 text-center",y&&(y.className="fa-solid fa-circle-check text-emerald-600 text-[10px] shrink-0")):b==="flagged"&&(g.className="px-2 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-[10px] font-extrabold text-rose-800 flex items-center justify-center gap-1 transition-all duration-300 text-center",y&&(y.className="fa-solid fa-circle-xmark text-rose-600 text-[10px] shrink-0"))},B=(h,b,g)=>{const y=document.getElementById("pred-ring-arc"),j=document.getElementById("pred-ring-percent"),L=document.getElementById("pred-ring-sublabel"),I=document.getElementById("pred-progress-fill"),$=document.getElementById("pred-stage-text"),q=Math.max(0,Math.min(100,h));y&&(y.style.strokeDashoffset=(A*(1-q/100)).toFixed(2)),j&&(j.textContent=`${q}%`),L&&b!==void 0&&(L.textContent=b,L.classList.toggle("hidden",!b)),I&&(I.style.width=`${q}%`),$&&g&&($.classList.remove("audit-step-enter"),$.offsetWidth,$.textContent=g,$.classList.add("audit-step-enter"))},M=[{delay:60,pct:16,sub:"بدء التحقق",msg:p},{delay:540,pct:36,sub:"فحص شامل",msg:d},{delay:1080,pct:58,sub:"وزارة التعليم العالي",msg:"يتم الفحص في قاعدة بيانات وزارة التعليم العالي...",onEnter:()=>E("mohesr","scanning")},{delay:1620,pct:78,sub:"Beall's List",msg:"يتم الفحص في قاعدة بيانات Beall's...",onEnter:()=>{E("mohesr",f.has("mohesr")?"flagged":"clean"),E("beall","scanning")}},{delay:2140,pct:94,sub:"Predatory",msg:"يتم الفحص في قاعدة بيانات Predatory...",onEnter:()=>{E("beall",f.has("beall")?"flagged":"clean"),E("predatory","scanning")}},{delay:2660,pct:100,sub:x,msg:n?m:v,onEnter:()=>{E("predatory",f.has("predatory")?"flagged":"clean");const h=document.getElementById("pred-ring-arc"),b=document.getElementById("pred-orbit"),g=document.getElementById("pred-halo"),y=document.getElementById("pred-ring-icon-wrap"),j=document.getElementById("pred-ring-icon"),L=document.getElementById("pred-ring-percent"),I=document.getElementById("pred-ring-sublabel"),$=document.getElementById("pred-progress-fill"),q=document.getElementById("pred-progress-shimmer"),D=document.getElementById("pred-stage-box"),O=document.getElementById("pred-stage-dot"),N=document.getElementById("pred-stage-text"),se=document.getElementById("pred-final-details");if(b&&(b.style.opacity="0"),q&&q.classList.add("hidden"),n){if(h&&h.setAttribute("stroke","#dc2626"),g&&(g.classList.remove("audit-halo-pulse","bg-primary-100/70"),g.classList.add("bg-rose-100/80")),y&&(y.className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mb-1.5 audit-pop-in"),j&&(j.className="fa-solid fa-triangle-exclamation text-base"),L&&(L.className="text-2xl sm:text-3xl font-black text-rose-700 font-mono leading-none"),I&&(x?(I.textContent=x,I.className="text-[11px] font-black text-rose-700 mt-1.5 leading-tight"):(I.textContent="",I.classList.add("hidden"))),$&&($.className="audit-progress-fill h-full rounded-full bg-gradient-to-l from-rose-500 to-rose-700"),D&&(D.className="px-3.5 py-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center gap-2 text-center"),O&&(O.className="fa-solid fa-circle-xmark text-rose-600 text-sm shrink-0"),N&&(N.className="text-xs sm:text-sm font-extrabold text-rose-900 audit-step-enter",N.textContent=m),se){const xe=!!(i?.isPredatory&&(!o||!r?.isPredatory)),me=!!r?.isPredatory,qe=S.length>0?S:["القوائم المفترسة والمرفوضة"];se.classList.remove("hidden"),se.innerHTML=`
                <div class="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 text-xs text-rose-950 space-y-2.5 text-center audit-step-enter">
                  <div class="font-bold text-rose-900 leading-relaxed">
                    ${l(w)}
                  </div>
                  <div class="space-y-1.5">
                    ${qe.map(re=>`
                      <div class="px-3 py-1.5 rounded-xl bg-white/90 border border-rose-200/80 font-black text-rose-700 leading-snug break-words" dir="auto">
                        ${l(re)}
                      </div>
                    `).join("")}
                  </div>
                  ${xe||me?`
                    <div class="pt-1 space-y-1.5 border-t border-rose-200/70">
                      ${xe?`
                        <div class="space-y-0.5">
                          <div class="text-[11px] font-bold text-rose-800">المجلة المرصودة:</div>
                          <div class="text-xs font-extrabold text-rose-950 break-words" dir="auto">${l(i.name)}</div>
                        </div>
                      `:""}
                      ${me?`
                        <div class="space-y-0.5">
                          <div class="text-[11px] font-bold text-rose-800">دار النشر المرصودة:</div>
                          <div class="text-xs font-extrabold text-rose-950 break-words" dir="auto">${l(r.name)}</div>
                        </div>
                      `:""}
                    </div>
                  `:""}
                  ${u.length>0?`
                    <div class="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-rose-200/70">
                      ${u.map(re=>`
                        <a href="${l(re.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold shadow-sm transition">
                          <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                          <span>التحقق من المصدر الرسمي</span>
                        </a>
                      `).join("")}
                    </div>
                  `:""}
                </div>
              `}}else h&&h.setAttribute("stroke","#059669"),g&&(g.classList.remove("audit-halo-pulse","bg-primary-100/70"),g.classList.add("bg-emerald-100/75")),y&&(y.className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mb-1.5 audit-pop-in"),j&&(j.className="fa-solid fa-circle-check text-lg"),L&&(L.className="text-2xl sm:text-3xl font-black text-emerald-700 font-mono leading-none"),I&&(I.textContent=x,I.className="text-xs font-black text-emerald-700 mt-1.5 leading-tight"),$&&($.className="audit-progress-fill h-full rounded-full bg-gradient-to-l from-emerald-500 to-emerald-700"),D&&(D.className="px-3.5 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2 text-center"),O&&(O.className="fa-solid fa-circle-check text-emerald-600 text-sm shrink-0"),N&&(N.className="text-xs sm:text-sm font-extrabold text-emerald-900 audit-step-enter",N.textContent=v)}}];for(const h of M){const b=setTimeout(()=>{t===c.predatoryAnimSeq&&(B(h.pct,h.sub,h.msg),typeof h.onEnter=="function"&&h.onEnter())},h.delay);c.predatoryAnimTimers.push(b)}}function Ee(e){const t=document.getElementById("iasj-result-card");if(!e.iasjMatch){t.classList.add("hidden");return}const s=e.iasjMatch.journal,i=e.iasjDetails,r=V(e.iasjMatch.directUrl||`https://iasj.mohesr.gov.iq/journals/journal/view/${encodeURIComponent(s.id)}`),n=V(i?.website||"");t.classList.remove("hidden"),t.innerHTML=`
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 mb-4 border-b border-primary-100">
        <div>
          <h3 class="text-sm sm:text-base font-extrabold text-primary-900">مجلة محلية ضمن تصنيف وزارة التعليم العالي والبحث العلمي</h3>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <a href="${l(r)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-800 hover:bg-primary-900 text-white text-xs font-bold shadow transition">
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
            <span>زيارة المجلة</span>
          </a>
          ${n?`
            <a href="${l(n)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-primary-50 text-primary-800 border border-primary-200 text-xs font-bold transition">
              <i class="fa-solid fa-globe text-[10px]"></i>
              <span>موقع المجلة الرسمي</span>
            </a>
          `:""}
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div class="p-4 rounded-2xl bg-primary-50/70 border border-primary-200/80 flex flex-col items-center text-center">
          <span class="text-xs sm:text-sm font-extrabold text-primary-900 mb-2">الاسم</span>
          <div class="flex-1 flex items-center justify-center">
            <span class="font-extrabold text-slate-900 leading-relaxed">${l(s.ar)}</span>
          </div>
        </div>
        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center">
          <span class="text-xs sm:text-sm font-extrabold text-primary-900 mb-2" dir="ltr">Journal</span>
          <div class="flex-1 flex items-center justify-center">
            <span class="font-bold text-slate-800 leading-relaxed" dir="ltr">${l(s.en)}</span>
          </div>
        </div>
        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center">
          <span class="text-xs sm:text-sm font-extrabold text-primary-900 mb-2" dir="ltr">ISSN info</span>
          <div class="flex-1 flex flex-col items-center justify-center gap-1 text-xs">
            <div class="flex items-center justify-center gap-1.5" dir="ltr">
              <span class="font-semibold text-slate-500">Print:</span>
              <span class="font-mono font-bold text-primary-800" dir="auto">${l(i?.printIssn||s.pi||"غير مدرج")}</span>
            </div>
            <div class="flex items-center justify-center gap-1.5" dir="ltr">
              <span class="font-semibold text-slate-500">e-ISSN:</span>
              <span class="font-mono font-bold text-primary-800" dir="auto">${l(i?.eIssn||s.ei||"غير مدرج")}</span>
            </div>
          </div>
        </div>
        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center">
          <span class="text-xs sm:text-sm font-extrabold text-primary-900 mb-2" dir="ltr">Volume / Issue N</span>
          <div class="flex-1 flex items-center justify-center">
            <span class="text-xl font-black text-primary-900 font-mono">${i?.issuesCount!==null&&i?.issuesCount!==void 0?l(G(i.issuesCount)):"متاح عبر البوابة"}</span>
          </div>
        </div>
      </div>
    `}function Le(e){const t=document.getElementById("other-matches-card"),s=Array.isArray(e.matches)?e.matches:[],i=Array.isArray(e.didYouMean)?e.didYouMean:[];let sameNameAlts=[];if(e.mode!=="publisher"&&e.primary&&s.length>1){const qK=cleanIasjKey(stripParensTitle(e.query||"")),pK=cleanIasjKey(stripParensTitle(e.primary.title||""));sameNameAlts=s.filter(o=>{if(!o||!o.title)return!1;if(e.primary.sourceId&&o.sourceId&&String(o.sourceId)===String(e.primary.sourceId))return!1;if(e.primary.issn&&o.issn&&T(o.issn)===T(e.primary.issn)&&e.primary.title===o.title)return!1;const oK=cleanIasjKey(stripParensTitle(o.title));return oK.length>=4&&(oK===qK||oK===pK)})}if(e.mode!=="publisher"&&(e.primary||e.iasjMatch||e.externalMeta)&&sameNameAlts.length===0){t.classList.add("hidden"),t.innerHTML="";return}if(e.mode!=="publisher"&&!e.primary&&i.length>0){const o=i.length===1?"هل تقصد هذه المجلة؟":`هل تقصد إحدى هذه المجلات؟ (${i.length}  اقتراحات)`;t.classList.remove("hidden"),t.innerHTML=`
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-800 border border-primary-200 flex items-center justify-center shrink-0">
              <i class="fa-solid fa-lightbulb"></i>
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-extrabold text-slate-900">${l(o)}</h3>
            </div>
          </div>
        </div>

        <div class="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
          ${i.map(a=>{const p=/[\u0600-\u06FF]/.test(a.title),d=a.kind==="iasj"?"bg-primary-50 text-primary-800 border-primary-200":a.kind==="scopus"&&a.isCovered?"bg-primary-900 text-white border-primary-900":"bg-slate-100 text-slate-700 border-slate-200",x=a.kind==="iasj"?`data-pick-iasj-id="${l(a.iasjId)}"`:`data-pick-suggested-title="${l(a.title)}" data-pick-suggested-issn="${l(a.issn||"")}"`;return`
              <div class="p-3.5 sm:p-4 hover:bg-primary-50/50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${d}">
                      ${l(a.badge)}
                    </span>
                    ${a.issn?`<span class="text-[11px] font-mono font-bold text-primary-800" dir="ltr">ISSN: ${l(a.issn)}</span>`:""}
                  </div>
                  <div class="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug break-words" dir="${p?"rtl":"ltr"}">
                    ${l(a.title)}
                  </div>
                  ${a.subtitle?`<div class="text-[11px] text-slate-500 break-words" dir="auto">${l(a.subtitle)}</div>`:""}
                </div>
                <button type="button" ${x}
                        class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary-800 hover:bg-primary-900 text-white text-xs font-bold shadow-sm transition active:scale-95 cursor-pointer">
                  <i class="fa-solid fa-magnifying-glass text-[10px] text-primary-200"></i>
                  <span>فحص هذه المجلة</span>
                </button>
              </div>
            `}).join("")}
        </div>
      `;return}const r=sameNameAlts.length>0?sameNameAlts:s;if(r.length===0){t.classList.add("hidden"),t.innerHTML="";return}const n=e.mode==="publisher"?`المجلات المفهرسة لدار النشر "${e.query}" في سكوباس (${r.length} مجلة)`:sameNameAlts.length>0?`توجد مجلات أخرى في Scopus بنفس الاسم (${r.length}) — اختر المجلة المقصودة لفحصها`:`نتائج مطابقة أخرى في سكوباس (${r.length} مجلة - اضغط على أي مجلة لفحصها )`;t.classList.remove("hidden"),t.innerHTML=`
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-primary-50 text-primary-700 border border-primary-200 flex items-center justify-center">
            <i class="fa-solid fa-table-list"></i>
          </div>
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900">${l(n)}</h3>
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
            ${r.map(o=>{const a=Y(o.bestQuartile),p=o.issn||o.eIssn||"";return`
                <tr class="hover:bg-primary-50/50 transition">
                  <td class="py-3 px-3.5 font-bold text-slate-900" dir="ltr">${l(o.title)}</td>
                  <td class="py-3 px-3 text-slate-600" dir="ltr">${l(o.publisher||"-")}</td>
                  <td class="py-3 px-3 text-center font-mono text-primary-800" dir="ltr">${l(p||"-")}</td>
                  <td class="py-3 px-3 text-center">
                    <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${o.isCovered?"bg-primary-50 text-primary-800 border border-primary-200":"bg-slate-900 text-white"}">
                      ${o.isCovered?"مستمرة":"متوقفة"}
                    </span>
                  </td>
                  <td class="py-3 px-3 text-center font-mono font-bold text-slate-800">${l(o.citeScoreTracker||o.citeScore||"-")}</td>
                  <td class="py-3 px-3 text-center">
                    <span class="inline-block px-2 py-0.5 rounded-md border text-[10px] font-black font-mono ${a.chipCls}">
                      ${l(o.bestQuartile||"-")}
                    </span>
                  </td>
                  <td class="py-3 px-3 text-center">
                    <button type="button"
                            ${p?`data-inspect-issn="${l(p)}"`:`data-inspect-title="${l(o.title)}"`}
                            class="px-3 py-1.5 rounded-lg bg-primary-800 hover:bg-primary-900 text-white text-[11px] font-bold transition cursor-pointer">
                      عرض التفاصيل
                    </button>
                  </td>
                </tr>
              `}).join("")}
          </tbody>
        </table>
      </div>
    `}function Te(e,t){const s=document.getElementById("print-verification-card");if(!s)return;const i=e.primary,r=e.iasjMatch?.journal,n=new Date().toLocaleString("ar-IQ"),o=e.mode==="publisher",a=o?"-":i?.title||r?.ar||e.externalMeta?.title||e.query,p=o?e.matches?.[0]?.publisher||e.publisherSummary?.query||e.query||"غير متوفر":i?.publisher||e.externalMeta?.publisher||e.iasjDetails?.institution||splitIasjParts(r?.en||"").inst||"غير متوفر",pubClass=$e(p,e)?"محلي":"عالمي",d=i?.issn||e.iasjDetails?.printIssn||r?.pi||e.externalMeta?.issns?.[0]||"-",x=i?.eIssn||e.iasjDetails?.eIssn||r?.ei||e.externalMeta?.issns?.[1]||"-",v=(i?.subjectRankings||[]).map(f=>`
      <tr>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:left;" dir="ltr">${l(f.subjectName)}</td>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:center;">${f.rank?"#"+l(f.rank):"-"}</td>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:center;">${l(f.percentile)}%</td>
        <td style="border:1px solid #334155;padding:6px 8px;text-align:center;font-weight:bold;">${l(f.quartile)}</td>
      </tr>
    `).join(""),m=t.badge||t.title||"",w=m==="مجلة عالمية ضمن تصنيف Scopus"?"مجلة عالمية معتمدة ضمن مستوعب Scopus":m==="مجلة محلية ضمن تصنيف Scopus"?"مجلة محلية معتمدة ضمن مستوعب Scopus":m==="دار نشر ضمن تصنيف Scopus"?"دار نشر معتمد ضمن مستوعب Scopus":m;s.innerHTML=`
      <div style="border-bottom:2px solid #082f49;padding-bottom:12px;margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:12px;line-height:1.7;">
          <div style="font-weight:900;font-size:14px;">جامعة الكوفة - كلية التخطيط العمراني</div>
          <div style="font-weight:700;">منصة فضاء الباحث العراقي</div>
        </div>
        <img src="logo.png?v=20261230e" alt="Logo" style="width:70px;height:70px;object-fit:contain;">
        <div style="font-size:11px;text-align:left;line-height:1.7;" dir="ltr">
          <div><strong>Report ID:</strong> ${l(e.id)}</div>
          <div><strong>Date:</strong> ${l(n)}</div>
          <div><strong>Website:</strong> jor.physplan.com</div>
        </div>
      </div>

      <h2 style="text-align:center;font-size:16px;font-weight:900;margin:0 0 14px 0;">نتيجة التدقيق</h2>

      <div style="border:2px solid #082f49;border-radius:10px;padding:12px 14px;margin-bottom:16px;background:#f8fafc;text-align:center;">
        <div style="font-size:13px;font-weight:900;${t.description?"margin-bottom:4px;":""}">${l(w)}</div>
        ${t.description?`<div style="font-size:12px;line-height:1.7;">${l(t.description)}</div>`:""}
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
        <tbody>
          ${o?`
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;width:30%;text-align:right;">دار النشر</th>
            <td style="border:1px solid #334155;padding:7px;font-weight:bold;">${l(p)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">تصنيف دار النشر</th>
            <td style="border:1px solid #334155;padding:7px;">${l(pubClass)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">حالة التغطية في Scopus</th>
            <td style="border:1px solid #334155;padding:7px;font-weight:bold;">${e.publisherSummary&&e.publisherSummary.activeCount>0?`ضمن تصنيف سكوباس (${l(e.publisherSummary.sampleCount)} مجلة مفهرسة)`:e.publisherSummary&&e.publisherSummary.sampleCount>0?"تغطية متوقفة في سكوباس":e.scopusAuthBlocked||e.upstreamUnavailable?"تعذر التحقق من سكوباس حالياً":"غير مفهرس في سكوباس"}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">توزيع الأرباع في Scopus</th>
            <td style="border:1px solid #334155;padding:7px;" dir="ltr">
              ${e.publisherSummary&&e.publisherSummary.sampleCount>0?`<strong>Q1:</strong> ${l(e.publisherSummary.quartiles?.Q1||0)} &nbsp;|&nbsp; <strong>Q2:</strong> ${l(e.publisherSummary.quartiles?.Q2||0)} &nbsp;|&nbsp; <strong>Q3:</strong> ${l(e.publisherSummary.quartiles?.Q3||0)} &nbsp;|&nbsp; <strong>Q4:</strong> ${l(e.publisherSummary.quartiles?.Q4||0)}`:"-"}
            </td>
          </tr>
          `:`
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;width:30%;text-align:right;">اسم المجلة</th>
            <td style="border:1px solid #334155;padding:7px;font-weight:bold;">${l(a)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">دار النشر </th>
            <td style="border:1px solid #334155;padding:7px;">${l(p)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">ISSN / e-ISSN</th>
            <td style="border:1px solid #334155;padding:7px;font-family:monospace;">Print: ${l(d)} &nbsp;|&nbsp; Electronic: ${l(x)}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">حالة التغطية في Scopus</th>
            <td style="border:1px solid #334155;padding:7px;">${i?`${l(i.coverageStatusAr)} - ${l(i.coverageYearsAr)}`:e.scopusAuthBlocked||e.upstreamUnavailable?"تعذر التحقق من سكوباس حالياً (Server connection error!)":"غير مفهرسة في سكوباس"}</td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">التصنيف <span dir="ltr">&amp; CiteScore</span></th>
            <td style="border:1px solid #334155;padding:7px;">
              ${i?`Quartile: <strong>${l(i.bestQuartile||"-")}</strong> | Cs Tracker: <strong>${l(i.citeScoreTracker||i.citeScore||"-")}</strong> | SJR: ${l(i.sjr||"-")} | SNIP: ${l(i.snip||"-")}`:"-"}
            </td>
          </tr>
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">هل المجلة محلية ؟</th>
            <td style="border:1px solid #334155;padding:7px;">${r?`معتمدة ضمن المجلات المحلية (#${l(r.id)}) - ${l(r.ar)}`:"ليست ضمن المجلات المحلية "}</td>
          </tr>
          `}
          <tr>
            <th style="border:1px solid #334155;padding:7px;background:#f1f5f9;text-align:right;">${o?"هل دار النشر معتمد ؟":"هل المجلة معتمدة ؟"}</th>
            <td style="border:1px solid #334155;padding:7px;font-weight:bold;">
              ${e.predatoryJournal?.isPredatory||e.predatoryPublisher?.isPredatory?o?"دار نشر غير معتمد":"مجلة غير معتمدة":o?"دار نشر معتمد":"مجلة معتمدة"}
            </td>
          </tr>
        </tbody>
      </table>

      ${v?`
        <h3 style="font-size:13px;font-weight:900;margin:0 0 8px 0;">المجالات المفهرسة ضمن سكوباس</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #334155;padding:6px 8px;text-align:left;">Subject Area</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:center;">Rank</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:center;">Percentile</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:center;">Quartile</th>
            </tr>
          </thead>
          <tbody>${v}</tbody>
        </table>
      `:""}
    `}function Be(){c.lastResult&&window.print()}function Me(){try{const e=localStorage.getItem(ie);if(e){const t=JSON.parse(e);Array.isArray(t)&&t.length>0&&(window.CUSTOM_PREDATORY_ENTRIES=t)}}catch{}try{const e=localStorage.getItem("uok_list_overrides_v1");if(e){const t=JSON.parse(e);t&&typeof t=="object"&&Ze(t,!0)}}catch{}}function Ze(e,t=!1){if(!e||typeof e!="object")return;window.UOK_LIST_OVERRIDES=e,window.UOK_OVERRIDES_VERSION=(window.UOK_OVERRIDES_VERSION||0)+1;if(!t)try{localStorage.setItem("uok_list_overrides_v1",JSON.stringify(e))}catch{}if(typeof IASJ_MASTER_JOURNALS<"u"&&Array.isArray(IASJ_MASTER_JOURNALS)){window._UOK_BASE_IASJ||(window._UOK_BASE_IASJ=IASJ_MASTER_JOURNALS.slice());const s=e.iasj||{},i=typeof normalizeArabicText=="function"?normalizeArabicText:(a=>String(a||"").trim().toLowerCase()),r=new Set((s.deleted||[]).map(a=>String(a.id||"")).filter(Boolean)),n=new Set((s.deleted||[]).map(a=>i(a.name||"")).filter(Boolean)),o=[];for(const a of window._UOK_BASE_IASJ)(r.has(String(a.id||""))||n.has(i(a.ar||""))||n.has(i(a.en||"")))||o.push(a);const p=new Set(o.map(a=>String(a.id||"")));for(const a of s.added||[])!a||!a.ar||p.has(String(a.id||""))||(p.add(String(a.id||"")),o.push({id:String(a.id||""),ar:a.ar,en:a.en||a.ar}));IASJ_MASTER_JOURNALS.length=0,IASJ_MASTER_JOURNALS.push(...o)}}async function Ne(){const e=Number(localStorage.getItem(ne)||0);if(!(e&&Date.now()-e<ge&&Array.isArray(window.CUSTOM_PREDATORY_ENTRIES)))try{const t=await z({action:"catalog_updates"});if(Array.isArray(t.entries)&&t.entries.length>0){window.CUSTOM_PREDATORY_ENTRIES=t.entries;try{localStorage.setItem(ie,JSON.stringify(t.entries)),localStorage.setItem(ne,String(Date.now()))}catch{}}}catch{}}async function Qe(){try{if(typeof sessionStorage<"u"&&!sessionStorage.getItem("uok_v_sent")){sessionStorage.setItem("uok_v_sent","1"),z({action:"track_visit",path:location.pathname||"/"}).catch(()=>{})}}catch{}try{const e=await z({action:"list_overrides"});e&&e.overrides&&Ze(e.overrides)}catch{}}function Ve(){const e=c.lastResult;if(!e||e.iasjMatch||!Array.isArray(e.hijackedMatches)||e.hijackedMatches.length===0)return;const t=document.getElementById("hijacked-modal-body");if(!t)return;const s=u=>{const a=String(u||"").trim();if(!a)return'<span class="text-slate-400">غير متوفر</span>';const p=V(a)||(!/\s/.test(a)&&a.includes(".")?V("https://"+a):"");return p?`<a href="${l(p)}" target="_blank" rel="noopener noreferrer" class="text-primary-800 hover:text-primary-900 underline break-all font-mono" dir="ltr">${l(a)}</a>`:`<span class="text-slate-700 break-words">${l(a)}</span>`};t.innerHTML=e.hijackedMatches.map((i,r)=>`
      <div class="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50/60">
        ${e.hijackedMatches.length>1?`<div class="px-4 py-2 bg-primary-900 text-white text-xs font-extrabold"> النسخة المزيفة #${r+1}</div>`:""}
        <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200">
          <div class="p-4 bg-white space-y-2.5">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-primary-50 text-primary-900 border border-primary-200">
              <i class="fa-solid fa-circle-check text-[10px]"></i>
              <span>النسخة الأصلية</span>
            </div>
            <div>
              <div class="text-[11px] font-bold text-slate-500">اسم المجلة الأصلية</div>
              <div class="text-xs font-extrabold text-slate-900 break-words mt-0.5" dir="ltr">${l(i.originalTitle||"-")}</div>
            </div>
            <div>
              <div class="text-[11px] font-bold text-slate-500">ISSN</div>
              <div class="text-xs font-bold font-mono text-primary-900 mt-0.5" dir="ltr">${l(i.originalIssn||"غير متوفر")}</div>
            </div>
            <div>
              <div class="text-[11px] font-bold text-slate-500">رابط المجلة الأصلية</div>
              <div class="text-xs font-semibold mt-0.5">${s(i.originalUrl)}</div>
            </div>
          </div>
          <div class="p-4 bg-slate-100/70 space-y-2.5">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-900 text-white">
              <i class="fa-solid fa-triangle-exclamation text-[10px]"></i>
              <span>النسخة(المزيفة)</span>
            </div>
            <div>
              <div class="text-[11px] font-bold text-slate-500">اسم المجلة المزيفة</div>
              <div class="text-xs font-extrabold text-slate-900 break-words mt-0.5" dir="ltr">${l(i.hijackedTitle||"-")}</div>
            </div>
            <div>
              <div class="text-[11px] font-bold text-slate-500">ISSN </div>
              <div class="text-xs font-bold font-mono text-slate-900 mt-0.5" dir="ltr">${l(i.hijackedIssn||"غير متوفر")}</div>
            </div>
            <div>
              <div class="text-[11px] font-bold text-slate-500">رابط المجلة المزيفة</div>
              <div class="text-xs font-bold font-mono text-slate-800 break-all mt-0.5 select-all" dir="ltr">${l(i.hijackedUrl||"غير متوفر")}</div>
            </div>
          </div>
        </div>
      </div>
    `).join(""),t.scrollTop=0,te("modal-hijacked",!0)}function We(){const e=c.lastResult;if(!e)return;const t=document.getElementById("report-target-summary"),s=document.getElementById("report-issue-type"),i=document.getElementById("report-other-wrap"),r=document.getElementById("report-custom-message"),n=document.getElementById("report-modal-alert"),o=document.getElementById("report-modal-body"),a=e.mode==="publisher",p=a?"":e.primary?.title||e.iasjDetails?.title||e.externalMeta?.title||e.iasjMatch?.journal?.ar||e.query||"",d=a?e.matches?.[0]?.publisher||e.publisherSummary?.query||e.query||"غير متوفر":e.primary?.publisher||e.externalMeta?.publisher||e.iasjDetails?.institution||"غير متوفر";t&&(t.innerHTML=a?`<div class="flex flex-col sm:flex-row sm:justify-between gap-1"><span class="font-bold text-slate-500">دار النشر :</span><span class="font-extrabold text-slate-900 break-words">${l(d)}</span></div>`:`<div class="flex flex-col sm:flex-row sm:justify-between gap-1"><span class="font-bold text-slate-500 shrink-0">اسم المجلة :</span><span class="font-extrabold text-slate-900 sm:text-left break-words">${l(p)}</span></div><div class="flex flex-col sm:flex-row sm:justify-between gap-1 pt-2 border-t border-slate-200/80"><span class="font-bold text-slate-500 shrink-0">دار النشر :</span><span class="font-bold text-slate-800 sm:text-left break-words">${l(d)}</span></div>`),s&&(s.innerHTML=a?'<option value="">-- اختر نوع المشكلة --</option><option value="false_positive">1- دار النشر معتمد وظهر في الفحص دار نشر غير معتمد</option><option value="false_negative">2- دار النشر غير معتمد وظهر في الفحص دار نشر معتمد</option><option value="other">3- أخرى</option>':'<option value="">-- اختر نوع المشكلة --</option><option value="false_positive">1- المجلة معتمدة وظهرت في الفحص مجلة غير معتمدة</option><option value="false_negative">2- المجلة غير معتمدة وظهرت في الفحص مجلة معتمدة</option><option value="other">3- أخرى</option>',s.value=""),i&&i.classList.add("hidden"),r&&(r.value=""),n&&n.classList.add("hidden"),o&&(o.scrollTop=0),te("modal-report",!0)}async function Xe(){const e=c.lastResult;if(!e)return;const t=document.getElementById("report-issue-type"),s=document.getElementById("report-custom-message"),i=document.getElementById("report-modal-alert"),r=document.getElementById("btn-submit-report"),n=(t?.value||"").trim(),o=(s?.value||"").trim(),a=m=>{i&&(i.textContent=m,i.classList.remove("hidden"))};if(i&&i.classList.add("hidden"),!n){a("يرجى اختيار نوع المشكلة أولاً.");return}if(n==="other"&&o.length<4){a("يرجى كتابة تفاصيل المشكلة (4 أحرف على الأقل).");return}const p=e.mode==="publisher",d=p?"":e.primary?.title||e.iasjDetails?.title||e.externalMeta?.title||e.iasjMatch?.journal?.ar||e.query||"",x=p?e.matches?.[0]?.publisher||e.publisherSummary?.query||e.query||"":e.primary?.publisher||e.externalMeta?.publisher||e.iasjDetails?.institution||"",v=e.primary?.issn||e.iasjDetails?.printIssn||e.externalMeta?.issns?.[0]||"",m=Se(e),w=m.badge||m.title||"";r&&(r.disabled=!0,r.textContent="جاري الإرسال...");try{const f=await z({action:"submit_report",entityType:p?"publisher":"journal",journalName:d,publisherName:x,issn:v,portalVerdict:w,issueType:n,customMessage:n==="other"?o:""});te("modal-report",!1),Swal.fire({icon:"success",title:"تم إرسال البلاغ",text:f.message||"تم إرسال البلاغ بنجاح، وسيتم مراجعته من قبل المختصين.",confirmButtonText:"حسناً",confirmButtonColor:"#082f49"})}catch(f){a(f?.message||"تعذر إرسال البلاغ حالياً. يرجى المحاولة لاحقاً.")}finally{r&&(r.disabled=!1,r.textContent="إرسال")}}function te(e,t){const s=document.getElementById(e);s&&s.classList.toggle("hidden",!t);const i=document.getElementById("modal-about"),r=document.getElementById("modal-hijacked"),o=document.getElementById("modal-report"),n=!!(i&&!i.classList.contains("hidden")||r&&!r.classList.contains("hidden")||o&&!o.classList.contains("hidden"));document.body.classList.toggle("overflow-hidden",n)}})();
