import { GLOSSARY } from "./core/glossary.js";
import { matchKoreanSearch } from "./core/evaluator.js";
import { encodeShareState, decodeShareState, buildSummaryMarkdown } from "./core/summary.js";
import { evaluateStrategy } from "./core/strategy.js";
import { renderHomeView, renderHomeLiveSection } from "./views/homeView.js";
import { renderTreeView, renderTreeInputHint, renderTreeResultDynamicArea } from "./views/treeView.js";
import { hasTreeDataForSusiType } from "./core/tree.js";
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
import { renderSummaryView, getSavedEvaluatedItems } from "./views/summaryView.js";
import { escapeHtml } from "./icons.js";

const STORAGE_KEY = "ipsi_coach_state_v2";
const LEGACY_STORAGE_KEY = "ipsi_coach_state_v1";
const VALID_VIEWS = ["tree", "bottomup", "techtree", "calendar", "home", "susi", "jeongsi", "converter", "strategy", "summary"];

const DEFAULT_TREE_STATE = {
  step: "root", // "root" | "susi-type" | "input" | "result"
  path: null, // "susi" | "jeongsi"
  susiType: null, // "교과" | "학종" | "논술" | "실기·특기자"
  hakjongStrengths: [],
  region: "전체",
  tier: "전체",
  group: "전체",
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
  },
  techtree: {
    mode: "susi", // "susi" | "jeongsi" | "saenggibu"
    susiUpgrades: { kor: 0, math: 0, eng: 0 },
    extraKor: 0,
    extraMath: 0,
  },
  calendar: {
    gradeFilter: "all", // "all" | "g1" | "g2" | "g3"
    selectedMonth: getCurrentMonth(),
  },
  scale: "5",
  gradeYear: "고2-2",
  track: "이과",
  gpa: 2.1,
  pct: 78.0,
  engGrade: 2,
  subjPct: { kor: 78, math: 79, inq: 77 },
  savedIds: [],
  susiFilter: {
    region: "전체",
    admType: "전체",
    tier: "전체",
    onlyMyTrack: true,
    query: "",
    limit: 40,
    showAllPending: false,
  },
  jeongsiFilter: {
    region: "전체",
    group: "전체",
    tier: "전체",
    onlyMyTrack: true,
    query: "",
    limit: 40,
    showAllPending: false,
  },
  conv: {
    mode: "5to9",
    val5: 2.1,
    val9: 3.1,
    rank: 15,
    total: 200,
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

let state = loadInitialState();
let data = {
  universities: [],
  susi: [],
  jeongsi: [],
  inquiry2028: null,
  strategyRules: null,
  recommendedSubjects: null,
  calendarSchedule: null,
};

let toastTimer = null;
let isComposing = false;
let lastModalTrigger = null;

function loadInitialState() {
  let merged = structuredClone(DEFAULT_STATE);
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      merged = {
        ...merged,
        ...saved,
        // 첫 화면은 항상 입시 트리에서 시작 (URL 해시나 공유 링크로 진입한 경우 아래에서 우선 적용)
        view: "tree",
        tree: { ...structuredClone(DEFAULT_TREE_STATE), ...(saved.tree || {}), step: "root" },
        bottomup: { ...merged.bottomup, ...(saved.bottomup || {}), selectedTarget: null },
        techtree: {
          ...merged.techtree,
          ...(saved.techtree || {}),
          susiUpgrades: { ...merged.techtree.susiUpgrades, ...(saved.techtree?.susiUpgrades || {}) },
        },
        calendar: {
          gradeFilter: normalizeGradeFilter(saved.calendar?.gradeFilter || "all"),
          selectedMonth: getCurrentMonth(),
        },
        susiFilter: { ...merged.susiFilter, ...(saved.susiFilter || {}) },
        jeongsiFilter: { ...merged.jeongsiFilter, ...(saved.jeongsiFilter || {}) },
        conv: { ...merged.conv, ...(saved.conv || {}) },
        strategy: { ...merged.strategy, ...(saved.strategy || {}) },
        subjPct: { ...merged.subjPct, ...(saved.subjPct || {}) },
      };
    }
  } catch {
    // ignore storage errors
  }

  // URL 공유 파라미터가 있으면 우선 적용
  if (window.location.search && window.location.search.length > 1) {
    const shared = decodeShareState(window.location.search);
    if (shared.scale) merged.scale = shared.scale;
    if (shared.gradeYear) merged.gradeYear = shared.gradeYear;
    if (shared.track) merged.track = shared.track;
    if (shared.gpa != null) merged.gpa = shared.gpa;
    if (shared.pct != null) merged.pct = shared.pct;
    if (shared.engGrade != null) merged.engGrade = shared.engGrade;
    if (shared.region) merged.susiFilter.region = shared.region;
    if (shared.savedIds) {
      merged.savedIds = shared.savedIds;
      merged.view = "summary";
    }
  }

  // URL 해시(#susi 등)가 있으면 해당 화면으로 바로 이동
  const hashView = window.location.hash.replace(/^#/, "");
  if (VALID_VIEWS.includes(hashView)) {
    merged.view = hashView;
  }

  return merged;
}

function persistState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2400);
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
    if (isTreeMode) {
      modeBtn.setAttribute("data-action", "enter-virtual-mode");
      modeBtn.setAttribute("aria-label", "자유 가상 탐색 모드로 전환");
      modeBtn.innerHTML = `<span>가상 탐색</span>`;
    } else {
      modeBtn.setAttribute("data-action", "tree-reset");
      modeBtn.setAttribute("aria-label", "입시 트리 첫 화면으로 이동");
      modeBtn.innerHTML = `<span>입시 트리</span>`;
    }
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

function render() {
  const main = document.getElementById("app-main");
  if (!main) return;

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
}

/**
 * 입력창(검색어·숫자 입력)을 파괴하지 않고 결과 영역만 부분 갱신하여
 * 한글 IME 조합과 소수점 타이핑이 절대 끊기지 않게 유지한다.
 */
function updateDynamicArea() {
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
      if (summaryBtn) summaryBtn.textContent = `상담 요약 카드 보기 (담아둔 대학 ${state.savedIds.length}개)`;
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
      if (area) area.innerHTML = renderBottomupSearchResults(state, data);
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
    if (area) area.innerHTML = renderSusiResultsSection(state, data);
    const clearBtn = document.getElementById("susi-search-clear");
    if (clearBtn) clearBtn.hidden = !state.susiFilter.query;
  } else if (state.view === "jeongsi") {
    const area = document.getElementById("jeongsi-dynamic-area");
    if (area) area.innerHTML = renderJeongsiResultsSection(state, data);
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
}

function clampGpa(val, scale) {
  const max = scale === "5" ? 5.0 : 9.0;
  return Math.round(Math.min(max, Math.max(1.0, val)) * 100) / 100;
}

function clampPct(val) {
  return Math.round(Math.min(100, Math.max(0, val)) * 10) / 10;
}

function setView(viewName, syncHash = true) {
  const next = VALID_VIEWS.includes(viewName) ? viewName : "tree";
  state.view = next;
  if (syncHash && window.location.hash !== `#${next}`) {
    history.pushState(null, "", `#${next}`);
  }
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function resetTreeFilters() {
  state.tree.region = "전체";
  state.tree.tier = "전체";
  state.tree.group = "전체";
  state.tree.onlyMyTrack = true;
  state.tree.query = "";
  state.tree.limit = 30;
  state.tree.prepRegion = "전체";
  state.tree.prepQuery = "";
  state.tree.prepLimit = 16;
}

function handleAction(target, eventType) {
  const action = target.getAttribute("data-action");
  if (!action) return;

  switch (action) {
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
        render();
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      break;
    }
    case "bu-jump-target": {
      const univId = target.getAttribute("data-univ-id");
      const dept = target.getAttribute("data-dept");
      if (univId && dept) {
        state.bottomup.selectedTarget = { univId, dept };
        setView("bottomup");
      }
      break;
    }
    case "bu-clear-target": {
      state.bottomup.selectedTarget = null;
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "tt-mode": {
      const mode = target.getAttribute("data-val");
      if (["susi", "jeongsi", "saenggibu"].includes(mode)) {
        state.techtree.mode = mode;
        render();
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
        state.techtree.extraKor = Math.max(0, Math.min(5, (state.techtree.extraKor || 0) + delta));
        render();
      } else if (subj === "math") {
        state.techtree.extraMath = Math.max(0, Math.min(5, (state.techtree.extraMath || 0) + delta));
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
    case "tree-choose-path": {
      const chosen = target.getAttribute("data-val");
      state.tree.path = chosen;
      state.tree.susiType = null;
      resetTreeFilters();
      state.tree.step = chosen === "susi" ? "susi-type" : "input";
      state.view = "tree";
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "tree-choose-susi-type": {
      const sub = target.getAttribute("data-val");
      state.tree.path = "susi";
      state.tree.susiType = sub;
      resetTreeFilters();
      state.tree.step = hasTreeDataForSusiType(data.susi, sub) ? "input" : "result";
      state.view = "tree";
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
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
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
      break;
    }
    case "tree-edit-input": {
      state.tree.step = "input";
      render();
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
        if (state.tree.path === "susi" && !hasTreeDataForSusiType(data.susi, state.tree.susiType)) {
          state.tree.step = "susi-type";
        } else {
          state.tree.step = "input";
        }
      }
      render();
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
        state.jeongsiFilter.group = state.tree.group;
        state.jeongsiFilter.tier = state.tree.tier;
        state.jeongsiFilter.onlyMyTrack = state.tree.onlyMyTrack;
        state.jeongsiFilter.query = state.tree.query;
        setView("jeongsi");
      } else {
        state.susiFilter.admType =
          state.tree.susiType === "교과" || state.tree.susiType === "학종" ? state.tree.susiType : "전체";
        state.susiFilter.region = state.tree.region;
        state.susiFilter.tier = state.tree.tier;
        state.susiFilter.onlyMyTrack = state.tree.onlyMyTrack;
        state.susiFilter.query = state.tree.query;
        setView("susi");
      }
      break;
    }
    case "set-scale": {
      const nextScale = target.getAttribute("data-val");
      state.scale = nextScale;
      state.gpa = clampGpa(state.gpa, nextScale);
      if (nextScale === "5") state.conv.val5 = state.gpa;
      else state.conv.val9 = state.gpa;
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
      state.gpa = clampGpa(state.gpa + delta, state.scale);
      if (state.scale === "5") state.conv.val5 = state.gpa;
      else state.conv.val9 = state.gpa;
      render();
      break;
    }
    case "input-gpa": {
      const maxGpa = state.scale === "5" ? 5.0 : 9.0;
      const v = parseFloat(target.value);
      if (eventType === "input") {
        if (Number.isFinite(v) && v >= 1.0 && v <= maxGpa) {
          state.gpa = Math.round(v * 100) / 100;
          if (state.scale === "5") state.conv.val5 = state.gpa;
          else state.conv.val9 = state.gpa;
          updateDynamicArea();
        }
      } else if (eventType === "change") {
        if (!Number.isFinite(v)) {
          target.value = state.gpa.toFixed(2);
        } else {
          const clamped = clampGpa(v, state.scale);
          if (Math.abs(clamped - v) > 0.001) {
            showToast(`${state.scale}등급제는 1.00 ~ ${maxGpa.toFixed(2)} 사이로 입력해 주세요.`);
          }
          state.gpa = clamped;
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
    case "susi-track-toggle": {
      state.susiFilter.onlyMyTrack = target.value === "mine";
      state.susiFilter.limit = 40;
      render();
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
      state.susiFilter = {
        ...DEFAULT_STATE.susiFilter,
      };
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
    case "jeongsi-track-toggle": {
      state.jeongsiFilter.onlyMyTrack = target.value === "mine";
      state.jeongsiFilter.limit = 40;
      render();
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
      state.jeongsiFilter = {
        ...DEFAULT_STATE.jeongsiFilter,
      };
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
    case "apply-conv-to-susi": {
      state.scale = target.getAttribute("data-scale");
      state.gpa = Number(target.getAttribute("data-gpa"));
      setView("susi");
      showToast(`${state.scale}등급제 ${state.gpa.toFixed(2)}등급으로 수시 목록을 열었어요.`);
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
      const id = target.getAttribute("data-id");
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
      if (state.view === "susi" || state.view === "jeongsi" || state.view === "tree" || state.view === "bottomup") {
        updateDynamicArea();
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
    case "print-summary": {
      window.print();
      break;
    }
    case "copy-share-url": {
      const qs = encodeShareState({
        scale: state.scale,
        gradeYear: state.gradeYear,
        track: state.track,
        gpa: state.gpa,
        pct: state.pct,
        engGrade: state.engGrade,
        region: state.susiFilter.region,
        savedIds: state.savedIds,
      });
      const url = `${window.location.origin}${window.location.pathname}?${qs}`;
      copyToClipboard(url, "공유 링크를 복사했어요!");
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
      });
      copyToClipboard(text, "카톡 공유용 요약 텍스트를 복사했어요!");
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
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    showToast(successMsg);
  } catch {
    showToast("복사에 실패했어요. 인쇄 버튼을 이용해 주세요.");
  }
}

function renderGlossaryItems(query = "") {
  const list = document.getElementById("glossary-list");
  if (!list) return;
  const entries = Object.values(GLOSSARY).filter(
    (item) => !query || matchKoreanSearch(`${item.term} ${item.plain} ${item.category || ""}`, query)
  );
  if (entries.length === 0) {
    list.innerHTML = `<p class="source-caption" style="text-align:center; padding:24px 0;">일치하는 용어가 없어요. 다른 단어로 검색해 보세요.</p>`;
    return;
  }
  let html = "";
  let prevCat = null;
  for (const item of entries) {
    if (item.category && item.category !== prevCat) {
      prevCat = item.category;
      html += `<div class="glossary-cat-title">${escapeHtml(item.category)}</div>`;
    }
    html += `
      <div class="glossary-item">
        <div class="glossary-term">${escapeHtml(item.term)}</div>
        <div class="glossary-plain">${escapeHtml(item.plain)}</div>
      </div>`;
  }
  list.innerHTML = html;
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
    const hashView = window.location.hash.replace(/^#/, "") || "tree";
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
    if (actionEl && actionEl.tagName === "INPUT") {
      handleAction(actionEl, "input");
    }
  });
}

async function init() {
  setupGlossaryModal();
  setupEvents();

  try {
    const [univs, susi, jeongsi, inquiry2028, strategyRules, recommendedSubjects, calendarSchedule] = await Promise.all([
      fetch("./data/universities.json").then((r) => r.json()),
      fetch("./data/susi-cutoffs.json").then((r) => r.json()),
      fetch("./data/jeongsi-cutoffs.json").then((r) => r.json()),
      fetch("./data/inquiry-2028.json").then((r) => r.json()),
      fetch("./data/strategy-rules.json").then((r) => r.json()),
      fetch("./data/recommended-subjects-2028.json").then((r) => r.json()),
      fetch("./data/calendar-schedule.json").then((r) => r.json()),
    ]);
    data = {
      universities: univs,
      susi,
      jeongsi,
      inquiry2028,
      strategyRules,
      recommendedSubjects,
      calendarSchedule,
    };

    // 삭제·변경된 ID가 savedIds에 남아있으면 정리하여 배지 숫자와 실제 요약표 일치 보장
    const validIds = new Set([...susi.map((r) => r.id), ...jeongsi.map((r) => r.id)]);
    state.savedIds = state.savedIds.filter((id) => validIds.has(id));

    render();
  } catch (err) {
    const main = document.getElementById("app-main");
    if (main) {
      main.innerHTML = `
        <div class="card">
          <h2 class="section-title">데이터를 불러오지 못했어요</h2>
          <p>정적 웹 서버(예: GitHub Pages 또는 <code>python3 -m http.server</code>)에서 열어 주세요.</p>
          <p class="source-caption">${escapeHtml(String(err))}</p>
        </div>
      `;
    }
  }
}

init();
