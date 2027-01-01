/**
 * 입시코치 단일 앱 진입점 (4메뉴: 내 성적 · 테크트리 · 대학 찾기 · 상담 요약 + 학생부 달력)
 * - 옛 주소(#home #converter #english #tree #susi #jeongsi #ai #bottomup #summary #strategy #techtree)는
 *   새 화면으로 자동 이동하고, 대학·학과가 있으면 검색창에 채운다.
 * - localStorage에 성적을 저장하지 않으며, 앱 시작 시 예전 저장키가 있으면 즉시 삭제한다.
 */

import { GLOSSARY } from "./core/glossary.js";
import { matchUnifiedSearch } from "./core/search.js";
import {
  createChunkLoader,
  createInitialLoadStatus,
  loadCoreDatasets,
  retryCoreDataset,
  defaultFetchJson,
} from "./core/dataLoader.js";
import { parseDetailHash } from "./core/bottomup.js";
import { createOfficial2027Loader } from "./core/officialRequirements2027.js";
import {
  getCurrentMonth,
  normalizeGradeFilter,
  normalizeMonth,
  stepAcademicMonth,
} from "./core/calendar.js";
import { renderCalendarView } from "./views/calendarView.js";
import { renderAskView, mountAskView } from "./views/askView.js";
import { renderLampTreeView, mountLampTreeView } from "./views/lampTreeView.js";
import { renderMyScoreView, mountMyScoreView } from "./views/myScoreView.js";
import { renderFindView, mountFindView, buildUnivIdMap, resolveLampUnivId } from "./views/findView.js";
import { renderReportView, mountReportView } from "./views/reportView.js";
import { renderRoadView, mountRoadView } from "./views/roadView.js";
import { renderFollowView, mountFollowView } from "./views/followView.js";
import { updateScoreStripDom, renderSourceModalBodyHtml } from "./views/v2Shell.js";
import { decodeShareFragment } from "./core/shareCodec.js";
import { to9 } from "./core/lampTree.js";
import {
  store,
  getRowGoalKey,
  loadRememberedStateIfPresent,
} from "./core/lampStore.js";

const LEGACY_STORAGE_KEYS = ["ipsi_coach_state_v3", "ipsi_coach_state_v2", "ipsi_coach_state_v1"];
const V2_VIEWS = new Set(["ask", "my", "lamptree", "find", "report", "road", "follow"]);
const VALID_VIEWS = ["ask", "my", "lamptree", "find", "report", "calendar", "road", "follow"];

const LEGACY_ROUTE_MAP = {
  home: "my",
  converter: "my",
  english: "my",
  tree: "find",
  susi: "find",
  jeongsi: "find",
  ai: "find",
  bottomup: "find",
  summary: "report",
  strategy: "report",
  techtree: "lamptree",
};

const state = {
  view: "ask",
  calendar: {
    gradeFilter: "all",
    selectedMonth: getCurrentMonth(),
  },
};

const loadStatus = createInitialLoadStatus();

const data = {
  universities: [],
  susi: [],
  jeongsi: [],
  cutoffsMeta: null,
  holisticReview: null,
  calendarSchedule: null,
  strategyRules: null,
  officialRequirements2027: null,
  officialRequirements2027Index: null,
  _official2027ByMajor: new Map(),
  _official2027LoadedChunks: new Set(),
  lampTree: null,
  lampTreeStatus: "idle",
  nonsulRows: null,
  nonsulStatus: "idle",
  _loadStatus: loadStatus,
};

let chunkLoader = null;
let official2027Loader = null;
let pendingLegacyTarget = null;
let pendingShareData = null;
let toastTimer = null;
let lastModalTrigger = null;

/**
 * 예전 localStorage 성적·상태 저장값 완전 삭제 (앱 시작 시 실행)
 */
function clearLegacyStorage() {
  try {
    for (const k of LEGACY_STORAGE_KEYS) {
      if (localStorage.getItem(k) !== null) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // 저장소 접근이 막힌 환경에서는 조용히 건너뜀
  }
}

function getDefaultV2View() {
  return "ask";
}

function safeDecode(val) {
  try {
    return decodeURIComponent(val);
  } catch {
    return "";
  }
}

function cleanParamText(val) {
  return String(val || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 100);
}

/**
 * 해시 문자열을 해석해 유효한 화면 이름과 옛 주소 검색어/대상 정보를 반환
 */
function resolveHashRoute(rawHash) {
  const s = String(rawHash || "").trim();
  if (!s || s === "#") {
    return { view: getDefaultV2View(), redirected: false, target: null, query: "", shareRaw: null };
  }
  if (s.startsWith("#share=")) {
    return { view: "report", redirected: true, target: null, query: "", shareRaw: s };
  }

  const detailParsed = parseDetailHash(s);
  if (detailParsed) {
    return {
      view: "find",
      redirected: true,
      target: detailParsed.target,
      query: "",
      findKind: null,
      shareRaw: null,
    };
  }

  const withoutHash = s.replace(/^#/, "");
  const qIdx = withoutHash.indexOf("?");
  const pathPart = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const queryPart = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : "";
  const segments = pathPart.split("/");
  const base = (segments[0] || "").toLowerCase();

  if (VALID_VIEWS.includes(base)) {
    const params = queryPart ? new URLSearchParams(queryPart) : null;
    const u = params ? cleanParamText(params.get("u") || params.get("univ")) : "";
    const d = params ? cleanParamText(params.get("d") || params.get("dept")) : "";
    const q = params ? cleanParamText(params.get("q") || params.get("query")) : "";
    const target = u || d ? { univId: /^u_\d+/.test(u) ? u : "", univName: /^u_\d+/.test(u) ? "" : u, dept: d } : null;
    return { view: base, redirected: false, target, query: q, shareRaw: null };
  }

  if (base in LEGACY_ROUTE_MAP) {
    const mapped = LEGACY_ROUTE_MAP[base];
    let target = null;
    let query = "";
    let findKind = null;
    if (base === "jeongsi") findKind = "jeongsi";

    if (queryPart) {
      const params = new URLSearchParams(queryPart);
      const u = cleanParamText(params.get("u") || params.get("univ"));
      const d = cleanParamText(params.get("d") || params.get("dept"));
      const q = cleanParamText(params.get("q") || params.get("query"));
      if (u || d) target = { univId: /^u_\d+/.test(u) ? u : "", univName: /^u_\d+/.test(u) ? "" : u, dept: d };
      else if (q) query = q;
    } else if (segments.length >= 2) {
      const u = cleanParamText(safeDecode(segments[1] || ""));
      const d = cleanParamText(safeDecode(segments.slice(2).join("/") || ""));
      if (u || d) target = { univId: /^u_\d+/.test(u) ? u : "", univName: /^u_\d+/.test(u) ? "" : u, dept: d };
    }
    return { view: mapped, redirected: true, target, query, findKind, shareRaw: null };
  }

  return { view: getDefaultV2View(), redirected: true, target: null, query: "", shareRaw: null };
}

function applyDecodedShareToStore(decoded) {
  if (!decoded || !decoded.hasData) return false;
  let applied = 0;
  if (decoded.g5 != null) {
    store.manualG5 = decoded.g5;
    store.manualInput5 = decoded.g5.toFixed(2);
    store.manualInput9 = to9(decoded.g5).toFixed(2);
    applied += 1;
  }
  if (decoded.pct != null) {
    store.pct = decoded.pct;
    applied += 1;
  }
  if (decoded.consultKeys.length > 0 && data.lampTree) {
    const D = data.lampTree;
    const byKey = new Map();
    for (const r of D.row) {
      byKey.set(`lamp|${getRowGoalKey(r)}`, r);
    }
    const restored = [];
    for (const k of decoded.consultKeys) {
      const r = byKey.get(k);
      if (r) restored.push({ key: k, kind: "lamp", row: r });
    }
    if (restored.length > 0) {
      store.consults = restored.slice(0, 6);
      applied += restored.length;
    }
  }
  const msgParts = [];
  if (store.consults.length > 0) msgParts.push(`담은 학과 ${store.consults.length}곳`);
  if (decoded.legacyIds.length > 0 && store.consults.length === 0) {
    msgParts.push("옛 링크의 학과를 찾는 중");
    restoreLegacyShareIds(decoded.legacyIds, decoded.containsScores);
  }
  if (decoded.containsScores) msgParts.push("공유 링크에 포함된 성적 반영");
  else msgParts.push("성적은 빠져 있음");
  store.reportShareNotice = `공유 링크를 열었습니다 (${msgParts.join(" · ")}).`;
  return applied > 0 || decoded.hasData;
}

// 옛 공유 링크(#share=v=2&ids=...)의 번호를 옛 입결 줄에서 찾아 지금 자료의 줄로 잇는다
async function restoreLegacyShareIds(ids, withScores) {
  const tail = withScores ? "공유 링크에 포함된 성적 반영" : "성적은 빠져 있음";
  try {
    if (!chunkLoader || !data.lampTree) throw new Error("not ready");
    await Promise.all([chunkLoader.ensureSusiType("교과"), chunkLoader.ensureSusiType("학종"), chunkLoader.ensureJeongsi()]);
    const D = data.lampTree;
    const want = new Set(ids);
    const olds = [...(data.susi || []), ...(data.jeongsi || [])].filter((x) => x && want.has(x.id));
    const idMap = buildUnivIdMap(data.universities);
    const found = [];
    for (const o of olds) {
      const r = D.row.find(
        (x) => x[3] === o.dept && D.track[x[2]][0] === o.admissionName && resolveLampUnivId(D.univ[x[0]][0], x[9], idMap) === o.univId
      );
      if (r) found.push({ key: `lamp|${getRowGoalKey(r)}`, kind: "lamp", row: r });
    }
    if (store.consults.length === 0) store.consults = found.slice(0, 6);
    store.reportShareNotice = `공유 링크를 열었습니다 (옛 링크의 학과 ${ids.length}곳 중 ${found.length}곳을 담음 · ${tail}).`;
  } catch {
    store.reportShareNotice = `공유 링크를 열었지만 옛 링크의 학과는 찾지 못했습니다 (${tail}).`;
  }
  if (state.view === "report") render({ focusHeading: false });
}

function applyLegacyTargetToFindQuery(target, query, findKind) {
  if (findKind) {
    store.findKind = findKind;
  }
  if (query) {
    store.findQuery = query;
    pendingLegacyTarget = null;
    return true;
  }
  if (!target) return false;

  let uLabel = target.univName || "";
  if (!uLabel && target.univId && Array.isArray(data.universities) && data.universities.length > 0) {
    const u = data.universities.find((x) => x.id === target.univId);
    if (u) {
      uLabel = u.name.replace(/대학교/g, "대");
    }
  }
  if (!uLabel && target.univId && (!data.universities || data.universities.length === 0)) {
    pendingLegacyTarget = target;
    if (target.dept) store.findQuery = target.dept;
    return false;
  }
  const combined = [uLabel, target.dept || ""].filter(Boolean).join(" ").trim();
  if (combined) {
    store.findQuery = combined;
  }
  pendingLegacyTarget = null;
  return Boolean(combined);
}

function announceSr(msg) {
  const sr = document.getElementById("sr-status");
  if (!sr || !msg) return;
  sr.textContent = "";
  window.requestAnimationFrame(() => {
    sr.textContent = msg;
  });
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2600);
}

function focusViewHeading() {
  const main = document.getElementById("app-main");
  if (!main) return;
  const heading = main.querySelector("h1");
  if (heading) {
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
}

function closeMoreMenu() {
  const more = document.getElementById("v2-more-menu");
  if (more && more.open) more.open = false;
}

function updateNavIndicators() {
  const navActiveView = state.view === "road" || state.view === "follow" ? "ask" : state.view;
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    const target = btn.getAttribute("data-nav");
    const isMoreItem = btn.classList.contains("v2-more-item");
    const isActive = isMoreItem ? target === state.view : target === navActiveView;
    if (
      btn.classList.contains("v2-nav-btn") ||
      btn.classList.contains("v2-mtab-btn") ||
      isMoreItem
    ) {
      btn.classList.toggle("is-active", isActive);
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
  });

  const isV2 = V2_VIEWS.has(state.view);
  const isDarkCalendar = state.view === "calendar";
  document.documentElement.classList.toggle("is-v2-html", isV2);
  document.body.classList.toggle("is-v2-view", isV2);
  document.body.classList.toggle("is-v2-dark-calendar", isDarkCalendar);
  const shell = document.getElementById("app-shell");
  if (shell) {
    shell.classList.toggle("is-v2-shell", isV2);
    shell.classList.toggle("is-v2-dark-shell", isV2 || isDarkCalendar);
  }
  const mainEl = document.getElementById("app-main");
  if (mainEl) mainEl.classList.toggle("is-v2-main", isV2);
  updateScoreStripDom();
}

function render(options = {}) {
  const main = document.getElementById("app-main");
  if (!main) return;

  let html = "";
  switch (state.view) {
    case "ask":
      html = renderAskView(data);
      break;
    case "my":
      html = renderMyScoreView(data);
      break;
    case "lamptree":
      html = renderLampTreeView(data);
      break;
    case "find":
      html = renderFindView(data);
      break;
    case "report":
      html = renderReportView(data);
      break;
    case "road":
      html = renderRoadView();
      break;
    case "follow":
      html = renderFollowView(data);
      break;
    case "calendar":
      html = renderCalendarView(state, data);
      break;
    default:
      html = renderAskView(data);
      break;
  }

  main.innerHTML = html;

  const v2Callbacks = {
    onNavigate: (viewName) => setView(viewName),
    onToast: (msg) => showToast(msg),
    onRetry: () => {
      data.lampTreeStatus = "idle";
      data.nonsulStatus = "idle";
      ensureDataForCurrentView();
    },
    onEnsureOfficialCampus: async (campusId) => {
      if (!campusId || !official2027Loader) return false;
      if (official2027Loader.isCampusReady(campusId)) return false;
      await official2027Loader.ensureCampus(campusId);
      return true;
    },
    onEnsureHistoryPool: async (poolType) => {
      if (!chunkLoader) return false;
      if (poolType === "jeongsi") {
        if (chunkLoader.isJeongsiReady()) return false;
        await chunkLoader.ensureJeongsi();
        return true;
      }
      if (chunkLoader.isSusiTypeReady(poolType)) return false;
      await chunkLoader.ensureSusiType(poolType);
      return true;
    },
  };

  if (state.view === "ask") {
    mountAskView(main, data, v2Callbacks);
  } else if (state.view === "lamptree") {
    mountLampTreeView(main, data, v2Callbacks);
  } else if (state.view === "my") {
    mountMyScoreView(main, data, v2Callbacks);
  } else if (state.view === "find") {
    mountFindView(main, data, v2Callbacks);
  } else if (state.view === "report") {
    mountReportView(main, data, v2Callbacks);
  } else if (state.view === "road") {
    mountRoadView(main, data, v2Callbacks);
  } else if (state.view === "follow") {
    mountFollowView(main, data, v2Callbacks);
  }

  updateNavIndicators();

  if (options.restoreFocusSelector) {
    const el = document.querySelector(options.restoreFocusSelector);
    if (el && typeof el.focus === "function") {
      el.focus({ preventScroll: true });
    }
  } else if (options.focusHeading) {
    focusViewHeading();
  }

  if (options.srMessage) {
    announceSr(options.srMessage);
  }
}

async function ensureDataForCurrentView() {
  if (!V2_VIEWS.has(state.view)) return;

  const needLamp = !data.lampTree && data.lampTreeStatus !== "loading";
  const needNonsul =
    (state.view === "find" || state.view === "report") &&
    !data.nonsulRows &&
    data.nonsulStatus !== "loading";

  if (!needLamp && !needNonsul) return;

  if (needLamp) data.lampTreeStatus = "loading";
  if (needNonsul) data.nonsulStatus = "loading";
  render();

  const tasks = [];
  if (needLamp) {
    tasks.push(
      defaultFetchJson("./data/lamp-tree.json")
        .then((j) => {
          data.lampTree = j;
          data.lampTreeStatus = "ready";
        })
        .catch(() => {
          data.lampTreeStatus = "error";
        })
    );
  }
  if (needNonsul) {
    tasks.push(
      defaultFetchJson("./data/susi-chunks/nonsul.json")
        .then((j) => {
          data.nonsulRows = Array.isArray(j) ? j : j?.rows || j?.records || [];
          data.nonsulStatus = "ready";
        })
        .catch(() => {
          data.nonsulRows = [];
          data.nonsulStatus = "error";
        })
    );
  }
  await Promise.all(tasks);
  if (pendingShareData && data.lampTree) {
    applyDecodedShareToStore(pendingShareData);
    pendingShareData = null;
  }
  if (V2_VIEWS.has(state.view)) {
    render({ focusHeading: false });
  }
}

function setView(viewName, syncHash = true) {
  closeMoreMenu();
  const next = VALID_VIEWS.includes(viewName) ? viewName : getDefaultV2View();
  state.view = next;
  if (syncHash && window.location.hash !== `#${next}`) {
    history.pushState(null, "", `${window.location.pathname}#${next}`);
  }
  render({ focusHeading: true });
  window.scrollTo({ top: 0, behavior: "instant" });
  ensureDataForCurrentView();
}

async function handleRetryLoad(datasetKey) {
  const res = await retryCoreDataset(datasetKey, data, loadStatus, defaultFetchJson);
  if (res.ok) showToast("자료를 다시 불러왔어요.");
  else showToast("다시 불러오기에 실패했어요.");
  render({ focusHeading: true });
}

function handleAction(target) {
  const action = target.getAttribute("data-action");
  if (!action) return;

  switch (action) {
    case "retry-load": {
      const ds = target.getAttribute("data-dataset");
      if (ds) handleRetryLoad(ds);
      break;
    }
    case "cal-grade": {
      const val = normalizeGradeFilter(target.getAttribute("data-val"));
      state.calendar.gradeFilter = val;
      render({
        restoreFocusSelector: `[data-action="cal-grade"][data-val="${val}"]`,
        srMessage: `학년 보기를 ${val === "all" ? "전체 겹쳐보기" : val.toUpperCase()}로 전환했어요.`,
      });
      break;
    }
    case "cal-month": {
      const m = normalizeMonth(target.getAttribute("data-month"), getCurrentMonth());
      state.calendar.selectedMonth = m;
      render({
        restoreFocusSelector: `.cal-detail-title`,
        srMessage: `${m}월 상세 일정으로 이동했어요.`,
      });
      const detail = document.getElementById("sec-cal-detail");
      detail?.scrollIntoView({ behavior: "smooth", block: "start" });
      break;
    }
    case "cal-step-month": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      const nextMonth = stepAcademicMonth(state.calendar.selectedMonth, delta);
      state.calendar.selectedMonth = nextMonth;
      render({
        restoreFocusSelector: `[data-action="cal-step-month"][data-delta="${delta}"]`,
        srMessage: `${nextMonth}월 일정으로 이동했어요.`,
      });
      break;
    }
    case "cal-jump-now": {
      const nowM = getCurrentMonth();
      state.calendar.selectedMonth = nowM;
      render({
        restoreFocusSelector: `.cal-detail-title`,
        srMessage: `지금 달(${nowM}월) 일정으로 이동했어요.`,
      });
      break;
    }
    default:
      break;
  }
}

function renderGlossaryItems(query = "") {
  const list = document.getElementById("glossary-list");
  if (!list) return;
  list.textContent = "";

  const entries = Object.values(GLOSSARY).filter(
    (item) => !query || matchUnifiedSearch(`${item.term} ${item.plain} ${item.category || ""}`, query)
  );
  if (entries.length === 0) {
    const p = document.createElement("p");
    p.className = "source-caption glossary-empty";
    p.textContent = "일치하는 용어가 없어요. 다른 단어로 검색해 보세요.";
    list.append(p);
    return;
  }

  let prevCat = null;
  for (const item of entries) {
    if (item.category && item.category !== prevCat) {
      prevCat = item.category;
      const catEl = document.createElement("div");
      catEl.className = "glossary-cat-title";
      catEl.textContent = item.category;
      list.append(catEl);
    }
    const wrap = document.createElement("div");
    wrap.className = "glossary-item";
    const termEl = document.createElement("div");
    termEl.className = "glossary-term";
    termEl.textContent = item.term;
    const plainEl = document.createElement("div");
    plainEl.className = "glossary-plain";
    plainEl.textContent = item.plain;
    wrap.append(termEl, plainEl);
    list.append(wrap);
  }
}

function setupModals() {
  const glossaryModal = document.getElementById("glossary-modal");
  const closeGlossaryBtn = document.getElementById("close-glossary-btn");
  const searchInput = document.getElementById("glossary-search");

  renderGlossaryItems("");

  function openGlossaryModal(triggerEl) {
    if (!glossaryModal) return;
    lastModalTrigger = triggerEl || document.activeElement;
    glossaryModal.hidden = false;
    if (searchInput) {
      searchInput.value = "";
      renderGlossaryItems("");
      searchInput.focus();
    } else {
      closeGlossaryBtn?.focus();
    }
  }

  function closeGlossaryModal() {
    if (!glossaryModal) return;
    glossaryModal.hidden = true;
    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
  }

  closeGlossaryBtn?.addEventListener("click", closeGlossaryModal);
  glossaryModal?.addEventListener("click", (e) => {
    if (e.target === glossaryModal) closeGlossaryModal();
  });
  searchInput?.addEventListener("input", () => {
    renderGlossaryItems(searchInput.value);
  });

  const sourceModal = document.getElementById("lt-source-modal");
  const sourceBody = document.getElementById("lt-source-body");
  const closeSourceBtn = document.getElementById("close-source-btn");

  function openSourceModal(triggerEl) {
    if (!sourceModal || !sourceBody) return;
    lastModalTrigger = triggerEl || document.activeElement;
    sourceBody.innerHTML = renderSourceModalBodyHtml();
    sourceModal.hidden = false;
    closeSourceBtn?.focus();
  }

  function closeSourceModal() {
    if (!sourceModal) return;
    sourceModal.hidden = true;
    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
  }

  closeSourceBtn?.addEventListener("click", closeSourceModal);
  sourceModal?.addEventListener("click", (e) => {
    if (e.target === sourceModal) closeSourceModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (glossaryModal && !glossaryModal.hidden) {
        e.preventDefault();
        closeGlossaryModal();
        return;
      }
      if (sourceModal && !sourceModal.hidden) {
        e.preventDefault();
        closeSourceModal();
      }
    }
  });

  return { openGlossaryModal, openSourceModal };
}

function setupEvents(modals) {
  window.addEventListener("hashchange", () => {
    const resolved = resolveHashRoute(window.location.hash);
    if (resolved.shareRaw) {
      const dec = decodeShareFragment(resolved.shareRaw);
      if (data.lampTree) applyDecodedShareToStore(dec);
      else pendingShareData = dec;
    }
    if (resolved.view === "find") {
      applyLegacyTargetToFindQuery(resolved.target, resolved.query, resolved.findKind);
    }
    if (resolved.redirected) {
      history.replaceState(null, "", `${window.location.pathname}#${resolved.view}`);
    }
    state.view = resolved.view;
    render({ focusHeading: true });
    window.scrollTo({ top: 0, behavior: "instant" });
    ensureDataForCurrentView();
  });

  document.addEventListener("click", (e) => {
    const moreMenu = document.getElementById("v2-more-menu");
    if (moreMenu && moreMenu.open && !moreMenu.contains(e.target)) {
      moreMenu.open = false;
    }

    const openSrc = e.target.closest("[data-v2-open-source]");
    if (openSrc) {
      closeMoreMenu();
      modals.openSourceModal(openSrc);
      return;
    }

    const openGlos = e.target.closest("[data-v2-open-glossary]");
    if (openGlos) {
      closeMoreMenu();
      modals.openGlossaryModal(openGlos);
      return;
    }

    const navEl = e.target.closest("[data-nav]");
    if (navEl) {
      closeMoreMenu();
      setView(navEl.getAttribute("data-nav"));
      return;
    }

    const actionEl = e.target.closest("[data-action]");
    if (actionEl && actionEl.tagName === "BUTTON") {
      handleAction(actionEl);
    }
  });
}

function updateFooterDataDates() {
  const reqEl = document.getElementById("footer-req2027-date");
  const cutEl = document.getElementById("footer-cutoffs-date");
  const reqDate = data.officialRequirements2027?.meta?.verifiedAt;
  const cutDate = data.cutoffsMeta?.verifiedAt;
  if (reqEl && reqDate) {
    reqEl.textContent = reqDate;
    reqEl.setAttribute("datetime", reqDate);
  }
  if (cutEl && cutDate) {
    cutEl.textContent = cutDate;
    cutEl.setAttribute("datetime", cutDate);
  }
}

async function init() {
  clearLegacyStorage();
  loadRememberedStateIfPresent();

  const initialRoute = resolveHashRoute(window.location.hash);
  state.view = initialRoute.view;
  if (initialRoute.shareRaw) {
    pendingShareData = decodeShareFragment(initialRoute.shareRaw);
  }
  if (initialRoute.view === "find") {
    applyLegacyTargetToFindQuery(initialRoute.target, initialRoute.query, initialRoute.findKind);
  }
  if (initialRoute.redirected) {
    history.replaceState(null, "", `${window.location.pathname}#${initialRoute.view}`);
  } else if (window.location.search) {
    history.replaceState(null, "", `${window.location.pathname}#${initialRoute.view}`);
  }

  const modals = setupModals();
  setupEvents(modals);

  await loadCoreDatasets(data, loadStatus, defaultFetchJson);
  updateFooterDataDates();
  chunkLoader = createChunkLoader(data, defaultFetchJson, loadStatus);
  official2027Loader = createOfficial2027Loader(data, defaultFetchJson, loadStatus);

  if (pendingLegacyTarget) {
    applyLegacyTargetToFindQuery(pendingLegacyTarget, "", null);
  }

  render();
  await ensureDataForCurrentView();
}

init();
