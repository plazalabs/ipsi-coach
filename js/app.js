import { GLOSSARY } from "./core/glossary.js";
import { switchGradeScale } from "./core/converter.js";
import { matchUnifiedSearch } from "./core/search.js";
import {
  buildShareUrl,
  decodeShareState,
  buildSummaryMarkdown,
} from "./core/summary.js";
import { buildComparisonCsv } from "./core/compare.js";
import { evaluateStrategy } from "./core/strategy.js";
import { sanitizeStoredState, sanitizeRowId } from "./core/security.js";
import { renderHomeView, renderHomeLiveSection } from "./views/homeView.js";
import { renderTreeView, renderTreeInputHint, renderTreeResultDynamicArea } from "./views/treeView.js";
import { hasTreeDataForSusiType } from "./core/tree.js";
import {
  createChunkLoader,
  createInitialLoadStatus,
  loadCoreDatasets,
  retryCoreDataset,
  defaultFetchJson,
} from "./core/dataLoader.js";
import { buildTargetReverseProfile } from "./core/bottomup.js";
import {
  renderBottomupView,
  renderBottomupSearchResults,
  renderBottomupCardsOnly,
} from "./views/bottomupView.js";
import {
  renderTechtreeView,
  renderSusiTechTreeResultsOnly,
  renderJeongsiTechTreeResultsOnly,
} from "./views/techtreeView.js";
import {
  getCurrentMonth,
  normalizeGradeFilter,
  normalizeMonth,
  stepAcademicMonth,
} from "./core/calendar.js";
import { renderCalendarView } from "./views/calendarView.js";
import { renderSusiView, renderSusiResultsSection } from "./views/susiView.js";
import { renderJeongsiView, renderJeongsiResultsSection } from "./views/jeongsiView.js";
import { renderConverterView, renderConverterResultSection } from "./views/converterView.js";
import { renderStrategyView } from "./views/strategyView.js";
import {
  renderSummaryView,
  getSavedEvaluatedItems,
  getCompareEvaluatedItems,
} from "./views/summaryView.js";

const STORAGE_KEY = "ipsi_coach_state_v3";
const LEGACY_STORAGE_KEYS = ["ipsi_coach_state_v2", "ipsi_coach_state_v1"];
const VALID_VIEWS = ["tree", "bottomup", "techtree", "calendar", "home", "susi", "jeongsi", "converter", "strategy", "summary"];

const DEFAULT_TREE_STATE = {
  step: "root",
  path: null,
  susiType: null,
  hakjongStrengths: [],
  region: "전체",
  year: "전체",
  tier: "전체",
  group: "전체",
  campus: "전체",
  eligibility: "전체",
  statKind: "전체",
  unit: "전체",
  sampleStatus: "전체",
  onlyMyTrack: true,
  query: "",
  limit: 30,
  prepRegion: "전체",
  prepQuery: "",
  prepLimit: 16,
};

const DEFAULT_STATE = {
  view: "tree",
  tree: structuredClone(DEFAULT_TREE_STATE),
  bottomup: {
    query: "",
    selectedTarget: null,
    selectedRowIds: { gyogwa: null, hakjong: null, jeongsi: null },
  },
  techtree: {
    mode: "susi",
    susiUpgrades: { kor: 0, math: 0, eng: 0 },
    extraKor: 0,
    extraMath: 0,
  },
  calendar: {
    gradeFilter: "all",
    selectedMonth: getCurrentMonth(),
  },
  holisticUnivFilter: "전체",
  scale: "5",
  gradeYear: "고2-2",
  track: "이과",
  gpa: 2.1,
  gpaByScale: { "5": 2.1, "9": null },
  pct: 78.0,
  engGrade: 2,
  subjPct: { kor: 78, math: 79, inq: 77 },
  savedIds: [],
  compareIds: [],
  persistSensitiveScores: false,
  isSharedPreview: false,
  sharedLinkMeta: null,
  shareOptions: {
    includeSavedIds: true,
    includeSensitiveProfile: false,
  },
  clipboardFallbackText: "",
  storageBlocked: false,
  susiFilter: {
    region: "전체",
    admType: "전체",
    year: "전체",
    tier: "전체",
    campus: "전체",
    eligibility: "전체",
    statKind: "전체",
    unit: "전체",
    sampleStatus: "전체",
    onlyMyTrack: true,
    query: "",
    limit: 40,
    showAllPending: false,
  },
  jeongsiFilter: {
    region: "전체",
    group: "전체",
    year: "전체",
    tier: "전체",
    campus: "전체",
    eligibility: "전체",
    statKind: "전체",
    unit: "전체",
    sampleStatus: "전체",
    onlyMyTrack: true,
    query: "",
    limit: 40,
    showAllPending: false,
  },
  conv: {
    mode: "rank",
    val5: 2.1,
    val9: 3.1,
    rank: 20,
    total: 178,
    tieCount: 1,
    unrecorded: false,
  },
  strategy: {
    targetZone: "지방·전국",
    mockBetterThanGpa: false,
    jeongsiRoute: "keep_open",
    scienceTrackHierarchyOk: true,
    careerElectivesCount: 3,
    tookGeometryAndCalc2: true,
    selectedSeoulInquiryUnivs: [],
  },
};

let localBackupState = null;
let state = loadInitialState();
const loadStatus = createInitialLoadStatus();

let data = {
  universities: [],
  susi: [],
  jeongsi: [],
  cutoffsMeta: null,
  inquiry2028: null,
  strategyRules: null,
  recommendedSubjects: null,
  holisticReview: null,
  calendarSchedule: null,
  _loadStatus: loadStatus,
};
let chunkLoader = null;
let isLoadingChunks = false;

let toastTimer = null;
let isComposing = false;
let lastModalTrigger = null;

function readStorageRaw() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const k of LEGACY_STORAGE_KEYS) {
        raw = localStorage.getItem(k);
        if (raw) break;
      }
    }
    return { raw, blocked: false };
  } catch {
    return { raw: null, blocked: true };
  }
}

function loadInitialState() {
  const { raw, blocked } = readStorageRaw();
  let merged = structuredClone(DEFAULT_STATE);
  merged.storageBlocked = blocked;

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const { state: clean } = sanitizeStoredState(parsed, DEFAULT_STATE);
      merged = {
        ...clean,
        view: "tree",
        tree: { ...structuredClone(DEFAULT_TREE_STATE), step: "root" },
        bottomup: { ...structuredClone(DEFAULT_STATE.bottomup) },
        calendar: {
          gradeFilter: normalizeGradeFilter(parsed?.calendar?.gradeFilter || "all"),
          selectedMonth: getCurrentMonth(),
        },
        storageBlocked: blocked,
      };
    } catch {
      // 손상된 JSON 복구: 기본 상태로 안전 초기화
    }
  }

  // 공유 링크 감지 (새 #share=... 포맷 우선, 구형 ?... 호환 열람)
  // 중요(P1-05): 공유 열람이 사용자의 localStorage 저장 상태를 자동 덮어쓰지 않도록 분리
  const rawHash = window.location.hash || "";
  const rawSearch = window.location.search || "";
  let shareSource = "";
  if (rawHash.startsWith("#share=")) {
    shareSource = rawHash;
  } else if (rawSearch.length > 1) {
    shareSource = rawSearch;
  }

  if (shareSource) {
    const decoded = decodeShareState(shareSource);
    if (decoded._meta?.hasShareData) {
      localBackupState = structuredClone(merged);
      merged.isSharedPreview = true;
      merged.sharedLinkMeta = decoded._meta;
      if (decoded.scale) merged.scale = decoded.scale;
      if (decoded.gradeYear) merged.gradeYear = decoded.gradeYear;
      if (decoded.track) merged.track = decoded.track;
      if (decoded.gpa != null) {
        merged.gpa = decoded.gpa;
        merged.gpaByScale[merged.scale] = decoded.gpa;
      }
      if (decoded.pct != null) merged.pct = decoded.pct;
      if (decoded.engGrade != null) merged.engGrade = decoded.engGrade;
      if (decoded.region) merged.susiFilter.region = decoded.region;
      if (decoded.savedIds) {
        merged.savedIds = decoded.savedIds;
      }
      merged.view = "summary";
    }
  }

  const hashView = rawHash.replace(/^#/, "");
  if (VALID_VIEWS.includes(hashView)) {
    merged.view = hashView;
  }

  return merged;
}

/**
 * 저장소 영속화 (P1-05 / P1-06)
 * - 공유 열람 모드에서는 사용자의 localStorage를 덮어쓰지 않음
 * - 기본 설정(persistSensitiveScores === false)에서는 관심 목록(savedIds)·비교 목록·필터만 저장하고
 *   민감 성적(gpa/pct/engGrade)은 같은 오리진 공유 저장소에 영구 저장하지 않음
 */
function persistState() {
  if (state.isSharedPreview) return;
  try {
    const payload = {
      savedIds: state.savedIds,
      compareIds: state.compareIds,
      persistSensitiveScores: state.persistSensitiveScores,
      calendar: { gradeFilter: state.calendar.gradeFilter },
      susiFilter: { region: state.susiFilter.region, admType: state.susiFilter.admType, year: state.susiFilter.year },
      jeongsiFilter: { region: state.jeongsiFilter.region, group: state.jeongsiFilter.group, year: state.jeongsiFilter.year },
    };
    if (state.persistSensitiveScores) {
      payload.scale = state.scale;
      payload.gradeYear = state.gradeYear;
      payload.track = state.track;
      payload.gpa = state.gpa;
      payload.gpaByScale = state.gpaByScale;
      payload.pct = state.pct;
      payload.engGrade = state.engGrade;
      payload.subjPct = state.subjPct;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    state.storageBlocked = false;
  } catch {
    state.storageBlocked = true;
  }
}

function announceSr(msg) {
  const sr = document.getElementById("sr-status");
  if (!sr) return;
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

function updateNavIndicators() {
  const isTreeMode =
    state.view === "tree" ||
    state.view === "bottomup" ||
    state.view === "techtree" ||
    state.view === "calendar";
  const shell = document.getElementById("app-shell");
  if (shell) {
    shell.classList.toggle("mode-tree", isTreeMode);
    shell.classList.toggle("mode-virtual", !isTreeMode);
  }

  const modeBtn = document.getElementById("header-mode-btn");
  if (modeBtn) {
    modeBtn.textContent = isTreeMode ? "자유 탐색" : "입시 트리";
    modeBtn.setAttribute("data-action", isTreeMode ? "enter-virtual-mode" : "tree-reset");
    modeBtn.setAttribute("aria-label", isTreeMode ? "자유 탐색 모드로 전환" : "입시 트리 첫 화면으로 이동");
  }

  const navCount = document.getElementById("nav-saved-count");
  const mobileCount = document.getElementById("mobile-saved-count");
  if (navCount) navCount.textContent = String(state.savedIds.length);
  if (mobileCount) mobileCount.textContent = String(state.savedIds.length);

  document.querySelectorAll("[data-nav]").forEach((btn) => {
    const target = btn.getAttribute("data-nav");
    const isActive = target === state.view;
    if (btn.classList.contains("nav-tab") || btn.classList.contains("tabbar-item")) {
      btn.classList.toggle("is-active", isActive);
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
  });
}

function render(options = {}) {
  const main = document.getElementById("app-main");
  if (!main) return;

  if (isLoadingChunks && needsChunksForView()) {
    main.textContent = "";
    const box = document.createElement("div");
    box.className = "card loading-box";
    const h = document.createElement("h2");
    h.className = "section-title no-margin";
    h.textContent = "공식 입결 데이터를 불러오고 있어요…";
    const p = document.createElement("p");
    p.className = "source-caption mt-8";
    p.textContent = "전국 대학 분할 데이터를 검증하며 가져오는 중이에요.";
    box.append(h, p);
    main.append(box);
    updateNavIndicators();
    return;
  }

  let html = "";
  switch (state.view) {
    case "bottomup":
      html = renderBottomupView(state, data);
      break;
    case "techtree":
      html = renderTechtreeView(state, data);
      break;
    case "calendar":
      html = renderCalendarView(state, data);
      break;
    case "home":
      html = renderHomeView(state, data);
      break;
    case "susi":
      html = renderSusiView(state, data);
      break;
    case "jeongsi":
      html = renderJeongsiView(state, data);
      break;
    case "converter":
      html = renderConverterView(state);
      break;
    case "strategy":
      html = renderStrategyView(state, data);
      break;
    case "summary":
      html = renderSummaryView(state, data);
      break;
    case "tree":
    default:
      html = renderTreeView(state, data);
      break;
  }

  main.innerHTML = html;
  updateNavIndicators();
  persistState();

  if (options.focusHeading) {
    focusViewHeading();
  }
}

function updateDynamicArea(options = {}) {
  const { restoreFocusSelector } = options;

  if (state.view === "tree") {
    if (state.tree.step === "input") {
      const hint = document.getElementById("tree-input-hint");
      if (hint) hint.innerHTML = renderTreeInputHint(state);
    } else if (state.tree.step === "result") {
      const area = document.getElementById("tree-result-dynamic");
      if (area) area.innerHTML = renderTreeResultDynamicArea(state, data);
      const clearBtn = document.getElementById("tree-result-search-clear");
      if (clearBtn) clearBtn.hidden = !state.tree.query;
      const prepClearBtn = document.getElementById("tree-prep-search-clear");
      if (prepClearBtn) prepClearBtn.hidden = !state.tree.prepQuery;
      const summaryBtn = document.querySelector(".tree-result-footer-actions [data-nav='summary'] span");
      if (summaryBtn) summaryBtn.textContent = `요약·비교 카드 보기 (담아둔 대학 ${state.savedIds.length}개)`;
      const h2 = area?.querySelector("h2");
      if (h2) announceSr(h2.textContent || "");
    }
  } else if (state.view === "bottomup") {
    if (state.bottomup.selectedTarget) {
      const area = document.getElementById("bottomup-cards-dynamic");
      if (area) {
        const profile = buildTargetReverseProfile(state.bottomup.selectedTarget, state, data);
        if (profile) area.innerHTML = renderBottomupCardsOnly(profile, state);
      }
    } else {
      const area = document.getElementById("bottomup-search-results");
      if (area) {
        area.innerHTML = renderBottomupSearchResults(state, data);
        const h2 = area.querySelector("h2");
        if (h2) announceSr(h2.textContent || "");
      }
      const clearBtn = document.getElementById("bu-search-clear");
      if (clearBtn) clearBtn.hidden = !state.bottomup.query;
    }
  } else if (state.view === "techtree") {
    if (state.techtree.mode === "jeongsi") {
      const area = document.getElementById("techtree-jeongsi-results");
      if (area) area.innerHTML = renderJeongsiTechTreeResultsOnly(state, data);
    } else if (state.techtree.mode === "susi") {
      const area = document.getElementById("techtree-susi-results");
      if (area) area.innerHTML = renderSusiTechTreeResultsOnly(state, data);
    }
  } else if (state.view === "susi") {
    const area = document.getElementById("susi-dynamic-area");
    if (area) {
      area.innerHTML = renderSusiResultsSection(state, data);
      const h2 = area.querySelector("h2");
      if (h2) announceSr(h2.textContent || "");
    }
    const clearBtn = document.getElementById("susi-search-clear");
    if (clearBtn) clearBtn.hidden = !state.susiFilter.query;
  } else if (state.view === "jeongsi") {
    const area = document.getElementById("jeongsi-dynamic-area");
    if (area) {
      area.innerHTML = renderJeongsiResultsSection(state, data);
      const h2 = area.querySelector("h2");
      if (h2) announceSr(h2.textContent || "");
    }
    const clearBtn = document.getElementById("jeongsi-search-clear");
    if (clearBtn) clearBtn.hidden = !state.jeongsiFilter.query;
  } else if (state.view === "home") {
    const area = document.getElementById("home-dynamic-area");
    if (area) area.innerHTML = renderHomeLiveSection(state, data);
  } else if (state.view === "converter") {
    const area = document.getElementById("converter-dynamic-area");
    if (area) area.innerHTML = renderConverterResultSection(state);
  }

  updateNavIndicators();
  persistState();

  // 같은 화면 내 저장/비교 버튼 클릭 시 포커스가 BODY로 이동하지 않도록 동일 버튼 복귀 (P2-08)
  if (restoreFocusSelector) {
    const el = document.querySelector(restoreFocusSelector);
    if (el && typeof el.focus === "function") {
      el.focus({ preventScroll: true });
    }
  }
}

function clampGpa(val, scale) {
  const max = scale === "5" ? 5.0 : 9.0;
  return Math.round(Math.min(max, Math.max(1.0, val)) * 100) / 100;
}

function clampPct(val) {
  return Math.round(Math.min(100, Math.max(0, val)) * 10) / 10;
}

function needsChunksForView() {
  if (!chunkLoader) return false;
  if (state.view === "tree") {
    if (state.tree.step === "result") {
      if (state.tree.path === "jeongsi") return !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
      if (state.tree.path === "susi") return !chunkLoader.isSusiTypeReady(state.tree.susiType) && loadStatus.susi?.status !== "error";
    }
    return false;
  }
  if (state.view === "susi") return !chunkLoader.isAllSusiReady() && loadStatus.susi?.status !== "error";
  if (state.view === "jeongsi") return !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
  if (state.view === "home" || state.view === "bottomup" || state.view === "techtree" || state.view === "summary") {
    const needS = !chunkLoader.isAllSusiReady() && loadStatus.susi?.status !== "error";
    const needJ = !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
    return needS || needJ;
  }
  return false;
}

async function ensureDataForCurrentView() {
  if (!chunkLoader || !needsChunksForView()) return;
  isLoadingChunks = true;
  render();
  try {
    if (state.view === "tree" && state.tree.step === "result") {
      if (state.tree.path === "jeongsi") await chunkLoader.ensureJeongsi();
      else if (state.tree.path === "susi") await chunkLoader.ensureSusiType(state.tree.susiType);
    } else if (state.view === "susi") {
      await chunkLoader.ensureAllSusi();
    } else if (state.view === "jeongsi") {
      await chunkLoader.ensureJeongsi();
    } else {
      await chunkLoader.ensureAll();
    }
    if (chunkLoader.isAllSusiReady() && chunkLoader.isJeongsiReady()) {
      const validIds = new Set([...data.susi.map((r) => r.id), ...data.jeongsi.map((r) => r.id)]);
      state.savedIds = state.savedIds.filter((id) => validIds.has(id));
      state.compareIds = state.compareIds.filter((id) => validIds.has(id));
    }
  } catch {
    // 부분 실패 상태는 loadStatus에 기록되고 해당 화면에 재시도 버튼 노출
  } finally {
    isLoadingChunks = false;
    render({ focusHeading: true });
  }
}

function setView(viewName, syncHash = true) {
  const next = VALID_VIEWS.includes(viewName) ? viewName : "tree";
  state.view = next;
  if (syncHash && window.location.hash !== `#${next}`) {
    history.pushState(null, "", `#${next}`);
  }
  render({ focusHeading: true });
  window.scrollTo({ top: 0, behavior: "instant" });
  ensureDataForCurrentView();
}

function resetTreeFilters() {
  state.tree.region = "전체";
  state.tree.year = "전체";
  state.tree.tier = "전체";
  state.tree.group = "전체";
  state.tree.campus = "전체";
  state.tree.eligibility = "전체";
  state.tree.statKind = "전체";
  state.tree.unit = "전체";
  state.tree.sampleStatus = "전체";
  state.tree.onlyMyTrack = true;
  state.tree.query = "";
  state.tree.limit = 30;
  state.tree.prepRegion = "전체";
  state.tree.prepQuery = "";
  state.tree.prepLimit = 16;
}

async function handleRetryLoad(datasetKey) {
  if (datasetKey === "susi") {
    loadStatus.susi = { status: "loading", error: null };
    isLoadingChunks = true;
    render();
    try {
      await chunkLoader.ensureAllSusi();
      showToast("수시 공식 입결 데이터를 다시 불러왔어요.");
    } catch {
      showToast("수시 데이터 재시도에 실패했어요.");
    } finally {
      isLoadingChunks = false;
      render({ focusHeading: true });
    }
    return;
  }
  if (datasetKey === "jeongsi") {
    loadStatus.jeongsi = { status: "loading", error: null };
    isLoadingChunks = true;
    render();
    try {
      await chunkLoader.ensureJeongsi();
      showToast("정시 공식 입결 데이터를 다시 불러왔어요.");
    } catch {
      showToast("정시 데이터 재시도에 실패했어요.");
    } finally {
      isLoadingChunks = false;
      render({ focusHeading: true });
    }
    return;
  }
  const res = await retryCoreDataset(datasetKey, data, loadStatus, defaultFetchJson);
  if (res.ok) {
    showToast("데이터를 다시 불러왔어요.");
  } else {
    showToast("다시 불러오기에 실패했어요.");
  }
  render({ focusHeading: true });
}

function handleAction(target, eventType) {
  const action = target.getAttribute("data-action");
  if (!action) return;

  switch (action) {
    case "retry-load": {
      const key = target.getAttribute("data-dataset");
      if (key) handleRetryLoad(key);
      break;
    }
    case "tree-reset": {
      state.tree = structuredClone(DEFAULT_TREE_STATE);
      setView("tree");
      break;
    }
    case "enter-virtual-mode": {
      setView("home");
      break;
    }
    case "bu-search": {
      state.bottomup.query = target.value;
      updateDynamicArea();
      break;
    }
    case "bu-clear-search": {
      state.bottomup.query = "";
      const input = document.getElementById("bu-search-input");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "bu-select-target": {
      const univId = target.getAttribute("data-univ-id");
      const dept = target.getAttribute("data-dept");
      if (univId && dept) {
        state.bottomup.selectedTarget = { univId, dept };
        state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, jeongsi: null };
        render({ focusHeading: true });
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      break;
    }
    case "bu-select-track": {
      const kind = target.getAttribute("data-track-kind");
      const rowId = sanitizeRowId(target.value);
      if (kind && rowId) {
        if (!state.bottomup.selectedRowIds) state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, jeongsi: null };
        state.bottomup.selectedRowIds[kind] = rowId;
        updateDynamicArea({ restoreFocusSelector: `#bu-track-select-${kind}` });
      }
      break;
    }
    case "bu-jump-target": {
      const univId = target.getAttribute("data-univ-id");
      const dept = target.getAttribute("data-dept");
      if (univId && dept) {
        state.bottomup.selectedTarget = { univId, dept };
        state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, jeongsi: null };
        setView("bottomup");
      }
      break;
    }
    case "bu-clear-target": {
      state.bottomup.selectedTarget = null;
      state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, jeongsi: null };
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "tt-mode": {
      const mode = target.getAttribute("data-val");
      if (["susi", "jeongsi", "saenggibu"].includes(mode)) {
        state.techtree.mode = mode;
        render({ focusHeading: true });
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      break;
    }
    case "tt-susi-subj": {
      const subj = target.getAttribute("data-subj");
      const val = Number(target.getAttribute("data-val") || 0);
      if (subj in state.techtree.susiUpgrades) {
        state.techtree.susiUpgrades[subj] = Math.max(0, Math.min(2, val));
        render();
      }
      break;
    }
    case "tt-jeongsi-q": {
      const subj = target.getAttribute("data-subj");
      const delta = Number(target.getAttribute("data-delta") || 0);
      if (subj === "kor") {
        state.techtree.extraKor = Math.max(0, Math.min(6, (state.techtree.extraKor || 0) + delta));
        render();
      } else if (subj === "math") {
        state.techtree.extraMath = Math.max(0, Math.min(6, (state.techtree.extraMath || 0) + delta));
        render();
      }
      break;
    }
    case "cal-grade": {
      state.calendar.gradeFilter = normalizeGradeFilter(target.getAttribute("data-val"));
      render();
      break;
    }
    case "cal-month": {
      state.calendar.selectedMonth = normalizeMonth(target.getAttribute("data-month"), getCurrentMonth());
      render();
      break;
    }
    case "cal-step-month": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      state.calendar.selectedMonth = stepAcademicMonth(state.calendar.selectedMonth, delta);
      render();
      break;
    }
    case "cal-jump-now": {
      state.calendar.selectedMonth = getCurrentMonth();
      render();
      break;
    }
    case "holistic-univ": {
      state.holisticUnivFilter = target.getAttribute("data-val") || "전체";
      render();
      break;
    }
    case "tree-choose-path": {
      const chosen = target.getAttribute("data-val");
      state.tree.path = chosen;
      state.tree.susiType = null;
      resetTreeFilters();
      state.tree.step = chosen === "susi" ? "susi-type" : "input";
      state.view = "tree";
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      if (chunkLoader && chosen === "jeongsi") {
        chunkLoader.ensureJeongsi().catch(() => {});
      }
      break;
    }
    case "tree-choose-susi-type": {
      const sub = target.getAttribute("data-val");
      state.tree.path = "susi";
      state.tree.susiType = sub;
      resetTreeFilters();
      state.tree.step = hasTreeDataForSusiType(data.susi, sub, data.cutoffsMeta) ? "input" : "result";
      state.view = "tree";
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      if (chunkLoader && state.tree.step === "input") {
        chunkLoader.ensureSusiType(sub).catch(() => {});
      }
      break;
    }
    case "tree-toggle-strength": {
      const id = target.getAttribute("data-val");
      const idx = state.tree.hakjongStrengths.indexOf(id);
      if (idx >= 0) state.tree.hakjongStrengths.splice(idx, 1);
      else state.tree.hakjongStrengths.push(id);
      render();
      break;
    }
    case "tree-show-result": {
      state.tree.step = "result";
      state.tree.limit = 30;
      state.tree.tier = "전체";
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      ensureDataForCurrentView();
      break;
    }
    case "tree-edit-input": {
      state.tree.step = "input";
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "tree-back": {
      if (state.tree.step === "susi-type") {
        state.tree.step = "root";
        state.tree.path = null;
      } else if (state.tree.step === "input") {
        if (state.tree.path === "susi") {
          state.tree.step = "susi-type";
        } else {
          state.tree.step = "root";
          state.tree.path = null;
        }
      } else if (state.tree.step === "result") {
        if (state.tree.path === "susi" && !hasTreeDataForSusiType(data.susi, state.tree.susiType, data.cutoffsMeta)) {
          state.tree.step = "susi-type";
        } else {
          state.tree.step = "input";
        }
      }
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "tree-tier": {
      state.tree.tier = target.getAttribute("data-val");
      state.tree.limit = 30;
      updateDynamicArea();
      break;
    }
    case "tree-region": {
      state.tree.region = target.getAttribute("data-val");
      state.tree.limit = 30;
      render();
      break;
    }
    case "tree-year": {
      state.tree.year = target.value || "전체";
      state.tree.limit = 30;
      updateDynamicArea();
      break;
    }
    case "tree-group": {
      state.tree.group = target.value;
      state.tree.limit = 30;
      updateDynamicArea();
      break;
    }
    case "tree-track-toggle": {
      state.tree.onlyMyTrack = target.value === "mine";
      state.tree.limit = 30;
      updateDynamicArea();
      break;
    }
    case "tree-relax-track": {
      state.tree.onlyMyTrack = false;
      render();
      break;
    }
    case "tree-adv-filter": {
      const key = target.getAttribute("data-key");
      if (key) {
        state.tree[key] = target.value || "전체";
        state.tree.limit = 30;
        updateDynamicArea();
      }
      break;
    }
    case "tree-search": {
      state.tree.query = target.value;
      state.tree.limit = 30;
      updateDynamicArea();
      break;
    }
    case "tree-clear-search": {
      state.tree.query = "";
      state.tree.limit = 30;
      const input = document.getElementById("tree-result-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "tree-reset-filters": {
      resetTreeFilters();
      render();
      showToast("필터를 초기화했어요.");
      break;
    }
    case "tree-load-more": {
      state.tree.limit = (state.tree.limit || 30) + 30;
      updateDynamicArea();
      break;
    }
    case "tree-prep-region": {
      state.tree.prepRegion = target.getAttribute("data-val");
      state.tree.prepLimit = 16;
      render();
      break;
    }
    case "tree-prep-search": {
      state.tree.prepQuery = target.value;
      state.tree.prepLimit = 16;
      updateDynamicArea();
      break;
    }
    case "tree-prep-clear-search": {
      state.tree.prepQuery = "";
      state.tree.prepLimit = 16;
      const input = document.getElementById("tree-prep-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "tree-prep-reset": {
      state.tree.prepRegion = "전체";
      state.tree.prepQuery = "";
      state.tree.prepLimit = 16;
      render();
      break;
    }
    case "tree-prep-more": {
      state.tree.prepLimit = (state.tree.prepLimit || 16) + 24;
      updateDynamicArea();
      break;
    }
    case "tree-open-virtual-detail": {
      if (state.tree.path === "jeongsi") {
        state.jeongsiFilter.region = state.tree.region;
        state.jeongsiFilter.year = state.tree.year || "전체";
        state.jeongsiFilter.group = state.tree.group;
        state.jeongsiFilter.tier = state.tree.tier;
        state.jeongsiFilter.onlyMyTrack = state.tree.onlyMyTrack;
        state.jeongsiFilter.query = state.tree.query;
        setView("jeongsi");
      } else {
        const mappedAdm =
          state.tree.susiType === "실기·특기자"
            ? "실기"
            : ["교과", "학종", "논술", "실기"].includes(state.tree.susiType)
              ? state.tree.susiType
              : "전체";
        state.susiFilter.admType = mappedAdm;
        state.susiFilter.region = state.tree.region;
        state.susiFilter.year = state.tree.year || "전체";
        state.susiFilter.tier = state.tree.tier;
        state.susiFilter.onlyMyTrack = state.tree.onlyMyTrack;
        state.susiFilter.query = state.tree.query;
        setView("susi");
      }
      break;
    }
    case "set-scale": {
      // P0-03: 등급제 전환 시 기존 숫자의 조용한 재사용 금지! 체제별 별도 보존/재입력 요청
      const nextScale = target.getAttribute("data-val");
      const switched = switchGradeScale(state, nextScale);
      state.scale = switched.scale;
      state.gpa = switched.gpa;
      state.gpaByScale = switched.gpaByScale;
      if (switched.needsReinput) {
        showToast(`${state.scale}등급제로 바꿨어요. ${state.scale}등급제 내신을 새로 입력해 주세요.`);
      }
      render();
      break;
    }
    case "set-track": {
      state.track = target.getAttribute("data-val");
      render();
      break;
    }
    case "set-grade-year": {
      state.gradeYear = target.value;
      render();
      break;
    }
    case "step-gpa": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      const base = typeof state.gpa === "number" && Number.isFinite(state.gpa) ? state.gpa : state.scale === "5" ? 2.0 : 3.0;
      state.gpa = clampGpa(base + delta, state.scale);
      state.gpaByScale[state.scale] = state.gpa;
      if (state.scale === "5") state.conv.val5 = state.gpa;
      else state.conv.val9 = state.gpa;
      render();
      break;
    }
    case "input-gpa": {
      const maxGpa = state.scale === "5" ? 5.0 : 9.0;
      const v = parseFloat(target.value);
      if (eventType === "input") {
        if (target.value === "") {
          state.gpa = null;
          state.gpaByScale[state.scale] = null;
          updateDynamicArea();
        } else if (Number.isFinite(v) && v >= 1.0 && v <= maxGpa) {
          state.gpa = Math.round(v * 100) / 100;
          state.gpaByScale[state.scale] = state.gpa;
          if (state.scale === "5") state.conv.val5 = state.gpa;
          else state.conv.val9 = state.gpa;
          updateDynamicArea();
        }
      } else if (eventType === "change") {
        if (target.value === "") {
          state.gpa = null;
          state.gpaByScale[state.scale] = null;
          updateDynamicArea();
        } else if (!Number.isFinite(v)) {
          target.value = typeof state.gpa === "number" ? state.gpa.toFixed(2) : "";
        } else {
          const clamped = clampGpa(v, state.scale);
          if (Math.abs(clamped - v) > 0.001) {
            showToast(`${state.scale}등급제는 1.00 ~ ${maxGpa.toFixed(2)} 사이로 입력해 주세요.`);
          }
          state.gpa = clamped;
          state.gpaByScale[state.scale] = state.gpa;
          if (state.scale === "5") state.conv.val5 = state.gpa;
          else state.conv.val9 = state.gpa;
          target.value = state.gpa.toFixed(2);
          updateDynamicArea();
        }
      }
      break;
    }
    case "jump-susi-tier": {
      state.susiFilter.tier = target.getAttribute("data-tier") || "전체";
      state.susiFilter.limit = 40;
      setView("susi");
      break;
    }
    case "susi-region": {
      state.susiFilter.region = target.getAttribute("data-val");
      state.susiFilter.limit = 40;
      state.susiFilter.showAllPending = false;
      render();
      break;
    }
    case "susi-adm-type": {
      state.susiFilter.admType = target.value;
      state.susiFilter.limit = 40;
      render();
      break;
    }
    case "susi-year": {
      state.susiFilter.year = target.value || "전체";
      state.susiFilter.limit = 40;
      updateDynamicArea();
      break;
    }
    case "susi-track-toggle": {
      state.susiFilter.onlyMyTrack = target.value === "mine";
      state.susiFilter.limit = 40;
      render();
      break;
    }
    case "susi-relax-track": {
      state.susiFilter.onlyMyTrack = false;
      render();
      break;
    }
    case "susi-adv-filter": {
      const key = target.getAttribute("data-key");
      if (key) {
        state.susiFilter[key] = target.value || "전체";
        state.susiFilter.limit = 40;
        updateDynamicArea();
      }
      break;
    }
    case "susi-tier": {
      state.susiFilter.tier = target.value;
      state.susiFilter.limit = 40;
      render();
      break;
    }
    case "susi-tier-btn": {
      state.susiFilter.tier = target.getAttribute("data-val");
      state.susiFilter.limit = 40;
      render();
      break;
    }
    case "susi-search": {
      state.susiFilter.query = target.value;
      state.susiFilter.limit = 40;
      updateDynamicArea();
      break;
    }
    case "susi-clear-search": {
      state.susiFilter.query = "";
      state.susiFilter.limit = 40;
      const input = document.getElementById("susi-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "susi-reset-filters": {
      state.susiFilter = { ...DEFAULT_STATE.susiFilter };
      render();
      showToast("수시 필터를 초기화했어요.");
      break;
    }
    case "susi-load-more": {
      state.susiFilter.limit = (state.susiFilter.limit || 40) + 40;
      updateDynamicArea();
      break;
    }
    case "susi-show-all-pending": {
      state.susiFilter.showAllPending = true;
      updateDynamicArea();
      break;
    }
    case "step-pct": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      state.pct = clampPct(state.pct + delta);
      render();
      break;
    }
    case "input-pct": {
      const v = parseFloat(target.value);
      if (eventType === "input") {
        if (Number.isFinite(v) && v >= 0 && v <= 100) {
          state.pct = clampPct(v);
          updateDynamicArea();
        }
      } else if (eventType === "change") {
        if (!Number.isFinite(v)) {
          target.value = state.pct.toFixed(1);
        } else {
          const clamped = clampPct(v);
          if (Math.abs(clamped - v) > 0.05) {
            showToast("백분위는 0 ~ 100 사이로 입력해 주세요.");
          }
          state.pct = clamped;
          target.value = state.pct.toFixed(1);
          updateDynamicArea();
        }
      }
      break;
    }
    case "set-eng": {
      state.engGrade = Number(target.value);
      updateDynamicArea();
      break;
    }
    case "subj-pct": {
      const subj = target.getAttribute("data-subj");
      const v = parseFloat(target.value);
      if (Number.isFinite(v) && v >= 0 && v <= 100) {
        state.subjPct[subj] = v;
        state.pct = clampPct((state.subjPct.kor + state.subjPct.math + state.subjPct.inq) / 3);
        const pctInput = document.getElementById("jeongsi-pct-input") || document.getElementById("tree-pct-input");
        if (pctInput) pctInput.value = state.pct.toFixed(1);
        updateDynamicArea();
      } else if (eventType === "change") {
        target.value = String(state.subjPct[subj]);
      }
      break;
    }
    case "jeongsi-region": {
      state.jeongsiFilter.region = target.getAttribute("data-val");
      state.jeongsiFilter.limit = 40;
      state.jeongsiFilter.showAllPending = false;
      render();
      break;
    }
    case "jeongsi-group": {
      state.jeongsiFilter.group = target.value;
      state.jeongsiFilter.limit = 40;
      render();
      break;
    }
    case "jeongsi-year": {
      state.jeongsiFilter.year = target.value || "전체";
      state.jeongsiFilter.limit = 40;
      updateDynamicArea();
      break;
    }
    case "jeongsi-track-toggle": {
      state.jeongsiFilter.onlyMyTrack = target.value === "mine";
      state.jeongsiFilter.limit = 40;
      render();
      break;
    }
    case "jeongsi-relax-track": {
      state.jeongsiFilter.onlyMyTrack = false;
      render();
      break;
    }
    case "jeongsi-adv-filter": {
      const key = target.getAttribute("data-key");
      if (key) {
        state.jeongsiFilter[key] = target.value || "전체";
        state.jeongsiFilter.limit = 40;
        updateDynamicArea();
      }
      break;
    }
    case "jeongsi-tier": {
      state.jeongsiFilter.tier = target.value;
      state.jeongsiFilter.limit = 40;
      render();
      break;
    }
    case "jeongsi-tier-btn": {
      state.jeongsiFilter.tier = target.getAttribute("data-val");
      state.jeongsiFilter.limit = 40;
      render();
      break;
    }
    case "jeongsi-search": {
      state.jeongsiFilter.query = target.value;
      state.jeongsiFilter.limit = 40;
      updateDynamicArea();
      break;
    }
    case "jeongsi-clear-search": {
      state.jeongsiFilter.query = "";
      state.jeongsiFilter.limit = 40;
      const input = document.getElementById("jeongsi-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "jeongsi-reset-filters": {
      state.jeongsiFilter = { ...DEFAULT_STATE.jeongsiFilter };
      render();
      showToast("정시 필터를 초기화했어요.");
      break;
    }
    case "jeongsi-load-more": {
      state.jeongsiFilter.limit = (state.jeongsiFilter.limit || 40) + 40;
      updateDynamicArea();
      break;
    }
    case "jeongsi-show-all-pending": {
      state.jeongsiFilter.showAllPending = true;
      updateDynamicArea();
      break;
    }
    case "conv-mode": {
      state.conv.mode = target.getAttribute("data-val");
      render();
      break;
    }
    case "conv-step": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      if (state.conv.mode === "5to9") {
        state.conv.val5 = clampGpa(state.conv.val5 + delta, "5");
      } else {
        state.conv.val9 = clampGpa(state.conv.val9 + delta, "9");
      }
      render();
      break;
    }
    case "conv-input-5": {
      const v = parseFloat(target.value);
      if (eventType === "input") {
        if (Number.isFinite(v) && v >= 1 && v <= 5) {
          state.conv.val5 = Math.round(v * 100) / 100;
          updateDynamicArea();
        }
      } else if (eventType === "change") {
        const clamped = Number.isFinite(v) ? clampGpa(v, "5") : state.conv.val5;
        state.conv.val5 = clamped;
        target.value = clamped.toFixed(2);
        updateDynamicArea();
      }
      break;
    }
    case "conv-input-9": {
      const v = parseFloat(target.value);
      if (eventType === "input") {
        if (Number.isFinite(v) && v >= 1 && v <= 9) {
          state.conv.val9 = Math.round(v * 100) / 100;
          updateDynamicArea();
        }
      } else if (eventType === "change") {
        const clamped = Number.isFinite(v) ? clampGpa(v, "9") : state.conv.val9;
        state.conv.val9 = clamped;
        target.value = clamped.toFixed(2);
        updateDynamicArea();
      }
      break;
    }
    case "conv-rank": {
      const v = parseInt(target.value, 10);
      if (Number.isFinite(v) && v >= 1) {
        state.conv.rank = v;
        updateDynamicArea();
      } else if (eventType === "change") {
        target.value = String(state.conv.rank);
      }
      break;
    }
    case "conv-tie": {
      const v = parseInt(target.value, 10);
      if (Number.isFinite(v) && v >= 1) {
        state.conv.tieCount = v;
        updateDynamicArea();
      } else if (eventType === "change") {
        target.value = String(state.conv.tieCount || 1);
      }
      break;
    }
    case "conv-total": {
      const v = parseInt(target.value, 10);
      if (Number.isFinite(v) && v >= 1) {
        state.conv.total = v;
        updateDynamicArea();
      } else if (eventType === "change") {
        target.value = String(state.conv.total);
      }
      break;
    }
    case "conv-unrecorded": {
      state.conv.unrecorded = Boolean(target.checked);
      render();
      break;
    }
    case "apply-conv-to-susi": {
      state.scale = target.getAttribute("data-scale") === "9" ? "9" : "5";
      state.gpa = Number(target.getAttribute("data-gpa"));
      state.gpaByScale[state.scale] = state.gpa;
      setView("susi");
      showToast(`${state.scale}등급제 ${state.gpa.toFixed(2)}등급으로 수시 입결 탐색을 열었어요.`);
      break;
    }
    case "strat-set": {
      const key = target.getAttribute("data-key");
      const val = target.getAttribute("data-val");
      state.strategy[key] = val;
      render();
      break;
    }
    case "strat-toggle": {
      const key = target.getAttribute("data-key");
      state.strategy[key] = !state.strategy[key];
      render();
      break;
    }
    case "strat-career-count": {
      state.strategy.careerElectivesCount = Number(target.value);
      render();
      break;
    }
    case "toggle-save": {
      const id = sanitizeRowId(target.getAttribute("data-id"));
      if (!id) return;
      const idx = state.savedIds.indexOf(id);
      if (idx >= 0) {
        state.savedIds.splice(idx, 1);
        showToast("요약 카드에서 뺐어요.");
      } else {
        if (state.savedIds.length >= 8) {
          showToast("요약 카드에는 최대 8개까지 담을 수 있어요.");
          return;
        }
        state.savedIds.push(id);
        showToast(`요약 카드에 담았어요 (${state.savedIds.length}/8)`);
      }
      const focusSel = `[data-action="toggle-save"][data-id="${id}"]`;
      if (state.view === "susi" || state.view === "jeongsi" || state.view === "tree" || state.view === "bottomup") {
        updateDynamicArea({ restoreFocusSelector: focusSel });
      } else {
        render();
      }
      break;
    }
    case "toggle-compare": {
      const id = sanitizeRowId(target.getAttribute("data-id"));
      if (!id) return;
      const idx = state.compareIds.indexOf(id);
      if (idx >= 0) {
        state.compareIds.splice(idx, 1);
        showToast("비교 목록에서 뺐어요.");
      } else {
        if (state.compareIds.length >= 4) {
          showToast("비교는 최대 4개까지 담을 수 있어요.");
          return;
        }
        state.compareIds.push(id);
        showToast(`비교 목록에 담았어요 (${state.compareIds.length}/4 · 요약·비교 탭에서 확인)`);
      }
      const focusSel = `[data-action="toggle-compare"][data-id="${id}"]`;
      if (state.view === "susi" || state.view === "jeongsi" || state.view === "tree") {
        updateDynamicArea({ restoreFocusSelector: focusSel });
      } else {
        render();
      }
      break;
    }
    case "clear-saved": {
      state.savedIds = [];
      render();
      showToast("담아둔 대학 목록을 비웠어요.");
      break;
    }
    case "toggle-share-saved-ids": {
      state.shareOptions.includeSavedIds = Boolean(target.checked);
      render();
      break;
    }
    case "toggle-share-sensitive": {
      state.shareOptions.includeSensitiveProfile = Boolean(target.checked);
      render();
      break;
    }
    case "toggle-persist-scores": {
      state.persistSensitiveScores = Boolean(target.checked);
      persistState();
      showToast(state.persistSensitiveScores ? "이 기기에 성적 입력을 기억해요." : "성적 영구 저장을 껐어요.");
      render();
      break;
    }
    case "clear-all-data": {
      try {
        localStorage.removeItem(STORAGE_KEY);
        for (const k of LEGACY_STORAGE_KEYS) localStorage.removeItem(k);
      } catch {
        // ignore
      }
      state = structuredClone(DEFAULT_STATE);
      state.gpa = null;
      state.gpaByScale = { "5": null, "9": null };
      state.savedIds = [];
      state.compareIds = [];
      render({ focusHeading: true });
      showToast("내 성적과 저장 기록을 모두 지웠어요.");
      break;
    }
    case "apply-shared-to-local": {
      state.isSharedPreview = false;
      state.sharedLinkMeta = null;
      localBackupState = null;
      persistState();
      history.replaceState(null, "", "#summary");
      render();
      showToast("공유 목록을 내 저장소에 반영했어요.");
      break;
    }
    case "exit-shared-preview": {
      if (localBackupState) {
        state = structuredClone(localBackupState);
        localBackupState = null;
      } else {
        state.isSharedPreview = false;
      }
      state.view = "summary";
      history.replaceState(null, "", "#summary");
      render({ focusHeading: true });
      showToast("내 기존 저장 상태로 돌아왔어요.");
      break;
    }
    case "dismiss-clipboard-fallback": {
      state.clipboardFallbackText = "";
      render();
      break;
    }
    case "print-summary": {
      window.print();
      break;
    }
    case "copy-share-url": {
      // 기본 공유: 성적·학년·영어·계열 제외 (P1-05)
      const url = buildShareUrl(`${window.location.origin}${window.location.pathname}`, state, {
        includeSavedIds: state.shareOptions?.includeSavedIds !== false,
        includeSensitiveProfile: false,
      });
      copyToClipboard(url, "성적이 제외된 기본 공유 링크를 복사했어요!");
      break;
    }
    case "confirm-copy-sensitive-share": {
      // 민감 성적 포함: 사용자가 체크박스로 포함 항목 및 위험 확인 후 별도 버튼 클릭 시에만 발행
      const url = buildShareUrl(`${window.location.origin}${window.location.pathname}`, state, {
        includeSavedIds: state.shareOptions?.includeSavedIds !== false,
        includeSensitiveProfile: true,
      });
      copyToClipboard(url, "성적 포함 공유 링크를 복사했어요. 전달 범위에 주의해 주세요.");
      break;
    }
    case "copy-summary-text": {
      const savedItems = getSavedEvaluatedItems(state, data);
      const strategyResult = evaluateStrategy(
        {
          scale: state.scale,
          gpa: state.gpa,
          gradeYear: state.gradeYear,
          track: state.track,
          ...state.strategy,
        },
        data.inquiry2028
      );
      const text = buildSummaryMarkdown({
        profile: state,
        savedItems,
        strategyResult,
        includeProfile: state.shareOptions?.includeSensitiveProfile === true,
      });
      copyToClipboard(text, "요약 텍스트를 복사했어요!");
      break;
    }
    case "copy-compare-csv": {
      const items = getCompareEvaluatedItems(state, data);
      const csv = buildComparisonCsv(items);
      copyToClipboard(csv, "비교 결과 CSV를 복사했어요!");
      break;
    }
    case "download-compare-csv": {
      const items = getCompareEvaluatedItems(state, data);
      const csv = buildComparisonCsv(items);
      try {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ipsi-coach-compare-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast("비교 CSV 파일을 내려받았어요.");
      } catch {
        state.clipboardFallbackText = csv;
        render();
        showToast("자동 다운로드가 차단되어 아래 복사 영역에 CSV를 표시했어요.");
      }
      break;
    }
    default:
      break;
  }
}

async function copyToClipboard(text, successMsg) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error("clipboard_unavailable");
    }
    state.clipboardFallbackText = "";
    showToast(successMsg);
  } catch {
    // 클립보드 차단 환경에서도 앱이 살아 있고 수동 복사 UI 제공 (P1-05)
    state.clipboardFallbackText = text;
    if (state.view === "summary") {
      render();
    }
    showToast("클립보드 자동 복사가 차단되었어요. 화면의 복사 영역에서 직접 복사해 주세요.");
  }
}

/**
 * 용어사전 렌더링: DOM API + textContent로 안전 생성 (P1-06)
 */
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

function setupGlossaryModal() {
  const modal = document.getElementById("glossary-modal");
  const openBtn = document.getElementById("open-glossary-btn");
  const closeBtn = document.getElementById("close-glossary-btn");
  const searchInput = document.getElementById("glossary-search");

  renderGlossaryItems("");

  function openModal() {
    lastModalTrigger =
      document.activeElement && document.activeElement !== document.body ? document.activeElement : openBtn;
    modal.hidden = false;
    if (searchInput) {
      searchInput.value = "";
      renderGlossaryItems("");
      searchInput.focus();
    } else {
      closeBtn?.focus();
    }
  }

  function closeModal() {
    modal.hidden = true;
    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
  }

  openBtn?.addEventListener("click", openModal);
  closeBtn?.addEventListener("click", closeModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  searchInput?.addEventListener("input", () => {
    renderGlossaryItems(searchInput.value);
  });

  document.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === "Tab") {
      const focusables = modal.querySelectorAll('button, input, a, [tabindex]:not([tabindex="-1"])');
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
}

function setupEvents() {
  window.addEventListener("hashchange", () => {
    const rawHash = window.location.hash || "";
    if (rawHash.startsWith("#share=")) return;
    const hashView = rawHash.replace(/^#/, "") || "tree";
    if (VALID_VIEWS.includes(hashView) && hashView !== state.view) {
      setView(hashView, false);
    }
  });

  document.addEventListener("compositionstart", () => {
    isComposing = true;
  });

  document.addEventListener("compositionend", (e) => {
    isComposing = false;
    const actionEl = e.target?.closest?.("[data-action]");
    if (actionEl && actionEl.tagName === "INPUT") {
      handleAction(actionEl, "input");
    }
  });

  document.addEventListener("click", (e) => {
    const navEl = e.target.closest("[data-nav]");
    if (navEl) {
      setView(navEl.getAttribute("data-nav"));
      return;
    }
    const actionEl = e.target.closest("[data-action]");
    if (actionEl && actionEl.tagName === "BUTTON") {
      handleAction(actionEl, "click");
    }
  });

  document.addEventListener("change", (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (actionEl && (actionEl.tagName === "SELECT" || actionEl.tagName === "INPUT")) {
      handleAction(actionEl, "change");
    }
  });

  document.addEventListener("input", (e) => {
    if (isComposing) return;
    const actionEl = e.target.closest("[data-action]");
    if (actionEl && actionEl.tagName === "INPUT" && actionEl.type !== "checkbox") {
      handleAction(actionEl, "input");
    }
  });
}

async function init() {
  setupGlossaryModal();
  setupEvents();

  // P1-05: 개별 데이터셋 독립 로드(Promise.allSettled) -> 달력 단독 404 등이 전체 앱을 막지 않음!
  await loadCoreDatasets(data, loadStatus, defaultFetchJson);
  chunkLoader = createChunkLoader(data, defaultFetchJson, loadStatus);

  render();
  await ensureDataForCurrentView();
}

init();
