import { GLOSSARY } from "./core/glossary.js";
import {
  switchGradeScale,
  validateRankInputs,
  validateAverageGradeInput,
  convert5To9Range,
  convert9To5Range,
} from "./core/converter.js";
import { matchUnifiedSearch, getOrBuildUnivMap, parseNaturalQuery } from "./core/search.js";
import {
  buildShareUrl,
  decodeShareState,
  buildSummaryMarkdown,
  buildConsultationCopyText,
  getSummaryCompareCounts,
} from "./core/summary.js";
import { buildComparisonCsv, getComparisonCsvFilename } from "./core/compare.js";
import { evaluateStrategy } from "./core/strategy.js";
import { sanitizeStoredState, sanitizeRowId } from "./core/security.js";
import { renderHomeView, renderHomeLiveSection } from "./views/homeView.js";
import {
  renderTreeView,
  renderTreeInputHint,
  renderMuGradeHint,
  renderTreeResultDynamicArea,
  renderRootQuickSearchResults,
  renderRootQuickConverterResult,
} from "./views/treeView.js";
import { hasTreeDataForSusiType, buildGradeGuideRecommendation } from "./core/tree.js";
import {
  createChunkLoader,
  createInitialLoadStatus,
  loadCoreDatasets,
  retryCoreDataset,
  defaultFetchJson,
} from "./core/dataLoader.js";
import {
  buildTargetReverseProfile,
  buildDetailHash,
  parseDetailHash,
} from "./core/bottomup.js";
import { createOfficial2027Loader } from "./core/officialRequirements2027.js";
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
  renderAiView,
  renderAiSearchResults,
  renderAiAnalysisDynamic,
  buildAiStudentInputFromState,
} from "./views/aiView.js";
import { renderScoreComparisonTableSection } from "./views/scoreTableView.js";
import {
  computeAdmissionMetrics,
  generateJudgmentSync,
  buildAiExportJson,
  buildExternalAiPrompt,
  getAiExportJsonFilename,
} from "./core/aiJudge.js";
import {
  renderSummaryView,
  renderCompareQuickResults,
  getSavedEvaluatedItems,
  getCompareEvaluatedItems,
} from "./views/summaryView.js";
import { DEFAULT_SAMPLE_COURSES } from "./core/englishImpact.js";
import {
  renderEnglishImpactView,
  renderEnglishImpactResultsOnly,
} from "./views/englishImpactView.js";
import {
  renderLampTreeView,
  mountLampTreeView,
} from "./views/lampTreeView.js";
import { renderMyScoreView, mountMyScoreView } from "./views/myScoreView.js";
import { renderFindView, mountFindView } from "./views/findView.js";
import { renderReportView, mountReportView } from "./views/reportView.js";
import { updateScoreStripDom, renderSourceModalBodyHtml } from "./views/v2Shell.js";
import { hasAnyEnteredScore } from "./core/lampStore.js";

const STORAGE_KEY = "ipsi_coach_state_v3";
const LEGACY_STORAGE_KEYS = ["ipsi_coach_state_v2", "ipsi_coach_state_v1"];
const V2_VIEWS = new Set(["my", "lamptree", "find", "report"]);
const VALID_VIEWS = ["my", "lamptree", "find", "report", "tree", "ai", "bottomup", "english", "techtree", "calendar", "home", "susi", "jeongsi", "converter", "strategy", "summary"];
const SEARCH_INPUT_ACTIONS = new Set([
  "root-conv-input-9",
  "root-conv-input-5",
  "st-query",
  "st-gpa",
  "st-pct",
  "ai-search",
  "bu-search",
  "root-quick-search",
  "susi-search",
  "jeongsi-search",
  "tree-search",
  "tree-prep-search",
  "compare-quick-search",
]);

const DEFAULT_TREE_STATE = {
  step: "root",
  path: null,
  susiType: null,
  hakjongStrengths: [],
  quickQuery: "",
  quickLimit: 12,
  beginnerIntent: "",
  beginnerInterest: "stem",
  beginnerStep: 1,
  gradeStep: 1,
  gradeRoute: "susi_gyogwa",
  gradeRegion: "전체",
  region: "전체",
  year: "전체",
  tier: "전체",
  group: "전체",
  campus: "전체",
  eligibility: "전체",
  statKind: "전체",
  unit: "전체",
  sampleStatus: "전체",
  onlyMyTrack: false,
  query: "",
  limit: 30,
  prepRegion: "전체",
  prepQuery: "",
  prepLimit: 16,
};

const DEFAULT_STATE = {
  view: "tree",
  tree: structuredClone(DEFAULT_TREE_STATE),
  ai: {
    query: "",
    searchLimit: 12,
    selectedTarget: null,
    csatGrades: { kor: null, math: null, eng: null, inq1: null, inq2: null, hist: null },
    exportFallbackText: "",
  },
  scoreTable: {
    query: "",
    region: "전체",
    admissionType: "교과",
    year: "2026",
    includeRestricted: false,
    limit: 60,
  },
  quickConv: {
    direction: null,
    input9: "",
    input5: "",
  },
  bottomup: {
    query: "",
    searchLimit: 24,
    selectedTarget: null,
    entryOrigin: "direct", // "direct" | "beginner"
    lastChangeNotice: "",
    recommendationClauseChoice: null,
    pendingRowId: null,
    selectedRowIds: { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null },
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
  englishImpact: {
    univId: "u_137",
    courses: DEFAULT_SAMPLE_COURSES.map((c) => ({ ...c })),
  },
  holisticUnivFilter: "전체",
  // P1-05 & 벤치마크24 & 2단계: 등급제·성적을 임의 기본값(5등급제 등)으로 채우지 않고 null로 둔다.
  scale: null,
  gradeYear: "",
  track: "",
  gpa: null,
  gpaByScale: { "5": null, "9": null },
  pct: null,
  engGrade: null,
  subjPct: { kor: null, math: null, inq: null },
  isExampleScoreMode: false,
  savedIds: [],
  compareIds: [],
  compareQuickQuery: "",
  persistSensitiveScores: false,
  isSharedPreview: false,
  sharedLinkMeta: null,
  shareOptions: {
    includeSavedIds: true,
    includeSensitiveProfile: false,
    includeSensitiveInText: false,
    includeSensitiveInPrint: false,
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
    onlyMyTrack: false,
    query: "",
    limit: 20,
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
    onlyMyTrack: false,
    query: "",
    limit: 20,
    showAllPending: false,
  },
  conv: {
    mode: "rank",
    rankSystem: "9",
    val5: 2.1,
    val9: 3.1,
    val5Input: "2.10",
    val9Input: "3.10",
    rank: 20,
    total: 178,
    tieCount: 1,
    rankInput: "20",
    tieInput: "1",
    totalInput: "178",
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

function getDefaultV2View() {
  return hasAnyEnteredScore() ? "find" : "my";
}

function loadInitialState() {
  const { raw, blocked } = readStorageRaw();
  let merged = structuredClone(DEFAULT_STATE);
  merged.view = getDefaultV2View();
  merged.storageBlocked = blocked;

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const { state: clean } = sanitizeStoredState(parsed, DEFAULT_STATE);
      merged = {
        ...clean,
        view: getDefaultV2View(),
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

  // 공유 링크 감지 (#share=... 우선, 구형 ?... 호환 열람)
  // P1-05: 공유 열람 시 기본값 예시 성적이 섞이지 않도록 민감 필드는 링크에 있는 값만 반영, 없으면 null 유지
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
      merged.isExampleScoreMode = false;
      // 성적 제외 링크를 빈 브라우저에서 열었을 때 기본 예시 값이 화면에 들어가지 않도록 초기화
      merged.gpa = null;
      merged.gpaByScale = { "5": null, "9": null };
      merged.pct = null;
      merged.engGrade = null;
      merged.gradeYear = "";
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
      } else {
        merged.savedIds = [];
      }
      merged.view = "summary";
    }
  }

  const detailParsed = parseDetailHash(rawHash);
  if (detailParsed) {
    merged.view = "bottomup";
    merged.bottomup.selectedTarget = detailParsed.target;
    merged.bottomup.entryOrigin = detailParsed.origin;
    merged.bottomup.pendingRowId = detailParsed.rowId;
  } else {
    const hashView = rawHash.replace(/^#/, "");
    if (VALID_VIEWS.includes(hashView)) {
      merged.view = hashView;
    }
  }

  return merged;
}

/**
 * 저장소 영속화 (P1-05 / P1-06)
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
    if (state.persistSensitiveScores && !state.isExampleScoreMode) {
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

function closeNavMoreMenu() {
  for (const id of ["nav-more-menu", "mobile-more-menu"]) {
    const more = document.getElementById(id);
    if (more && more.open) more.open = false;
  }
}

function updateNavIndicators() {
  const counts = getSummaryCompareCounts(state);
  const countTooltip = `요약 ${counts.savedCount}건 · 비교 ${counts.effectiveCompareCount}건`;
  const navCount = document.getElementById("nav-saved-count");
  const mobileCount = document.getElementById("mobile-saved-count");
  if (navCount) {
    navCount.textContent = String(counts.badgeCount);
    navCount.setAttribute("title", countTooltip);
  }
  if (mobileCount) {
    mobileCount.textContent = String(counts.badgeCount);
    mobileCount.setAttribute("title", countTooltip);
  }
  const buTopCompare = document.getElementById("bu-top-compare-count");
  if (buTopCompare) buTopCompare.textContent = String(counts.effectiveCompareCount);
  const buFooterLabel = document.getElementById("bu-footer-summary-label");
  if (buFooterLabel) {
    buFooterLabel.textContent = `요약·비교함 보기 (저장 ${counts.savedCount} · 비교 ${counts.effectiveCompareCount})`;
  }
  const treeSummarySpan = document.querySelector(".tree-result-footer-actions [data-nav='summary'] span");
  if (treeSummarySpan && state.view === "tree") {
    treeSummarySpan.textContent = `요약·비교 카드 보기 (요약 ${counts.savedCount} · 비교 ${counts.effectiveCompareCount})`;
  }

  document.querySelectorAll("[data-nav]").forEach((btn) => {
    const target = btn.getAttribute("data-nav");
    const isActive = target === state.view;
    if (
      btn.classList.contains("nav-tab") ||
      btn.classList.contains("tabbar-item") ||
      btn.classList.contains("nav-more-item") ||
      btn.classList.contains("v2-nav-btn") ||
      btn.classList.contains("v2-mtab-btn") ||
      btn.classList.contains("v2-more-item")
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

  if (isLoadingChunks && needsChunksForView()) {
    main.textContent = "";
    const box = document.createElement("div");
    box.className = "card loading-box";
    const h = document.createElement("h2");
    h.className = "section-title no-margin";
    h.textContent = "입결 자료를 검증하며 불러오고 있어요…";
    const p = document.createElement("p");
    p.className = "source-caption mt-8";
    p.textContent = "전국 대학 분할 데이터를 스키마·행수 검증 후 표시합니다.";
    box.append(h, p);
    main.append(box);
    updateNavIndicators();
    return;
  }

  let html = "";
  switch (state.view) {
    case "my":
      html = renderMyScoreView(data);
      break;
    case "find":
      html = renderFindView(data);
      break;
    case "report":
      html = renderReportView(data);
      break;
    case "ai":
      html = renderAiView(state, data);
      break;
    case "bottomup":
      html = renderBottomupView(state, data);
      break;
    case "english":
      html = renderEnglishImpactView(state, data);
      break;
    case "techtree":
      html = renderTechtreeView(state, data);
      break;
    case "lamptree":
      html = renderLampTreeView(data);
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
  const v2Callbacks = {
    onNavigate: (viewName) => setView(viewName),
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
  if (state.view === "lamptree") {
    mountLampTreeView(main, data, v2Callbacks);
  } else if (state.view === "my") {
    mountMyScoreView(main, data, v2Callbacks);
  } else if (state.view === "find") {
    mountFindView(main, data, v2Callbacks);
  } else if (state.view === "report") {
    mountReportView(main, data, v2Callbacks);
  }
  updateNavIndicators();
  persistState();

  // P2-08: 달력·환산 모드 전환·선택기 등 인터랙션 후 포커스가 BODY로 빠지지 않도록 복원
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

function updateDynamicArea(options = {}) {
  const { restoreFocusSelector, srMessage } = options;

  if (state.view === "tree") {
    if (state.tree.step === "root") {
      syncRootQuickConverterDom();
      const stArea = document.getElementById("root-score-table");
      if (stArea) stArea.innerHTML = renderScoreComparisonTableSection(state, data);
      const quickArea = document.getElementById("root-quick-results");
      if (quickArea) quickArea.innerHTML = renderRootQuickSearchResults(state, data);
      const qClear = document.getElementById("root-quick-clear");
      if (qClear) qClear.hidden = !state.tree.quickQuery;
    } else if (state.tree.step === "grade-guide") {
      const muHint = document.getElementById("mu-grade-hint");
      if (muHint) muHint.textContent = renderMuGradeHint(state);
    } else if (state.tree.step === "input") {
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
      if (summaryBtn) {
        const counts = getSummaryCompareCounts(state);
        summaryBtn.textContent = `요약·비교 카드 보기 (요약 ${counts.savedCount} · 비교 ${counts.effectiveCompareCount})`;
      }
      const h2 = area?.querySelector("h2");
      if (h2) announceSr(h2.textContent || "");
    }
  } else if (state.view === "ai") {
    const stArea = document.getElementById("ai-score-table");
    if (stArea) stArea.innerHTML = renderScoreComparisonTableSection(state, data);
    const searchArea = document.getElementById("ai-search-results");
    if (searchArea) searchArea.innerHTML = renderAiSearchResults(state, data);
    const clearBtn = document.getElementById("ai-search-clear");
    if (clearBtn) clearBtn.hidden = !state.ai?.query;
    const analysisArea = document.getElementById("ai-analysis-dynamic");
    if (analysisArea) analysisArea.innerHTML = renderAiAnalysisDynamic(state, data);
  } else if (state.view === "bottomup") {
    if (state.bottomup.selectedTarget) {
      const area = document.getElementById("bottomup-cards-dynamic");
      if (area) {
        const profile = buildTargetReverseProfile(state.bottomup.selectedTarget, state, data);
        if (profile) area.innerHTML = renderBottomupCardsOnly(profile, state);
      }
      document.querySelectorAll('[data-action="toggle-compare"]').forEach((btn) => {
        const bid = sanitizeRowId(btn.getAttribute("data-id"));
        const on = Boolean(bid && state.compareIds.includes(bid));
        btn.classList.toggle("is-compared", on);
        if (btn.closest('[data-beginner-summary="true"]') || btn.hasAttribute("data-doc-top-compare")) {
          btn.textContent = on ? "비교함에 담김 ✓" : "비교함에 담기";
        } else {
          btn.textContent = on ? "비교 중 ✓" : "비교 담기";
        }
        btn.setAttribute("aria-pressed", String(on));
      });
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
  } else if (state.view === "summary") {
    const area = document.getElementById("compare-quick-results");
    if (area) area.innerHTML = renderCompareQuickResults(state, data);
    const clearBtn = document.getElementById("compare-quick-clear");
    if (clearBtn) clearBtn.hidden = !state.compareQuickQuery;
  } else if (state.view === "converter") {
    const area = document.getElementById("converter-dynamic-area");
    if (area) area.innerHTML = renderConverterResultSection(state);
    // 입력 오류 시 aria-invalid 동기화 (P0-03)
    syncConverterInvalidAttributes();
  }

  updateNavIndicators();
  persistState();

  if (restoreFocusSelector) {
    const el = document.querySelector(restoreFocusSelector);
    if (el && typeof el.focus === "function") {
      el.focus({ preventScroll: true });
    }
  }
  if (srMessage) {
    announceSr(srMessage);
  }
}

function syncConverterInvalidAttributes() {
  if (state.conv.mode === "rank") {
    const check = state.conv.unrecorded
      ? { errors: {} }
      : validateRankInputs(state.conv.rankInput, state.conv.totalInput, state.conv.tieInput);
    const elR = document.getElementById("conv-rank");
    const elT = document.getElementById("conv-tie");
    const elN = document.getElementById("conv-total");
    if (elR) elR.setAttribute("aria-invalid", String(Boolean(check.errors?.rank)));
    if (elT) elT.setAttribute("aria-invalid", String(Boolean(check.errors?.tieCount)));
    if (elN) elN.setAttribute("aria-invalid", String(Boolean(check.errors?.total)));
  } else if (state.conv.mode === "5to9") {
    const check = validateAverageGradeInput(state.conv.val5Input, "5");
    const el = document.getElementById("conv-val5");
    if (el) el.setAttribute("aria-invalid", String(!check.valid));
  } else if (state.conv.mode === "9to5") {
    const check = validateAverageGradeInput(state.conv.val9Input, "9");
    const el = document.getElementById("conv-val9");
    if (el) el.setAttribute("aria-invalid", String(!check.valid));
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
    if (state.tree.step === "root") {
      // 첫 화면 '바로 검색'이 즉시 동작하려면 검색어 입력 시 또는 백그라운드에서 청크 로드
      if (state.tree.quickQuery && (!chunkLoader.isAllSusiReady() || !chunkLoader.isJeongsiReady())) {
        return loadStatus.susi?.status !== "error" && loadStatus.jeongsi?.status !== "error";
      }
      return false;
    }
    if (state.tree.step === "grade-guide" && (state.tree.gradeStep || 1) >= 2) {
      const needS = !chunkLoader.isAllSusiReady() && loadStatus.susi?.status !== "error";
      const needJ = !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
      return needS || needJ;
    }
    if (state.tree.step === "result") {
      if (state.tree.path === "jeongsi") return !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
      if (state.tree.path === "susi") return !chunkLoader.isSusiTypeReady(state.tree.susiType) && loadStatus.susi?.status !== "error";
    }
    return false;
  }
  if (state.view === "susi") return !chunkLoader.isAllSusiReady() && loadStatus.susi?.status !== "error";
  if (state.view === "jeongsi") return !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
  if (state.view === "home" || state.view === "ai" || state.view === "bottomup" || state.view === "techtree" || state.view === "summary") {
    const needS = !chunkLoader.isAllSusiReady() && loadStatus.susi?.status !== "error";
    const needJ = !chunkLoader.isJeongsiReady() && loadStatus.jeongsi?.status !== "error";
    return needS || needJ;
  }
  return false;
}

function getActiveDetailRowId() {
  const sel = state.bottomup?.selectedRowIds || {};
  for (const k of ["gyogwa", "hakjong", "nonsul", "silgi", "jeongsi"]) {
    if (sel[k]) return sel[k];
  }
  return state.bottomup?.pendingRowId || null;
}

function buildCurrentDetailHash() {
  const t = state.bottomup?.selectedTarget;
  const rowId = getActiveDetailRowId();
  if (!t) {
    return rowId ? buildDetailHash({ rowId }) : "#bottomup";
  }
  return buildDetailHash({
    univId: t.univId,
    dept: t.dept,
    rowId,
    origin: state.bottomup?.entryOrigin || "direct",
  });
}

function syncDetailHash(replace = false) {
  if (state.view !== "bottomup") return;
  const targetHash = buildCurrentDetailHash();
  if (window.location.hash !== targetHash) {
    const url = `${window.location.pathname}${targetHash}`;
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }
}

function resolvePendingDeepLinkRow() {
  const rowId = sanitizeRowId(state.bottomup?.pendingRowId);
  if (!rowId) return false;
  if ((data.susi?.length || 0) === 0 && (data.jeongsi?.length || 0) === 0) return false;

  const susiRow = (data.susi || []).find((r) => r.id === rowId);
  const jeongsiRow = susiRow ? null : (data.jeongsi || []).find((r) => r.id === rowId);
  const found = susiRow || jeongsiRow;
  if (!found) {
    state.bottomup.pendingRowId = null;
    return false;
  }

  const trackKind = jeongsiRow
    ? "jeongsi"
    : found.admissionType === "교과"
      ? "gyogwa"
      : found.admissionType === "학종"
        ? "hakjong"
        : found.admissionType === "논술"
          ? "nonsul"
          : "silgi";

  const hadTarget = Boolean(state.bottomup.selectedTarget);
  if (!hadTarget) {
    state.bottomup.selectedTarget = { univId: found.univId, dept: found.dept };
  }
  if (!state.bottomup.selectedRowIds) {
    state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
  }
  state.bottomup.selectedRowIds[trackKind] = found.id;
  state.bottomup.pendingRowId = null;
  if (!hadTarget && state.view === "bottomup") {
    syncDetailHash(true);
  }
  return true;
}

async function ensureDataForCurrentView() {
  if (V2_VIEWS.has(state.view)) {
    const needLamp = !data.lampTree && data.lampTreeStatus !== "loading";
    const needNonsul =
      (state.view === "find" || state.view === "report") &&
      !data.nonsulRows &&
      data.nonsulStatus !== "loading";

    if (needLamp || needNonsul) {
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
      if (V2_VIEWS.has(state.view)) {
        render({ focusHeading: false });
      }
    }
    return;
  }

  const targetCampusId =
    state.view === "bottomup"
      ? state.bottomup?.selectedTarget?.univId
      : state.view === "ai"
        ? state.ai?.selectedTarget?.univId
        : null;
  const needOfficial2027 = Boolean(
    targetCampusId && official2027Loader && !official2027Loader.isCampusReady(targetCampusId)
  );

  if (!chunkLoader || !needsChunksForView()) {
    let updated = resolvePendingDeepLinkRow();
    if (needOfficial2027) {
      try {
        await official2027Loader.ensureCampus(targetCampusId);
        updated = true;
      } catch {
        // 2027 청크 실패 시에도 과거 입결·기타 화면 유지
      }
    }
    if (updated && (state.view === "bottomup" || state.view === "ai")) {
      render({ focusHeading: true });
    }
    return;
  }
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
    resolvePendingDeepLinkRow();
    const resolvedCampusId =
      state.view === "bottomup"
        ? state.bottomup?.selectedTarget?.univId
        : state.view === "ai"
          ? state.ai?.selectedTarget?.univId
          : null;
    if (resolvedCampusId && official2027Loader && !official2027Loader.isCampusReady(resolvedCampusId)) {
      await official2027Loader.ensureCampus(resolvedCampusId).catch(() => {});
    }
  } catch {
    // 부분 실패 상태는 loadStatus에 기록되고 해당 화면에 재시도 버튼 노출
  } finally {
    isLoadingChunks = false;
    render({ focusHeading: true });
  }
}

function setView(viewName, syncHash = true) {
  closeNavMoreMenu();
  const next = VALID_VIEWS.includes(viewName) ? viewName : "tree";
  if (next === "tree") {
    state.tree = structuredClone(DEFAULT_TREE_STATE);
  }
  state.view = next;
  if (syncHash) {
    if (next === "bottomup" && (state.bottomup?.selectedTarget || state.bottomup?.pendingRowId)) {
      syncDetailHash(false);
    } else if (window.location.hash !== `#${next}`) {
      history.pushState(null, "", `${window.location.pathname}#${next}`);
    }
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
  state.tree.onlyMyTrack = false;
  state.tree.query = "";
  state.tree.limit = 30;
  state.tree.prepRegion = "전체";
  state.tree.prepQuery = "";
  state.tree.prepLimit = 16;
}

async function handleRetryLoad(datasetKey) {
  if (datasetKey === "susi") {
    loadStatus.susi = { status: "loading", error: null, loadedChunks: 0, totalChunks: 0, failedFiles: [] };
    isLoadingChunks = true;
    render();
    try {
      await chunkLoader.ensureAllSusi();
      showToast("수시 입결 자료를 전체 행수 검증 후 다시 불러왔어요.");
    } catch {
      showToast("수시 데이터 재시도에 실패했어요.");
    } finally {
      isLoadingChunks = false;
      render({ focusHeading: true });
    }
    return;
  }
  if (datasetKey === "jeongsi") {
    loadStatus.jeongsi = { status: "loading", error: null, loadedChunks: 0, totalChunks: 0, failedFiles: [] };
    isLoadingChunks = true;
    render();
    try {
      await chunkLoader.ensureJeongsi();
      showToast("정시 입결 자료를 전체 행수 검증 후 다시 불러왔어요.");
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

function openTargetDetail(univId, dept, origin = "direct", rowId = null, trackKind = null) {
  const cleanRowId = sanitizeRowId(rowId);
  const validKinds = new Set(["gyogwa", "hakjong", "nonsul", "silgi", "jeongsi"]);
  state.bottomup.selectedTarget = { univId, dept };
  state.bottomup.entryOrigin = origin === "beginner" ? "beginner" : "direct";
  state.bottomup.lastChangeNotice = "";
  state.bottomup.recommendationClauseChoice = null;
  state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
  state.bottomup.pendingRowId = null;
  if (cleanRowId) {
    if (trackKind && validKinds.has(trackKind)) {
      state.bottomup.selectedRowIds[trackKind] = cleanRowId;
    } else {
      state.bottomup.pendingRowId = cleanRowId;
      resolvePendingDeepLinkRow();
    }
  }
  setView("bottomup");
}

function syncRootQuickConverterDom(forceInputs = false) {
  const qc = state.quickConv || { direction: null, input9: "", input5: "" };
  const resultEl = document.getElementById("root-conv-result");
  if (resultEl) {
    resultEl.innerHTML = renderRootQuickConverterResult(state);
  }
  const el9 = document.getElementById("root-conv-9");
  const el5 = document.getElementById("root-conv-5");
  if (el9 && (forceInputs || document.activeElement !== el9) && el9.value !== qc.input9) {
    el9.value = qc.input9;
  }
  if (el5 && (forceInputs || document.activeElement !== el5) && el5.value !== qc.input5) {
    el5.value = qc.input5;
  }
  const f9 = document.getElementById("root-conv-field-9");
  const f5 = document.getElementById("root-conv-field-5");
  if (f9) {
    f9.classList.toggle("is-source", qc.direction === "9to5");
    f9.classList.toggle("is-derived", qc.direction === "5to9");
  }
  if (f5) {
    f5.classList.toggle("is-source", qc.direction === "5to9");
    f5.classList.toggle("is-derived", qc.direction === "9to5");
  }
  const clearBtn = document.getElementById("root-conv-clear");
  if (clearBtn) {
    clearBtn.hidden = !(String(qc.input9 || "").trim() || String(qc.input5 || "").trim());
  }
}

function handleAction(target, eventType) {
  const action = target.getAttribute("data-action");
  if (!action) return;

  switch (action) {
    case "root-conv-input-9": {
      if (eventType === "change") return;
      if (!state.quickConv) state.quickConv = { direction: null, input9: "", input5: "" };
      const raw = target.value;
      state.quickConv.input9 = raw;
      if (String(raw).trim() === "") {
        state.quickConv.direction = null;
        state.quickConv.input5 = "";
      } else {
        state.quickConv.direction = "9to5";
        const check = validateAverageGradeInput(raw, "9");
        state.quickConv.input5 = check.valid ? convert9To5Range(check.value).mid.toFixed(2) : "";
      }
      syncRootQuickConverterDom(false);
      break;
    }
    case "root-conv-input-5": {
      if (eventType === "change") return;
      if (!state.quickConv) state.quickConv = { direction: null, input9: "", input5: "" };
      const raw = target.value;
      state.quickConv.input5 = raw;
      if (String(raw).trim() === "") {
        state.quickConv.direction = null;
        state.quickConv.input9 = "";
      } else {
        state.quickConv.direction = "5to9";
        const check = validateAverageGradeInput(raw, "5");
        state.quickConv.input9 = check.valid ? convert5To9Range(check.value).mid.toFixed(2) : "";
      }
      syncRootQuickConverterDom(false);
      break;
    }
    case "root-conv-preset": {
      if (!state.quickConv) state.quickConv = { direction: null, input9: "", input5: "" };
      const scale = target.getAttribute("data-scale") === "5" ? "5" : "9";
      const val = target.getAttribute("data-val") || "";
      if (scale === "9") {
        state.quickConv.direction = "9to5";
        state.quickConv.input9 = val;
        const check = validateAverageGradeInput(val, "9");
        state.quickConv.input5 = check.valid ? convert9To5Range(check.value).mid.toFixed(2) : "";
      } else {
        state.quickConv.direction = "5to9";
        state.quickConv.input5 = val;
        const check = validateAverageGradeInput(val, "5");
        state.quickConv.input9 = check.valid ? convert5To9Range(check.value).mid.toFixed(2) : "";
      }
      syncRootQuickConverterDom(true);
      break;
    }
    case "root-conv-clear": {
      state.quickConv = { direction: null, input9: "", input5: "" };
      syncRootQuickConverterDom(true);
      const el9 = document.getElementById("root-conv-9");
      if (el9) el9.focus();
      break;
    }
    case "ai-search": {
      if (eventType === "change") return;
      const nextQ = target.value;
      if (state.ai.query === nextQ) return;
      state.ai.query = nextQ;
      state.ai.searchLimit = 12;
      const parsed = parseNaturalQuery(nextQ, data.universities || []);
      if (parsed.scale) state.scale = parsed.scale;
      if (parsed.gpa !== null && (parsed.scale || state.scale)) {
        const sc = parsed.scale || state.scale;
        state.gpa = clampGpa(parsed.gpa, sc);
        state.gpaByScale[sc] = state.gpa;
      }
      updateDynamicArea();
      break;
    }
    case "ai-search-more": {
      state.ai.searchLimit = (state.ai.searchLimit || 12) + 24;
      updateDynamicArea();
      break;
    }
    case "bu-search-more": {
      state.bottomup.searchLimit = (state.bottomup.searchLimit || 24) + 24;
      updateDynamicArea();
      break;
    }
    case "root-quick-more": {
      state.tree.quickLimit = (state.tree.quickLimit || 12) + 24;
      updateDynamicArea();
      break;
    }
    case "st-query": {
      if (eventType === "change") return;
      const nextQ = target.value;
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      if (state.scoreTable.query === nextQ) return;
      state.scoreTable.query = nextQ;
      state.scoreTable.limit = 60;
      const parsed = parseNaturalQuery(nextQ, data.universities || []);
      if (parsed.scale) state.scale = parsed.scale;
      if (parsed.gpa !== null && (parsed.scale || state.scale)) {
        const sc = parsed.scale || state.scale;
        state.gpa = clampGpa(parsed.gpa, sc);
        state.gpaByScale[sc] = state.gpa;
      }
      if (parsed.pct !== null) state.pct = parsed.pct;
      if (parsed.admissionType) state.scoreTable.admissionType = parsed.admissionType;
      if (parsed.region) state.scoreTable.region = parsed.region;
      if (chunkLoader && nextQ.trim() && (!chunkLoader.isAllSusiReady() || !chunkLoader.isJeongsiReady())) {
        chunkLoader.ensureAll().then(() => updateDynamicArea()).catch(() => {});
      }
      updateDynamicArea();
      break;
    }
    case "st-scale": {
      const val = target.getAttribute("data-val") === "9" ? "9" : "5";
      state.scale = val;
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      const parsed = parseNaturalQuery(state.scoreTable.query || "", data.universities || []);
      if (parsed.gpa !== null) {
        state.gpa = clampGpa(parsed.gpa, val);
        state.gpaByScale[val] = state.gpa;
      } else if (state.gpaByScale?.[val] != null) {
        state.gpa = state.gpaByScale[val];
      } else if (typeof state.gpa === "number" && Number.isFinite(state.gpa)) {
        state.gpa = clampGpa(state.gpa, val);
        state.gpaByScale[val] = state.gpa;
      }
      render({ srMessage: `${val}등급제로 성적 대조표를 계산했어요.` });
      break;
    }
    case "st-gpa": {
      if (eventType === "change") return;
      const raw = target.value.trim();
      if (raw === "") {
        state.gpa = null;
        if (state.scale) state.gpaByScale[state.scale] = null;
      } else {
        const v = Number(raw);
        if (Number.isFinite(v) && v >= 1.0 && v <= 9.0) {
          const maxG = state.scale === "5" ? 5.0 : 9.0;
          state.gpa = Math.round(Math.min(maxG, Math.max(1.0, v)) * 100) / 100;
          if (state.scale) state.gpaByScale[state.scale] = state.gpa;
        }
      }
      updateDynamicArea();
      break;
    }
    case "st-pct": {
      if (eventType === "change") return;
      const raw = target.value.trim();
      if (raw === "") {
        state.pct = null;
      } else {
        const v = Number(raw);
        if (Number.isFinite(v) && v >= 0 && v <= 100) {
          state.pct = Math.round(v * 10) / 10;
        }
      }
      updateDynamicArea();
      break;
    }
    case "st-admission": {
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.scoreTable.admissionType = target.value || "교과";
      state.scoreTable.limit = 60;
      if (chunkLoader && (!chunkLoader.isAllSusiReady() || !chunkLoader.isJeongsiReady())) {
        chunkLoader.ensureAll().then(() => render()).catch(() => {});
      }
      render();
      break;
    }
    case "st-eng": {
      const val = target.value === "" ? null : Number(target.value);
      const clean = Number.isFinite(val) && val >= 1 && val <= 9 ? Math.round(val) : null;
      state.engGrade = clean;
      if (state.ai?.csatGrades) state.ai.csatGrades.eng = clean;
      updateDynamicArea();
      break;
    }
    case "st-region": {
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.scoreTable.region = target.value || "전체";
      state.scoreTable.limit = 60;
      if (chunkLoader && state.scoreTable.region !== "전체" && (!chunkLoader.isAllSusiReady() || !chunkLoader.isJeongsiReady())) {
        chunkLoader.ensureAll().then(() => updateDynamicArea()).catch(() => {});
      }
      render();
      break;
    }
    case "st-year": {
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.scoreTable.year = target.value || "2026";
      state.scoreTable.limit = 60;
      render();
      break;
    }
    case "st-toggle-restricted": {
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.scoreTable.includeRestricted = Boolean(target.checked);
      render();
      break;
    }
    case "st-preset": {
      const q = target.getAttribute("data-query") || "";
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.scoreTable.query = q;
      state.scoreTable.region = "전체";
      state.scoreTable.admissionType = "교과";
      state.scoreTable.year = "2026";
      state.scoreTable.limit = 60;
      const parsed = parseNaturalQuery(q, data.universities || []);
      if (parsed.scale) state.scale = parsed.scale;
      if (parsed.gpa !== null && (parsed.scale || state.scale)) {
        const sc = parsed.scale || state.scale;
        state.gpa = clampGpa(parsed.gpa, sc);
        state.gpaByScale[sc] = state.gpa;
      }
      if (parsed.region) state.scoreTable.region = parsed.region;
      if (chunkLoader && (!chunkLoader.isAllSusiReady() || !chunkLoader.isJeongsiReady())) {
        chunkLoader.ensureAll().then(() => render()).catch(() => {});
      }
      render({ srMessage: `${q} 성적 대조표를 열었어요.` });
      break;
    }
    case "st-reset": {
      state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.gpa = null;
      state.pct = null;
      render({ srMessage: "성적 대조표 입력을 초기화했어요." });
      break;
    }
    case "st-load-more": {
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      state.scoreTable.limit = (state.scoreTable.limit || 60) + 60;
      updateDynamicArea();
      break;
    }
    case "choose-query-scale": {
      const val = target.getAttribute("data-val") === "9" ? "9" : "5";
      const q = target.getAttribute("data-query") || state.tree.quickQuery || state.ai.query || "";
      state.scale = val;
      if (!state.scoreTable) state.scoreTable = structuredClone(DEFAULT_STATE.scoreTable);
      const parsed = parseNaturalQuery(q, data.universities || []);
      if (parsed.gpa !== null) {
        state.gpa = clampGpa(parsed.gpa, val);
        state.gpaByScale[val] = state.gpa;
      }
      if (parsed.pct !== null) {
        state.pct = parsed.pct;
      }
      if (parsed.univ || parsed.region) {
        state.scoreTable.query = parsed.univQuery || q;
        if (parsed.region) state.scoreTable.region = parsed.region;
        if (parsed.admissionType) state.scoreTable.admissionType = parsed.admissionType;
      }
      render({ srMessage: `${val}등급제를 선택했어요.` });
      break;
    }
    case "ai-clear-search": {
      state.ai.query = "";
      const input = document.getElementById("ai-search-input");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "ai-select-target": {
      const univId = target.getAttribute("data-univ-id");
      const dept = target.getAttribute("data-dept");
      if (univId && dept) {
        state.ai.selectedTarget = { univId, dept };
        state.ai.exportFallbackText = "";
        render({ srMessage: `${dept} AI 판단 결과를 불러오고 있어요.` });
        ensureDataForCurrentView();
        const metricsEl = document.getElementById("sec-ai-metrics");
        if (metricsEl && typeof metricsEl.scrollIntoView === "function") {
          metricsEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
      break;
    }
    case "ai-jump-target": {
      const univId = target.getAttribute("data-univ-id");
      const dept = target.getAttribute("data-dept");
      if (univId && dept) {
        state.ai.selectedTarget = { univId, dept };
        state.ai.exportFallbackText = "";
        setView("ai");
      }
      break;
    }
    case "ai-clear-target": {
      state.ai.selectedTarget = null;
      state.ai.exportFallbackText = "";
      render({ restoreFocusSelector: "#ai-search-input" });
      break;
    }
    case "ai-csat-grade": {
      const subj = target.getAttribute("data-subj");
      if (subj && subj in state.ai.csatGrades) {
        const val = target.value === "" ? null : Number(target.value);
        state.ai.csatGrades[subj] = Number.isFinite(val) && val >= 1 && val <= 9 ? Math.round(val) : null;
        if (subj === "eng") {
          state.engGrade = state.ai.csatGrades.eng;
        }
        updateDynamicArea({ restoreFocusSelector: `#ai-csat-${subj}` });
      }
      break;
    }
    case "ai-clear-csat": {
      state.ai.csatGrades = { kor: null, math: null, eng: null, inq1: null, inq2: null, hist: null };
      state.engGrade = null;
      render({ srMessage: "과목별 수능 등급 입력을 초기화했어요." });
      break;
    }
    case "ai-copy-prompt": {
      const t = state.ai?.selectedTarget;
      if (!t) return;
      const computed = computeAdmissionMetrics(t, buildAiStudentInputFromState(state), data);
      const judgment = generateJudgmentSync(computed);
      const promptText = buildExternalAiPrompt(computed, judgment);
      copyToClipboard(promptText, "NotebookLM / 클로드 붙여넣기용 프롬프트를 복사했어요!");
      break;
    }
    case "ai-copy-json": {
      const t = state.ai?.selectedTarget;
      if (!t) return;
      const computed = computeAdmissionMetrics(t, buildAiStudentInputFromState(state), data);
      const judgment = generateJudgmentSync(computed);
      const jsonStr = JSON.stringify(buildAiExportJson(computed, judgment), null, 2);
      copyToClipboard(jsonStr, "AI 판단 구조화 JSON을 복사했어요!");
      break;
    }
    case "ai-download-json": {
      const t = state.ai?.selectedTarget;
      if (!t) return;
      const computed = computeAdmissionMetrics(t, buildAiStudentInputFromState(state), data);
      const judgment = generateJudgmentSync(computed);
      const jsonStr = JSON.stringify(buildAiExportJson(computed, judgment), null, 2);
      try {
        const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = getAiExportJsonFilename(computed);
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast("AI 판단 JSON 파일을 내려받았어요.");
      } catch {
        state.ai.exportFallbackText = jsonStr;
        updateDynamicArea();
        showToast("자동 저장이 차단되어 아래 직접 복사 영역에 JSON을 표시했어요.");
      }
      break;
    }
    case "ai-dismiss-fallback": {
      state.ai.exportFallbackText = "";
      updateDynamicArea();
      break;
    }
    case "doc-toc-jump": {
      const secId = target.getAttribute("data-target");
      if (secId) {
        const secEl = document.getElementById(secId);
        if (secEl) {
          const parentDetails = secEl.closest("details");
          if (parentDetails && !parentDetails.open) parentDetails.open = true;
          const childDetails = secEl.querySelector(":scope > details.root-secondary-details");
          if (childDetails && !childDetails.open) childDetails.open = true;
          if (typeof secEl.scrollIntoView === "function") {
            secEl.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
        document.querySelectorAll(".doc-toc-link").forEach((btn) => {
          const active = btn === target;
          btn.classList.toggle("is-active", active);
          if (active) btn.setAttribute("aria-current", "location");
          else btn.removeAttribute("aria-current");
        });
      }
      break;
    }
    case "compare-quick-search": {
      if (eventType === "change") return;
      const nextQ = target.value;
      if (state.compareQuickQuery === nextQ) return;
      state.compareQuickQuery = nextQ;
      updateDynamicArea();
      break;
    }
    case "compare-quick-clear": {
      state.compareQuickQuery = "";
      const input = document.getElementById("compare-quick-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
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
    case "root-quick-search": {
      // 첫 클릭 버그 방지: change 이벤트에서 동일 값이면 DOM 재생성 금지!
      if (eventType === "change") return;
      const nextQ = target.value;
      if (state.tree.quickQuery === nextQ) return;
      state.tree.quickQuery = nextQ;
      state.tree.quickLimit = 12;
      const parsed = parseNaturalQuery(nextQ, data.universities || []);
      if (parsed.scale) {
        state.scale = parsed.scale;
      } else if (parsed.needsScaleChoice) {
        // 등급제가 문장에 없으면 임의로 기존/기본값을 덮어쓰지 않고 선택 대기
      }
      if (parsed.gpa !== null && (parsed.scale || state.scale)) {
        const sc = parsed.scale || state.scale;
        state.gpa = clampGpa(parsed.gpa, sc);
        state.gpaByScale[sc] = state.gpa;
      }
      if (chunkLoader && nextQ.trim() && (!chunkLoader.isAllSusiReady() || !chunkLoader.isJeongsiReady())) {
        chunkLoader.ensureAll().then(() => {
          if (state.view === "tree" && state.tree.step === "root") {
            updateDynamicArea();
          }
        }).catch(() => {});
      }
      updateDynamicArea();
      break;
    }
    case "root-quick-clear": {
      state.tree.quickQuery = "";
      const input = document.getElementById("root-quick-search");
      if (input) {
        input.value = "";
        input.focus();
      }
      updateDynamicArea();
      break;
    }
    case "root-quick-submit": {
      const input = document.getElementById("root-quick-search");
      const q = (input ? input.value : state.tree.quickQuery || "").trim();
      if (!q) {
        if (input) input.focus();
        break;
      }
      state.tree.quickQuery = q;
      const firstHit = document.querySelector("#root-quick-results [data-action='bu-jump-target']");
      if (firstHit) {
        firstHit.click();
      } else {
        updateDynamicArea();
      }
      break;
    }
    case "open-doc-search": {
      const q = (target.getAttribute("data-query") || "").trim();
      state.bottomup.selectedTarget = null;
      state.bottomup.lastChangeNotice = "";
      state.bottomup.recommendationClauseChoice = null;
      state.bottomup.pendingRowId = null;
      state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
      state.bottomup.query = q;
      setView("bottomup");
      const buInput = document.getElementById("bu-search-input");
      if (buInput) buInput.focus();
      break;
    }
    case "beginner-guide-open": {
      closeNavMoreMenu();
      state.view = "tree";
      state.tree.step = "beginner-guide";
      state.tree.beginnerStep = 1;
      state.tree.beginnerIntent = "";
      render({ focusHeading: true, srMessage: "처음이라면 1/3 단계 안내를 열었어요." });
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "beginner-step": {
      const nextStep = Math.max(1, Math.min(3, Number(target.getAttribute("data-step") || 1)));
      state.view = "tree";
      state.tree.step = "beginner-guide";
      state.tree.beginnerStep = nextStep;
      if (nextStep >= 2 && !state.tree.beginnerIntent) {
        state.tree.beginnerIntent = "check_eligibility";
      }
      render({
        focusHeading: true,
        srMessage: `처음이라면 ${nextStep}/3 단계로 이동했어요.`,
      });
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "beginner-intent": {
      const val = target.getAttribute("data-val") || "";
      state.tree.beginnerIntent = val;
      if (val) {
        state.view = "tree";
        state.tree.step = "beginner-guide";
        state.tree.beginnerStep = 2;
        render({
          focusHeading: true,
          srMessage: "처음이라면 2/3 단계 질문을 열었어요.",
        });
        window.scrollTo({ top: 0, behavior: "instant" });
      } else {
        state.tree.step = "root";
        state.tree.beginnerStep = 1;
        render({
          focusHeading: true,
          srMessage: "성적 대조표·환산기 화면으로 돌아왔어요.",
        });
      }
      break;
    }
    case "beginner-interest": {
      const val = target.getAttribute("data-val") || "stem";
      state.tree.beginnerInterest = val;
      render({
        restoreFocusSelector: `[data-action="beginner-interest"][data-val="${val}"]`,
        srMessage: "관심 분야를 선택했어요.",
      });
      break;
    }
    case "grade-guide-open": {
      closeNavMoreMenu();
      state.view = "tree";
      state.tree.step = "grade-guide";
      state.tree.gradeStep = 1;
      state.tree.beginnerIntent = "";
      render({ focusHeading: true, srMessage: "내 등급으로 찾기 1/3 단계를 열었어요." });
      window.scrollTo({ top: 0, behavior: "instant" });
      if (chunkLoader) {
        chunkLoader.ensureAll().catch(() => {});
      }
      break;
    }
    case "grade-guide-step": {
      const nextStep = Math.max(1, Math.min(3, Number(target.getAttribute("data-step") || 1)));
      state.view = "tree";
      state.tree.step = "grade-guide";
      state.tree.gradeStep = nextStep;
      render({
        focusHeading: true,
        srMessage: `내 등급으로 찾기 ${nextStep}/3 단계로 이동했어요.`,
      });
      window.scrollTo({ top: 0, behavior: "instant" });
      ensureDataForCurrentView();
      break;
    }
    case "grade-guide-scale": {
      const val = target.getAttribute("data-val") || "5";
      if (val === "jeongsi") {
        state.tree.gradeRoute = "jeongsi";
      } else {
        const switched = switchGradeScale(state, val);
        state.scale = switched.scale;
        state.gpa = switched.gpa;
        state.gpaByScale = switched.gpaByScale;
        if (state.tree.gradeRoute === "jeongsi") {
          state.tree.gradeRoute = "susi_gyogwa";
        }
      }
      render({ restoreFocusSelector: `[data-action="grade-guide-scale"][data-val="${val}"]` });
      break;
    }
    case "grade-guide-route": {
      const val = target.getAttribute("data-val") || "susi_gyogwa";
      state.tree.gradeRoute = val;
      render({ restoreFocusSelector: `[data-action="grade-guide-route"][data-val="${val}"]` });
      break;
    }
    case "grade-guide-region": {
      const val = target.getAttribute("data-val") || "전체";
      state.tree.gradeRegion = val;
      render({ restoreFocusSelector: `[data-action="grade-guide-region"][data-val="${val}"]` });
      break;
    }
    case "grade-guide-open-list": {
      const rec = buildGradeGuideRecommendation(state, data);
      if (rec.listViewTarget === "jeongsi") {
        state.jeongsiFilter.region = rec.totalInScope > 0 ? rec.region : "전체";
        state.jeongsiFilter.group = "전체";
        state.jeongsiFilter.tier = "전체";
        state.jeongsiFilter.onlyMyTrack = false;
        state.jeongsiFilter.query = "";
        state.jeongsiFilter.limit = 20;
        setView("jeongsi");
      } else {
        state.susiFilter.region = rec.totalInScope > 0 ? rec.region : "전체";
        state.susiFilter.admType = rec.listAdmType || "전체";
        state.susiFilter.tier = "전체";
        state.susiFilter.onlyMyTrack = false;
        state.susiFilter.query = "";
        state.susiFilter.limit = 20;
        setView("susi");
      }
      break;
    }
    case "set-gpa-preset": {
      const raw = parseFloat(target.getAttribute("data-val"));
      if (Number.isFinite(raw)) {
        state.isExampleScoreMode = false;
        state.gpa = clampGpa(raw, state.scale);
        state.gpaByScale[state.scale] = state.gpa;
        render({ restoreFocusSelector: `[data-action="set-gpa-preset"][data-val="${target.getAttribute("data-val")}"]` });
      }
      break;
    }
    case "set-pct-preset": {
      const raw = parseFloat(target.getAttribute("data-val"));
      if (Number.isFinite(raw)) {
        state.isExampleScoreMode = false;
        state.pct = clampPct(raw);
        render({ restoreFocusSelector: `[data-action="set-pct-preset"][data-val="${target.getAttribute("data-val")}"]` });
      }
      break;
    }
    case "bu-search": {
      // P1-04 & 벤치마크24 첫 클릭 버그 수정: blur 시 발생하는 change 이벤트로 결과 리스트를 파괴하지 않음!
      if (eventType === "change") return;
      const nextQ = target.value;
      if (state.bottomup.query === nextQ) return;
      state.bottomup.query = nextQ;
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
      const origin = target.getAttribute("data-origin") || "direct";
      const rowId = sanitizeRowId(target.getAttribute("data-row-id"));
      const trackKind = target.getAttribute("data-track-kind") || "";
      const validKinds = new Set(["gyogwa", "hakjong", "nonsul", "silgi", "jeongsi"]);
      if (univId && dept) {
        state.bottomup.selectedTarget = { univId, dept };
        state.bottomup.entryOrigin = origin === "beginner" ? "beginner" : "direct";
        state.bottomup.lastChangeNotice = "";
        state.bottomup.recommendationClauseChoice = null;
        state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
        state.bottomup.pendingRowId = null;
        if (rowId) {
          if (validKinds.has(trackKind)) {
            state.bottomup.selectedRowIds[trackKind] = rowId;
          } else {
            state.bottomup.pendingRowId = rowId;
            resolvePendingDeepLinkRow();
          }
        }
        syncDetailHash(false);
        render({ focusHeading: true });
        window.scrollTo({ top: 0, behavior: "instant" });
        ensureDataForCurrentView();
      }
      break;
    }
    case "bu-select-track": {
      const kind = target.getAttribute("data-track-kind");
      const rowId = sanitizeRowId(target.value);
      if (kind && rowId) {
        if (!state.bottomup.selectedRowIds) {
          state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
        }
        state.bottomup.selectedRowIds[kind] = rowId;
        const selectedText = target.options?.[target.selectedIndex]?.textContent || rowId;
        state.bottomup.lastChangeNotice = `전형 선택이 변경되었어요: ${selectedText}`;
        syncDetailHash(true);
        render({
          restoreFocusSelector: `#bu-track-select-${kind}`,
          srMessage: state.bottomup.lastChangeNotice,
        });
      }
      break;
    }
    case "bu-copy-deeplink": {
      const targetHash = buildCurrentDetailHash();
      const url = `${window.location.origin}${window.location.pathname}${targetHash}`;
      copyToClipboard(url, "개별 전형 상세 주소를 복사했어요! (성적 미포함)");
      break;
    }
    case "bu-scroll-past": {
      const pastEl = document.getElementById("bu-past-cutoff-section");
      if (pastEl && typeof pastEl.scrollIntoView === "function") {
        pastEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      break;
    }
    case "bu-rec-clause": {
      const val = target.getAttribute("data-val");
      if (["yes", "no", "unknown"].includes(val)) {
        state.bottomup.recommendationClauseChoice = val;
        updateDynamicArea({
          restoreFocusSelector: `[data-action="bu-rec-clause"][data-val="${val}"]`,
          srMessage: "고교장 추천 조항 확인 결과를 갱신했어요.",
        });
      }
      break;
    }
    case "bu-copy-consult": {
      const profile = state.bottomup.selectedTarget
        ? buildTargetReverseProfile(state.bottomup.selectedTarget, state, data)
        : null;
      if (profile) {
        const text = buildConsultationCopyText({ targetProfile: profile });
        copyToClipboard(text, "상담용 질문·원문 정리를 복사했어요 (성적 제외).");
      }
      break;
    }
    case "bu-jump-target": {
      const univId = target.getAttribute("data-univ-id");
      const dept = target.getAttribute("data-dept");
      const origin = target.getAttribute("data-origin") || "direct";
      const rowId = target.getAttribute("data-row-id");
      const trackKind = target.getAttribute("data-track-kind");
      if (univId && dept) {
        openTargetDetail(univId, dept, origin, rowId, trackKind);
      }
      break;
    }
    case "bu-clear-target": {
      state.bottomup.selectedTarget = null;
      state.bottomup.lastChangeNotice = "";
      state.bottomup.recommendationClauseChoice = null;
      state.bottomup.pendingRowId = null;
      state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
      syncDetailHash(false);
      render({ restoreFocusSelector: "#bu-search-input" });
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "load-example-scores": {
      state.isExampleScoreMode = true;
      state.scale = "5";
      state.gpa = 2.1;
      state.gpaByScale = { "5": 2.1, "9": null };
      state.pct = 78.0;
      state.engGrade = 2;
      state.subjPct = { kor: 78, math: 79, inq: 77 };
      state.gradeYear = "고2-2";
      showToast("예시 성적(5등급 2.10 · 백분위 78.0%)을 불러왔어요. 실제 성적이 아니며 공유·인쇄에서 기본 제외돼요.");
      render();
      break;
    }
    case "clear-example-scores": {
      state.isExampleScoreMode = false;
      state.gpa = null;
      state.gpaByScale = { "5": null, "9": null };
      state.pct = null;
      state.engGrade = null;
      state.subjPct = { kor: null, math: null, inq: null };
      state.gradeYear = "";
      state.track = "";
      showToast("예시 성적을 지웠어요.");
      render();
      break;
    }
    case "tt-mode": {
      const mode = target.getAttribute("data-val");
      if (["susi", "jeongsi", "saenggibu"].includes(mode)) {
        state.techtree.mode = mode;
        render({
          restoreFocusSelector: `[data-action="tt-mode"][data-val="${mode}"]`,
          srMessage: `${target.textContent?.trim() || mode} 탭으로 전환했어요.`,
        });
      }
      break;
    }
    case "tt-susi-subj": {
      const subj = target.getAttribute("data-subj");
      const val = Number(target.getAttribute("data-val") || 0);
      if (subj in state.techtree.susiUpgrades) {
        state.techtree.susiUpgrades[subj] = Math.max(0, Math.min(2, val));
        render({ restoreFocusSelector: `[data-action="tt-susi-subj"][data-subj="${subj}"][data-val="${val}"]` });
      }
      break;
    }
    case "tt-jeongsi-q": {
      const subj = target.getAttribute("data-subj");
      const delta = Number(target.getAttribute("data-delta") || 0);
      if (subj === "kor") {
        state.techtree.extraKor = Math.max(0, Math.min(6, (state.techtree.extraKor || 0) + delta));
        render({ restoreFocusSelector: `[data-action="tt-jeongsi-q"][data-subj="kor"][data-delta="${delta}"]` });
      } else if (subj === "math") {
        state.techtree.extraMath = Math.max(0, Math.min(6, (state.techtree.extraMath || 0) + delta));
        render({ restoreFocusSelector: `[data-action="tt-jeongsi-q"][data-subj="math"][data-delta="${delta}"]` });
      }
      break;
    }
    case "cal-grade": {
      const nextGrade = normalizeGradeFilter(target.getAttribute("data-val"));
      state.calendar.gradeFilter = nextGrade;
      render({
        restoreFocusSelector: `[data-action="cal-grade"][data-val="${nextGrade}"]`,
        srMessage: `${target.textContent?.trim() || nextGrade} 보기로 바꿨어요.`,
      });
      break;
    }
    case "cal-month": {
      const nextMonth = normalizeMonth(target.getAttribute("data-month"), getCurrentMonth());
      state.calendar.selectedMonth = nextMonth;
      render({
        restoreFocusSelector: `.cal-month-head[data-month="${nextMonth}"]`,
        srMessage: `${nextMonth}월 상세 일정을 열었어요.`,
      });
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
      const nowMonth = getCurrentMonth();
      state.calendar.selectedMonth = nowMonth;
      render({
        restoreFocusSelector: ".cal-detail-title",
        srMessage: `지금 달(${nowMonth}월) 일정으로 이동했어요.`,
      });
      break;
    }
    case "holistic-univ": {
      const val = target.getAttribute("data-val") || "전체";
      state.holisticUnivFilter = val;
      render({ restoreFocusSelector: `[data-action="holistic-univ"][data-val="${val}"]` });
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
      render({ restoreFocusSelector: `[data-action="tree-toggle-strength"][data-val="${id}"]` });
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
      if (eventType === "change") return;
      if (state.tree.query === target.value) return;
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
      if (eventType === "change") return;
      if (state.tree.prepQuery === target.value) return;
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
      const nextScale = target.getAttribute("data-val");
      const switched = switchGradeScale(state, nextScale);
      state.scale = switched.scale;
      state.gpa = switched.gpa;
      state.gpaByScale = switched.gpaByScale;
      if (switched.needsReinput) {
        showToast(`${state.scale}등급제로 바꿨어요. ${state.scale}등급제 내신을 새로 입력해 주세요.`);
      }
      render({ restoreFocusSelector: `[data-action="set-scale"][data-val="${state.scale}"]` });
      break;
    }
    case "set-track": {
      const nextTrack = target.getAttribute("data-val") || "";
      state.track = nextTrack === "문과" || nextTrack === "이과" ? nextTrack : "";
      render({ restoreFocusSelector: `[data-action="set-track"][data-val="${state.track}"]` });
      break;
    }
    case "set-grade-year": {
      state.gradeYear = target.value;
      state.isExampleScoreMode = false;
      render();
      break;
    }
    case "step-gpa": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      const base = typeof state.gpa === "number" && Number.isFinite(state.gpa) ? state.gpa : state.scale === "5" ? 2.0 : 3.0;
      state.isExampleScoreMode = false;
      state.gpa = clampGpa(base + delta, state.scale);
      state.gpaByScale[state.scale] = state.gpa;
      if (state.scale === "5") {
        state.conv.val5 = state.gpa;
        state.conv.val5Input = state.gpa.toFixed(2);
      } else {
        state.conv.val9 = state.gpa;
        state.conv.val9Input = state.gpa.toFixed(2);
      }
      render();
      break;
    }
    case "input-gpa": {
      const maxGpa = state.scale === "5" ? 5.0 : 9.0;
      const v = parseFloat(target.value);
      state.isExampleScoreMode = false;
      if (eventType === "input") {
        if (target.value === "") {
          state.gpa = null;
          state.gpaByScale[state.scale] = null;
          updateDynamicArea();
        } else if (Number.isFinite(v) && v >= 1.0 && v <= maxGpa) {
          state.gpa = Math.round(v * 100) / 100;
          state.gpaByScale[state.scale] = state.gpa;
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
          target.value = state.gpa.toFixed(2);
          updateDynamicArea();
        }
      }
      break;
    }
    case "jump-susi-tier": {
      state.susiFilter.tier = target.getAttribute("data-tier") || "전체";
      state.susiFilter.limit = 20;
      setView("susi");
      break;
    }
    case "susi-region": {
      state.susiFilter.region = target.getAttribute("data-val");
      state.susiFilter.limit = 20;
      state.susiFilter.showAllPending = false;
      render();
      break;
    }
    case "susi-adm-type": {
      state.susiFilter.admType = target.value;
      state.susiFilter.limit = 20;
      render();
      break;
    }
    case "susi-year": {
      state.susiFilter.year = target.value || "전체";
      state.susiFilter.limit = 20;
      updateDynamicArea();
      break;
    }
    case "susi-track-toggle": {
      state.susiFilter.onlyMyTrack = target.value === "mine";
      state.susiFilter.limit = 20;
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
        state.susiFilter.limit = 20;
        updateDynamicArea();
      }
      break;
    }
    case "susi-tier": {
      state.susiFilter.tier = target.value;
      state.susiFilter.limit = 20;
      render();
      break;
    }
    case "susi-tier-btn": {
      state.susiFilter.tier = target.getAttribute("data-val");
      state.susiFilter.limit = 20;
      render();
      break;
    }
    case "susi-search": {
      if (eventType === "change") return;
      if (state.susiFilter.query === target.value) return;
      state.susiFilter.query = target.value;
      state.susiFilter.limit = 20;
      updateDynamicArea();
      break;
    }
    case "susi-clear-search": {
      state.susiFilter.query = "";
      state.susiFilter.limit = 20;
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
      state.susiFilter.limit = (state.susiFilter.limit || 20) + 20;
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
      const base = typeof state.pct === "number" && Number.isFinite(state.pct) ? state.pct : 75.0;
      state.isExampleScoreMode = false;
      state.pct = clampPct(base + delta);
      render();
      break;
    }
    case "input-pct": {
      state.isExampleScoreMode = false;
      const rawStr = target.value.trim();
      const v = parseFloat(rawStr);
      if (eventType === "input") {
        if (rawStr === "") {
          state.pct = null;
          updateDynamicArea();
        } else if (Number.isFinite(v) && v >= 0 && v <= 100) {
          state.pct = clampPct(v);
          updateDynamicArea();
        }
      } else if (eventType === "change") {
        if (rawStr === "") {
          state.pct = null;
          updateDynamicArea();
        } else if (!Number.isFinite(v)) {
          target.value = typeof state.pct === "number" ? state.pct.toFixed(1) : "";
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
      state.isExampleScoreMode = false;
      state.engGrade = target.value === "" ? null : Number(target.value);
      updateDynamicArea();
      break;
    }
    case "subj-pct": {
      const subj = target.getAttribute("data-subj");
      const rawStr = target.value.trim();
      if (rawStr === "") {
        state.subjPct[subj] = null;
        return;
      }
      const v = parseFloat(rawStr);
      if (Number.isFinite(v) && v >= 0 && v <= 100) {
        state.isExampleScoreMode = false;
        state.subjPct[subj] = v;
        if (state.subjPct.kor != null && state.subjPct.math != null && state.subjPct.inq != null) {
          state.pct = clampPct((state.subjPct.kor + state.subjPct.math + state.subjPct.inq) / 3);
          const pctInput = document.getElementById("jeongsi-pct-input") || document.getElementById("tree-pct-input");
          if (pctInput) pctInput.value = state.pct.toFixed(1);
        }
        updateDynamicArea();
      } else if (eventType === "change") {
        target.value = state.subjPct[subj] != null ? String(state.subjPct[subj]) : "";
      }
      break;
    }
    case "jeongsi-region": {
      state.jeongsiFilter.region = target.getAttribute("data-val");
      state.jeongsiFilter.limit = 20;
      state.jeongsiFilter.showAllPending = false;
      render();
      break;
    }
    case "jeongsi-group": {
      state.jeongsiFilter.group = target.value;
      state.jeongsiFilter.limit = 20;
      render();
      break;
    }
    case "jeongsi-year": {
      state.jeongsiFilter.year = target.value || "전체";
      state.jeongsiFilter.limit = 20;
      updateDynamicArea();
      break;
    }
    case "jeongsi-track-toggle": {
      state.jeongsiFilter.onlyMyTrack = target.value === "mine";
      state.jeongsiFilter.limit = 20;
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
        state.jeongsiFilter.limit = 20;
        updateDynamicArea();
      }
      break;
    }
    case "jeongsi-tier": {
      state.jeongsiFilter.tier = target.value;
      state.jeongsiFilter.limit = 20;
      render();
      break;
    }
    case "jeongsi-tier-btn": {
      state.jeongsiFilter.tier = target.getAttribute("data-val");
      state.jeongsiFilter.limit = 20;
      render();
      break;
    }
    case "jeongsi-search": {
      if (eventType === "change") return;
      if (state.jeongsiFilter.query === target.value) return;
      state.jeongsiFilter.query = target.value;
      state.jeongsiFilter.limit = 20;
      updateDynamicArea();
      break;
    }
    case "jeongsi-clear-search": {
      state.jeongsiFilter.query = "";
      state.jeongsiFilter.limit = 20;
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
      state.jeongsiFilter.limit = (state.jeongsiFilter.limit || 20) + 20;
      updateDynamicArea();
      break;
    }
    case "jeongsi-show-all-pending": {
      state.jeongsiFilter.showAllPending = true;
      updateDynamicArea();
      break;
    }
    // P0-03 & P2-08: 환산 모드 탭 / 9·5등급 공식 체제 전환 시 포커스 유지 + SR 낭독
    case "conv-mode": {
      const mode = target.getAttribute("data-val");
      if (["rank", "5to9", "9to5"].includes(mode)) {
        state.conv.mode = mode;
        render({
          restoreFocusSelector: `[data-action="conv-mode"][data-val="${mode}"]`,
          srMessage: `${target.textContent?.trim() || mode} 모드로 전환했어요.`,
        });
      }
      break;
    }
    case "conv-rank-system": {
      const sys = target.getAttribute("data-val") === "5" ? "5" : "9";
      state.conv.rankSystem = sys;
      render({
        restoreFocusSelector: `[data-action="conv-rank-system"][data-val="${sys}"]`,
        srMessage: `${sys}등급제 공식 석차등급 기준으로 전환했어요.`,
      });
      break;
    }
    case "conv-step": {
      const delta = Number(target.getAttribute("data-delta") || 0);
      if (state.conv.mode === "5to9") {
        const cur = typeof state.conv.val5 === "number" ? state.conv.val5 : 2.0;
        state.conv.val5 = clampGpa(cur + delta, "5");
        state.conv.val5Input = state.conv.val5.toFixed(2);
      } else {
        const cur = typeof state.conv.val9 === "number" ? state.conv.val9 : 3.0;
        state.conv.val9 = clampGpa(cur + delta, "9");
        state.conv.val9Input = state.conv.val9.toFixed(2);
      }
      render();
      break;
    }
    // P0-03 엄격 입력 계약: 소수("1.5")·공란·0·음수·범위 초과 시 절대 parseInt 절삭이나 지난 정상값 재사용 금지!
    case "conv-input-5": {
      state.conv.val5Input = target.value;
      const check = validateAverageGradeInput(target.value, "5");
      state.conv.val5 = check.valid ? check.value : null;
      updateDynamicArea();
      break;
    }
    case "conv-input-9": {
      state.conv.val9Input = target.value;
      const check = validateAverageGradeInput(target.value, "9");
      state.conv.val9 = check.valid ? check.value : null;
      updateDynamicArea();
      break;
    }
    case "conv-rank": {
      state.conv.rankInput = target.value;
      const check = validateRankInputs(state.conv.rankInput, state.conv.totalInput, state.conv.tieInput);
      if (check.valid) state.conv.rank = check.rank;
      updateDynamicArea();
      break;
    }
    case "conv-tie": {
      state.conv.tieInput = target.value;
      const check = validateRankInputs(state.conv.rankInput, state.conv.totalInput, state.conv.tieInput);
      if (check.valid) state.conv.tieCount = check.tieCount;
      updateDynamicArea();
      break;
    }
    case "conv-total": {
      state.conv.totalInput = target.value;
      const check = validateRankInputs(state.conv.rankInput, state.conv.totalInput, state.conv.tieInput);
      if (check.valid) state.conv.total = check.total;
      updateDynamicArea();
      break;
    }
    case "conv-unrecorded": {
      state.conv.unrecorded = Boolean(target.checked);
      render({ restoreFocusSelector: '[data-action="conv-unrecorded"]' });
      break;
    }
    case "apply-conv-to-susi": {
      state.isExampleScoreMode = false;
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
      render({ restoreFocusSelector: `[data-action="strat-set"][data-key="${key}"][data-val="${val}"]` });
      break;
    }
    case "strat-toggle": {
      const key = target.getAttribute("data-key");
      state.strategy[key] = !state.strategy[key];
      render({ restoreFocusSelector: `[data-action="strat-toggle"][data-key="${key}"]` });
      break;
    }
    case "strat-career-count": {
      state.strategy.careerElectivesCount = Number(target.value);
      render({ restoreFocusSelector: "#strat-career-select" });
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
        render({ restoreFocusSelector: focusSel });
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
      if (state.view === "susi" || state.view === "jeongsi" || state.view === "tree" || state.view === "bottomup") {
        updateDynamicArea({ restoreFocusSelector: focusSel });
      } else {
        render({ restoreFocusSelector: focusSel });
      }
      break;
    }
    case "clear-saved": {
      state.savedIds = [];
      render();
      showToast("담아둔 대학 목록을 비웠어요.");
      break;
    }
    case "clear-compare": {
      state.compareIds = [];
      render();
      showToast("비교 목록을 비웠어요.");
      break;
    }
    case "toggle-share-saved-ids": {
      state.shareOptions.includeSavedIds = Boolean(target.checked);
      render({ restoreFocusSelector: '[data-action="toggle-share-saved-ids"]' });
      break;
    }
    case "toggle-share-sensitive": {
      state.shareOptions.includeSensitiveProfile = Boolean(target.checked);
      render({ restoreFocusSelector: '[data-action="toggle-share-sensitive"]' });
      break;
    }
    case "toggle-text-sensitive": {
      state.shareOptions.includeSensitiveInText = Boolean(target.checked);
      render({ restoreFocusSelector: '[data-action="toggle-text-sensitive"]' });
      break;
    }
    case "toggle-print-sensitive": {
      state.shareOptions.includeSensitiveInPrint = Boolean(target.checked);
      render({ restoreFocusSelector: '[data-action="toggle-print-sensitive"]' });
      break;
    }
    case "toggle-persist-scores": {
      state.persistSensitiveScores = Boolean(target.checked);
      persistState();
      showToast(state.persistSensitiveScores ? "이 기기에 내 성적 입력을 기억해요." : "성적 영구 저장을 껐어요.");
      render({ restoreFocusSelector: '[data-action="toggle-persist-scores"]' });
      break;
    }
    // P1-05: 화면 초기화와 영구 저장소 삭제를 분리 검증 (저장소 실패 시 '모두 지웠어요' 오표시 금지!)
    case "clear-all-data": {
      let storageCleared = false;
      try {
        localStorage.removeItem(STORAGE_KEY);
        for (const k of LEGACY_STORAGE_KEYS) localStorage.removeItem(k);
        const remaining = localStorage.getItem(STORAGE_KEY);
        storageCleared = remaining === null;
      } catch {
        storageCleared = false;
      }
      state = structuredClone(DEFAULT_STATE);
      state.storageBlocked = !storageCleared;
      if (window.location.search) {
        history.replaceState(null, "", `${window.location.pathname}#tree`);
      }
      render({ focusHeading: true });
      if (storageCleared) {
        showToast("화면의 입력과 브라우저 저장 기록을 모두 지웠어요.");
      } else {
        showToast("화면의 입력은 지웠지만 브라우저 저장소 접근이 제한되어 영구 저장소 삭제를 확인하지 못했어요.");
      }
      break;
    }
    case "apply-shared-to-local": {
      state.isSharedPreview = false;
      state.sharedLinkMeta = null;
      localBackupState = null;
      persistState();
      // P1-05: 구형 쿼리 공유(?...) URL 쿼리 파라미터 완전 제거!
      history.replaceState(null, "", `${window.location.pathname}#summary`);
      render();
      showToast("공유 목록을 내 저장소에 반영하고 주소를 정리했어요.");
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
      // P1-05: 미리보기 종료 시 구형 쿼리(?gpa=...)를 URL에서 제거!
      history.replaceState(null, "", `${window.location.pathname}#summary`);
      render({ focusHeading: true });
      showToast("내 기존 저장 상태로 돌아왔고 주소를 정리했어요.");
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
      const url = buildShareUrl(`${window.location.origin}${window.location.pathname}`, state, {
        includeSavedIds: state.shareOptions?.includeSavedIds !== false,
        includeSensitiveProfile: false,
      });
      copyToClipboard(url, "성적이 제외된 기본 공유 링크를 복사했어요!");
      break;
    }
    case "confirm-copy-sensitive-share": {
      const url = buildShareUrl(`${window.location.origin}${window.location.pathname}`, state, {
        includeSavedIds: state.shareOptions?.includeSavedIds !== false,
        includeSensitiveProfile: true,
      });
      copyToClipboard(url, "성적 포함 공유 링크를 복사했어요. 전달 범위에 주의해 주세요.");
      break;
    }
    case "copy-summary-text": {
      const includeSensitive = state.shareOptions?.includeSensitiveInText === true;
      const savedItems = getSavedEvaluatedItems(state, data, { includeScores: includeSensitive });
      const strategyResult = includeSensitive
        ? evaluateStrategy(
            {
              scale: state.scale,
              gpa: state.gpa,
              gradeYear: state.gradeYear || "",
              track: state.track || "",
              ...state.strategy,
            },
            data.inquiry2028
          )
        : null;
      const text = buildSummaryMarkdown({
        profile: includeSensitive ? state : null,
        savedItems,
        strategyResult,
        includeProfile: includeSensitive,
      });
      copyToClipboard(
        text,
        includeSensitive
          ? "성적이 포함된 요약 텍스트를 복사했어요."
          : "성적이 제외된 요약·상담 텍스트를 복사했어요!"
      );
      break;
    }
    case "copy-compare-csv": {
      const items = getCompareEvaluatedItems(state, data, { includeScores: false });
      const csv = buildComparisonCsv(items, getOrBuildUnivMap(data.universities));
      copyToClipboard(csv, "비교 결과 표 파일을 복사했어요!");
      break;
    }
    case "download-compare-csv": {
      const items = getCompareEvaluatedItems(state, data, { includeScores: false });
      const csv = buildComparisonCsv(items, getOrBuildUnivMap(data.universities));
      try {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = getComparisonCsvFilename();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast("비교 표 파일을 내려받았어요.");
      } catch {
        state.clipboardFallbackText = csv;
        render();
        showToast("자동 저장이 차단되어 아래 복사 영역에 표 내용을 표시했어요.");
      }
      break;
    }
    case "eng-select-univ": {
      if (!state.englishImpact) {
        state.englishImpact = { univId: "u_137", courses: DEFAULT_SAMPLE_COURSES.map((c) => ({ ...c })) };
      }
      const uid = target.value || "u_137";
      state.englishImpact.univId = uid;
      const updateEngResults = () => {
        const area = document.getElementById("english-impact-results");
        if (area) area.innerHTML = renderEnglishImpactResultsOnly(state, data);
        persistState();
      };
      updateEngResults();
      if (official2027Loader && uid) {
        official2027Loader.ensureCampus(uid).then(updateEngResults).catch(() => {});
      }
      break;
    }
    case "eng-load-sample": {
      if (!state.englishImpact) state.englishImpact = { univId: "u_137", courses: [] };
      state.englishImpact.courses = DEFAULT_SAMPLE_COURSES.map((c) => ({ ...c }));
      render();
      showToast("시험값(26과목 · 모두 4단위)을 불러왔어요.");
      break;
    }
    case "eng-clear-courses": {
      if (!state.englishImpact) state.englishImpact = { univId: "u_137", courses: [] };
      state.englishImpact.courses = [];
      render();
      showToast("입력된 과목을 모두 비웠어요.");
      break;
    }
    case "eng-add-course": {
      if (!state.englishImpact) {
        state.englishImpact = { univId: "u_137", courses: [] };
      }
      const area = target.getAttribute("data-area") || "기타";
      const countInArea = state.englishImpact.courses.filter((c) => c.area === area).length;
      state.englishImpact.courses.push({ area, name: `${area} ${countInArea + 1}`, grade: 3, credits: 4 });
      render();
      break;
    }
    case "eng-remove-course": {
      const idx = Number(target.getAttribute("data-idx"));
      if (state.englishImpact && Array.isArray(state.englishImpact.courses) && idx >= 0 && idx < state.englishImpact.courses.length) {
        state.englishImpact.courses.splice(idx, 1);
        render();
      }
      break;
    }
    case "eng-set-grade": {
      const idx = Number(target.getAttribute("data-idx"));
      const val = Number(target.value);
      if (state.englishImpact?.courses?.[idx] && Number.isFinite(val) && val >= 1 && val <= 9) {
        state.englishImpact.courses[idx].grade = val;
        const area = document.getElementById("english-impact-results");
        if (area) area.innerHTML = renderEnglishImpactResultsOnly(state, data);
        persistState();
      }
      break;
    }
    case "eng-set-credits": {
      const idx = Number(target.getAttribute("data-idx"));
      const val = Number(target.value);
      if (state.englishImpact?.courses?.[idx] && Number.isFinite(val) && val > 0 && val <= 20) {
        state.englishImpact.courses[idx].credits = val;
        const area = document.getElementById("english-impact-results");
        if (area) area.innerHTML = renderEnglishImpactResultsOnly(state, data);
        persistState();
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
    state.clipboardFallbackText = text;
    if (state.view === "ai") {
      state.ai.exportFallbackText = text;
      updateDynamicArea();
      showToast("클립보드 자동 복사가 차단되었어요. 아래 직접 복사 영역에서 복사해 주세요.");
      return;
    }
    if (state.view === "summary") {
      render();
    }
    showToast("클립보드 자동 복사가 차단되었어요. 요약 화면의 복사 영역에서 직접 복사해 주세요.");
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
    const detailParsed = parseDetailHash(rawHash);
    if (detailParsed) {
      state.view = "bottomup";
      state.bottomup.selectedTarget = detailParsed.target;
      state.bottomup.entryOrigin = detailParsed.origin;
      state.bottomup.lastChangeNotice = "";
      state.bottomup.recommendationClauseChoice = null;
      state.bottomup.selectedRowIds = { gyogwa: null, hakjong: null, nonsul: null, silgi: null, jeongsi: null };
      state.bottomup.pendingRowId = detailParsed.rowId;
      resolvePendingDeepLinkRow();
      render({ focusHeading: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      ensureDataForCurrentView();
      return;
    }
    const hashView = rawHash.replace(/^#/, "") || getDefaultV2View();
    if (VALID_VIEWS.includes(hashView) && hashView !== state.view) {
      setView(hashView, false);
    }
  });

  window.addEventListener("storage", (e) => {
    if (state.isSharedPreview || e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue);
      const { state: clean } = sanitizeStoredState(parsed, DEFAULT_STATE);
      state.savedIds = clean.savedIds;
      state.compareIds = clean.compareIds;
      if (state.view === "summary") render();
      else updateNavIndicators();
    } catch {
      // ignore malformed cross-tab storage payload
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

  const openSourceModal = () => {
    const modal = document.getElementById("lt-source-modal");
    const body = document.getElementById("lt-source-body");
    if (!modal || !body) return;
    body.innerHTML = renderSourceModalBodyHtml();
    modal.hidden = false;
    document.getElementById("close-source-btn")?.focus();
  };

  const closeSourceModal = () => {
    const modal = document.getElementById("lt-source-modal");
    if (modal) modal.hidden = true;
  };

  document.getElementById("close-source-btn")?.addEventListener("click", closeSourceModal);
  document.getElementById("lt-source-modal")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeSourceModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const srcModal = document.getElementById("lt-source-modal");
      if (srcModal && !srcModal.hidden) closeSourceModal();
    }
  });

  document.addEventListener("click", (e) => {
    for (const id of ["nav-more-menu", "mobile-more-menu", "v2-more-menu"]) {
      const moreMenu = document.getElementById(id);
      if (moreMenu && moreMenu.open && !moreMenu.contains(e.target)) {
        moreMenu.open = false;
      }
    }
    if (e.target.closest("[data-v2-open-source]")) {
      const v2More = document.getElementById("v2-more-menu");
      if (v2More) v2More.open = false;
      openSourceModal();
      return;
    }
    if (e.target.closest("[data-v2-open-glossary]")) {
      const v2More = document.getElementById("v2-more-menu");
      if (v2More) v2More.open = false;
      document.getElementById("open-glossary-btn")?.click();
      return;
    }
    const navEl = e.target.closest("[data-nav]");
    if (navEl) {
      const v2More = document.getElementById("v2-more-menu");
      if (v2More) v2More.open = false;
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
    if (!actionEl) return;
    // P1-04 첫 클릭 버그 방지: 검색 입력창 blur 시 발생하는 change 이벤트로 결과 리스트 DOM을 재생성하지 않음!
    const act = actionEl.getAttribute("data-action");
    if (SEARCH_INPUT_ACTIONS.has(act)) return;
    if (actionEl.tagName === "SELECT" || actionEl.tagName === "INPUT") {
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
  setupGlossaryModal();
  setupEvents();

  await loadCoreDatasets(data, loadStatus, defaultFetchJson);
  updateFooterDataDates();
  chunkLoader = createChunkLoader(data, defaultFetchJson, loadStatus);
  official2027Loader = createOfficial2027Loader(data, defaultFetchJson, loadStatus);

  render();
  await ensureDataForCurrentView();

  // 첫 화면 바로 검색이 즉시 응답하도록 백그라운드에서 분할 입결 데이터 선적재
  if (state.view === "tree" && state.tree?.step === "root" && chunkLoader) {
    chunkLoader.ensureAll().then(() => {
      if (state.view === "tree" && state.tree?.step === "root" && state.tree.quickQuery) {
        updateDynamicArea();
      }
    }).catch(() => {});
  }
}

init();
