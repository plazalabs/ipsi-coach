/**
 * 앱 전체 공통 메모리 상태 저장소 — WONSUMMER STUDIO
 * - 4개 메뉴(#my, #lamptree, #find, #report)와 테크트리 3탭이 모두 이 한 곳만 읽고 쓴다.
 * - localStorage나 URL에 저장하지 않는다. 이름·학교 필드는 두지 않는다.
 * - 과목별 최종 성적이 있으면 myScore.average로 내신을 계산하고, 없으면 평균 칸 값을 쓴다.
 */

import { SUNEUNG, to9 } from "./lampTree.js";
import { STEP } from "./lampProcess.js";
import { average } from "./myScore.js";
import { rankToGrades } from "./converter.js";

export function createEmptyProcessData() {
  return {
    stepIdx: 0,
    midRows: {}, // { '1-1': [{ name, rank, tie, n, c }] }
    finRows: {}, // { '1-1': [{ name, rank, tie, n, g, c }] }
    left: {}, // { '1-1': '25' }
    open: {}, // { '2-2': ['정보', '지구시스템과학'] }
    mock: {}, // { '3-1 봄 모의': { kor, math, eng, soc, sci, hist } }
    demo: false,
    copiedStep: null,
  };
}

export const store = {
  initialized: false,
  // 1) 내 성적 (평균 또는 과목별) · 기억하기(기본 꺼짐)
  avgMode: "avg", // "avg" | "subj"
  manualG5: null, // number | null (5등급제)
  manualInput5: "",
  manualInput9: "",
  pct: null, // number | null (정시 백분위)
  snInputs: { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" },
  myTerm: "1-1",
  myExamType: "fin", // "fin" | "mid"
  myDemo: false,
  engUnivId: "", // "" = 전체 과목 기본, 그 외 univId (core/englishImpact.js)
  rememberOnDevice: false, // 기본 꺼짐: 켤 때만 localStorage에 저장
  convInput5: "2.50",
  convInput9: "4.11",
  convError: "",

  // 1-b) 물어보기(#ask) · 잘 모르겠어요(#ask guide) UI 상태
  askMode: "home", // "home" | "search" | "guide"
  askQuery: "",
  askBase: "5", // "5" | "9"
  askShowRest: false,
  askShowQualPanel: false,
  askSelectedKey: null,
  askMobileDetailOpen: false,
  guideYear: "모름",
  guideBand: "?",
  guideField: "모름",
  guideStep: "answer", // "rank" | "field" | "answer"
  guideRegion: "", // 빈칸이면 전국
  guideMore: false,
  guideExactMode: false,
  guideExactInput: "",
  guideExactScale: "5",

  // 1-c) 길 지도(#road) · 따라 하기(#follow) UI 상태 (저장하지 않음)
  roadOpen: null,
  follow: { kind: "subject", step: "year", term: null, query: "", known: null },

  // 2) 공통 목표 전구 (최대 3곳) · 상담에 담은 학과 (최대 6곳) · 들은 과목 · 자격
  taken: new Set(),
  quals: new Set(),
  goals: [], // [{ key, tileKey, row }]
  consults: [], // [{ key, kind: 'lamp'|'nonsul', row?, nonsulRow? }]
  termPlan: { "2-1": [], "2-2": [], "3-1": [] },

  // 3) 테크트리(#lamptree) UI 상태
  activeTab: "board", // "board" | "choose" | "process"
  kind: 0, // 0 교과, 1 종합, 2 정시
  dept: "",
  field: null,
  regions: new Set(),
  statusFilter: "all", // "all" | "on" | "near" | "off"
  moreOpen: false,
  mobileFiltersOpen: false,
  selectedKey: null,
  drawerDetailOpen: false,
  mobileDetailOpen: false,
  expandedSubjIds: new Set(),
  mobileTab: "board",
  ltSimOpen: false,
  ltSimKor: 0,
  ltSimMath: 0,
  ltSimEng: 0,
  ltSimQKor: 0,
  ltSimQMath: 0,

  // 4) 과목 고르기 UI 상태 (1-1~3-1 5칸, 1학년 공통 포함)
  chooseTiming: "1-1",
  chooseGradeView: "고1", // "고1" | "고2" | "고3"
  chooseActiveTerm: "2-1",
  chooseArea: "전체",
  chooseRanks: [],
  chooseRanksOpen: false,
  chooseDemo: false,
  chooseActiveParent: "",
  chooseCustomGrade1: { "1-1": [], "1-2": [] },
  chooseCollapsedTerms: new Set(),

  // 5) 판단 순서 UI 상태 (과목별 성적은 #my 및 1학년 칸과 공유)
  proc: createEmptyProcessData(),

  // 6) 대학 찾기(#find) UI 상태
  findKind: "gyogwa", // "gyogwa" | "jonghap" | "nonsul" | "jeongsi"
  findQuery: "",
  findKindAuto: false, // 검색 결과가 있는 전형으로 자동 전환된 상태인지
  findAskBase: "5",
  findRegions: new Set(),
  findSortKey: "gap", // "gap" | "cut" | "univ" | "quota" | "comp"
  findSortDir: "asc",
  findSelectedKey: null,
  findMobileDetailOpen: false,
  findRecChoice: null,
  findShowQualPanel: false,
  findAdvOpen: false,
  findYear: "all", // "all" | "2026" | "2025" | "2024"
  findGroup: "all", // "all" | "가군" | "나군" | "다군"
  findField: "all", // "all" | "문과" | "이과"
  findStatus: "all", // "all" | "on" | "near" | "off"
  findTrackSub: "",

  // 7) 상담 요약(#report) UI 상태
  reportTodos: null, // null이면 판단 순서 지금 시점 card.todo에서 자동 생성
  reportCopied: false,
  reportHideScoresOnPrint: false,
  reportViewMode: "table", // "table" | "cards"
  reportShareNotice: "",
  reportShareIncludeScores: false,
  reportShareConfirmed: false,
};

export const REMEMBER_STORAGE_KEY = "ipsi_coach_easy_v1";

export function ensureStoreInitialized(D) {
  if (!D || store.initialized) return;
  const initialNames = SUNEUNG.slice(5, 8); // 대수, 미적분Ⅰ, 확률과 통계
  store.taken = new Set();
  for (const name of initialNames) {
    const idx = D.subj.indexOf(name);
    if (idx >= 0) store.taken.add(idx);
  }
  store.initialized = true;
  restorePendingPicks(D);
}

// 기억해 둔 목표·담은 학과의 열쇠말을 지금 자료의 줄로 되돌린다 (자료에서 사라진 줄은 버린다)
let pendingPicks = null;
function restorePendingPicks(D) {
  if (!pendingPicks) return;
  const { goals, consults } = pendingPicks;
  pendingPicks = null;
  const want = new Set([...goals, ...consults.filter((c) => typeof c === "string").map((c) => c.replace(/^lamp\|/, ""))]);
  const byKey = new Map();
  for (const r of D.row) {
    const k = getRowGoalKey(r);
    if (want.has(k)) byKey.set(k, r);
  }
  if (store.goals.length === 0) {
    store.goals = goals.filter((k) => byKey.has(k)).slice(0, 3).map((k) => ({ key: k, tileKey: getRowTileKey(byKey.get(k)), row: byKey.get(k) }));
  }
  if (store.consults.length === 0) {
    store.consults = consults
      .map((c) => {
        if (typeof c === "string") {
          const row = byKey.get(c.replace(/^lamp\|/, ""));
          return row ? { key: c, kind: "lamp", row } : null;
        }
        return c && typeof c.key === "string" && c.nonsulRow && typeof c.nonsulRow === "object" ? { key: c.key, kind: "nonsul", nonsulRow: c.nonsulRow } : null;
      })
      .filter(Boolean)
      .slice(0, 6);
  }
}

const REMEMBER_TERMS = ["1-1", "1-2", "2-1", "2-2", "3-1"];
function cleanRememberedRows(v) {
  const out = {};
  if (!v || typeof v !== "object") return out;
  for (const t of REMEMBER_TERMS) {
    if (!Array.isArray(v[t])) continue;
    out[t] = v[t]
      .filter((x) => x && typeof x === "object")
      .slice(0, 40)
      .map((x) => Object.fromEntries(["name", "rank", "tie", "n", "g", "c"].map((k) => [k, x[k] == null ? "" : String(x[k]).slice(0, 40)])));
  }
  return out;
}

export function getRowGoalKey(r) {
  return `${r[0]}|${r[9]}|${r[3]}|${r[1]}|${r[2]}`;
}

export function getRowTileKey(r) {
  return `${r[0]}|${r[9]}|${r[3]}`;
}

export function fmtUnivCampus(r, D) {
  const base = D.univ[r[0]][0];
  return r[9] ? `${base} ${r[9]}` : base;
}

export function getAllFinalSubjectRows() {
  const out = [];
  const terms = ["1-1", "1-2", "2-1", "2-2", "3-1"];
  for (const t of terms) {
    const rows = store.proc.finRows[t] || [];
    for (const r of rows) {
      const hasRank = r.rank !== "" && r.rank != null;
      const hasN = r.n !== "" && r.n != null;
      const tieVal = r.tie !== "" && r.tie != null ? r.tie : 1;
      let resolvedG = r.g !== "" && r.g != null ? Number(r.g) : null;
      if (hasRank && hasN) {
        const calc = rankToGrades(r.rank, r.n, { tieCount: tieVal, gradeSystem: "5" });
        if (calc && calc.status === "calculated") {
          resolvedG = calc.grade5;
        } else {
          // 입력 오류(동점 범위 초과·소수 등) 시 잘못된 등급 계산 차단
          resolvedG = null;
        }
      }
      out.push({
        term: t,
        name: String(r.name || "").trim(),
        rank: hasRank ? Number(r.rank) : null,
        tie: tieVal,
        n: hasN ? Number(r.n) : null,
        g: resolvedG,
        c: r.c !== "" && r.c != null ? Number(r.c) : null,
      });
    }
  }
  return out;
}

export function upsertFinRowByName(term, name, patch) {
  if (!store.proc.finRows[term]) store.proc.finRows[term] = [];
  const rows = store.proc.finRows[term];
  const cleanName = String(name || "").trim();
  let row = rows.find((r) => String(r.name || "").trim() === cleanName);
  if (!row) {
    row = { name: cleanName, rank: "", tie: "", n: "", g: "", c: "" };
    rows.push(row);
  }
  Object.assign(row, patch);
  const allEmpty =
    (row.g === "" || row.g == null) &&
    (row.rank === "" || row.rank == null) &&
    (row.n === "" || row.n == null) &&
    (row.tie === "" || row.tie == null) &&
    (row.c === "" || row.c == null);
  if (allEmpty) {
    store.proc.finRows[term] = rows.filter((r) => r !== row);
  }
  saveRememberedStateIfEnabled();
}

export function getFinRowByName(term, name) {
  const rows = store.proc.finRows[term] || [];
  const cleanName = String(name || "").trim();
  return rows.find((r) => String(r.name || "").trim() === cleanName) || null;
}

export function getSubjectFinalAverage() {
  const rows = getAllFinalSubjectRows();
  return average(rows);
}

/**
 * 과목별 최종 성적이 있으면 average 우선, 없으면 평균 칸 값.
 * 아무 성적도 없으면 null.
 */
export function getEffectiveG5() {
  const subAvg = getSubjectFinalAverage();
  if (subAvg) return subAvg.g5;
  return store.manualG5;
}

export function getScoreSourceInfo() {
  const subAvg = getSubjectFinalAverage();
  const hasManual = store.manualG5 != null;
  if (subAvg) {
    return {
      g5: subAvg.g5,
      g9: subAvg.g9,
      fromSubjects: true,
      count: subAvg.count,
      weighted: subAvg.weighted,
      bothDiffer: hasManual && Math.abs(subAvg.g5 - store.manualG5) > 0.005,
    };
  }
  if (hasManual) {
    return {
      g5: store.manualG5,
      g9: to9(store.manualG5),
      fromSubjects: false,
      count: 0,
      weighted: false,
      bothDiffer: false,
    };
  }
  return {
    g5: null,
    g9: null,
    fromSubjects: false,
    count: 0,
    weighted: false,
    bothDiffer: false,
  };
}

export function getValidSnFromStore() {
  const out = {};
  for (const key of ["kor", "math", "eng", "soc", "sci"]) {
    const v = Number(store.snInputs[key]);
    if (!Number.isInteger(v) || v < 1 || v > 9) return null;
    out[key] = v;
  }
  if (store.snInputs.hist !== "") {
    const hv = Number(store.snInputs.hist);
    if (Number.isInteger(hv) && hv >= 1 && hv <= 9) {
      out.hist = hv;
    }
  }
  return out;
}

export function hasAnyEnteredScore() {
  return (
    getEffectiveG5() != null ||
    store.pct != null ||
    Boolean(getValidSnFromStore())
  );
}

export function toggleGoalRow(r) {
  const key = getRowGoalKey(r);
  const idx = store.goals.findIndex((g) => g.key === key);
  if (idx >= 0) {
    store.goals.splice(idx, 1);
    saveRememberedStateIfEnabled();
    return false;
  }
  if (store.goals.length >= 3) return false;
  store.goals.push({ key, tileKey: getRowTileKey(r), row: r });
  saveRememberedStateIfEnabled();
  return true;
}

export function removeGoalByKey(key) {
  store.goals = store.goals.filter((g) => g.key !== key);
  saveRememberedStateIfEnabled();
}

export function toggleConsultLampRow(r) {
  const key = `lamp|${getRowGoalKey(r)}`;
  const idx = store.consults.findIndex((c) => c.key === key);
  if (idx >= 0) {
    store.consults.splice(idx, 1);
    saveRememberedStateIfEnabled();
    return false;
  }
  if (store.consults.length >= 6) return false;
  store.consults.push({ key, kind: "lamp", row: r });
  saveRememberedStateIfEnabled();
  return true;
}

export function toggleConsultNonsulRow(nr) {
  const key = `nonsul|${nr.univId || nr.univName}|${nr.dept}|${nr.admissionName}`;
  const idx = store.consults.findIndex((c) => c.key === key);
  if (idx >= 0) {
    store.consults.splice(idx, 1);
    saveRememberedStateIfEnabled();
    return false;
  }
  if (store.consults.length >= 6) return false;
  store.consults.push({ key, kind: "nonsul", nonsulRow: nr });
  saveRememberedStateIfEnabled();
  return true;
}

export function removeConsultByKey(key) {
  store.consults = store.consults.filter((c) => c.key !== key);
  saveRememberedStateIfEnabled();
}

export function getCurrentProcessStepName() {
  const idx = Math.max(0, Math.min(STEP.length - 1, store.proc.stepIdx || 0));
  return STEP[idx][0];
}

// 지어낸 예시 성적 (실제 학생 자료 아님)
export function applyExampleScores() {
  store.manualG5 = 2.5;
  store.manualInput5 = "2.50";
  store.manualInput9 = to9(2.5).toFixed(2);
  store.pct = 78;
  store.snInputs = { kor: "3", math: "3", eng: "2", soc: "3", sci: "3", hist: "2" };
  store.proc.finRows["1-1"] = [
    { name: "공통국어", rank: "48", tie: "1", n: "200", g: "", c: "4" },
    { name: "공통수학", rank: "54", tie: "1", n: "200", g: "", c: "4" },
    { name: "공통영어", rank: "72", tie: "1", n: "200", g: "", c: "4" },
    { name: "통합사회", rank: "42", tie: "1", n: "200", g: "", c: "3" },
    { name: "통합과학", rank: "60", tie: "1", n: "200", g: "", c: "3" },
    { name: "한국사", rank: "36", tie: "1", n: "200", g: "", c: "3" },
  ];
  store.myDemo = true;
  saveRememberedStateIfEnabled();
}

export function saveRememberedStateIfEnabled() {
  if (!store.rememberOnDevice) return;
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const snap = {
      v: 1,
      avgMode: store.avgMode,
      manualG5: store.manualG5,
      manualInput5: store.manualInput5,
      manualInput9: store.manualInput9,
      pct: store.pct,
      snInputs: store.snInputs,
      engUnivId: store.engUnivId,
      finRows: store.proc.finRows,
      midRows: store.proc.midRows,
      termPlan: store.termPlan,
      chooseCustomGrade1: store.chooseCustomGrade1,
      goals: store.goals.map((g) => g.key),
      consults: store.consults.map((c) => (c.kind === "nonsul" ? { key: c.key, nonsulRow: c.nonsulRow } : c.key)),
    };
    window.localStorage.setItem(REMEMBER_STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function clearRememberedState() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(REMEMBER_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function setRememberOnDevice(enabled) {
  store.rememberOnDevice = Boolean(enabled);
  if (store.rememberOnDevice) {
    saveRememberedStateIfEnabled();
  } else {
    clearRememberedState();
  }
}

export function loadRememberedStateIfPresent() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const raw = window.localStorage.getItem(REMEMBER_STORAGE_KEY);
    if (!raw) return false;
    const snap = JSON.parse(raw);
    if (!snap || snap.v !== 1) return false;
    store.rememberOnDevice = true;
    if (snap.avgMode === "avg" || snap.avgMode === "subj") store.avgMode = snap.avgMode;
    if (typeof snap.manualG5 === "number" && snap.manualG5 >= 1 && snap.manualG5 <= 5) {
      store.manualG5 = snap.manualG5;
      store.manualInput5 = snap.manualInput5 || snap.manualG5.toFixed(2);
      store.manualInput9 = snap.manualInput9 || to9(snap.manualG5).toFixed(2);
    }
    if (typeof snap.pct === "number" && snap.pct >= 0 && snap.pct <= 100) store.pct = snap.pct;
    if (snap.snInputs && typeof snap.snInputs === "object") {
      for (const k of ["kor", "math", "eng", "soc", "sci", "hist"]) {
        if (snap.snInputs[k] != null) store.snInputs[k] = String(snap.snInputs[k]);
      }
    }
    if (typeof snap.engUnivId === "string") store.engUnivId = snap.engUnivId;
    store.proc.finRows = cleanRememberedRows(snap.finRows);
    store.proc.midRows = cleanRememberedRows(snap.midRows);
    pendingPicks = {
      goals: Array.isArray(snap.goals) ? snap.goals.filter((k) => typeof k === "string") : [],
      consults: Array.isArray(snap.consults) ? snap.consults : [],
    };
    if (snap.termPlan && typeof snap.termPlan === "object") {
      store.termPlan = {
        "2-1": Array.isArray(snap.termPlan["2-1"]) ? snap.termPlan["2-1"] : [],
        "2-2": Array.isArray(snap.termPlan["2-2"]) ? snap.termPlan["2-2"] : [],
        "3-1": Array.isArray(snap.termPlan["3-1"]) ? snap.termPlan["3-1"] : [],
      };
    }
    if (snap.chooseCustomGrade1 && typeof snap.chooseCustomGrade1 === "object") {
      store.chooseCustomGrade1 = {
        "1-1": Array.isArray(snap.chooseCustomGrade1["1-1"]) ? snap.chooseCustomGrade1["1-1"] : [],
        "1-2": Array.isArray(snap.chooseCustomGrade1["1-2"]) ? snap.chooseCustomGrade1["1-2"] : [],
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function resetAllScoresAndPlans() {
  store.manualG5 = null;
  store.manualInput5 = "";
  store.manualInput9 = "";
  store.pct = null;
  store.snInputs = { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" };
  store.myDemo = false;
  store.engUnivId = "";
  store.rememberOnDevice = false;
  clearRememberedState();
  store.chooseDemo = false;
  store.chooseRanks = [];
  store.chooseRanksOpen = false;
  store.chooseActiveParent = "";
  store.chooseCustomGrade1 = { "1-1": [], "1-2": [] };
  store.proc = createEmptyProcessData();
  store.termPlan = { "2-1": [], "2-2": [], "3-1": [] };
  store.goals = [];
  store.consults = [];
  store.quals = new Set();
  store.findRecChoice = null;
  store.findShowQualPanel = false;
  store.findAdvOpen = false;
  store.findYear = "all";
  store.findGroup = "all";
  store.findField = "all";
  store.findStatus = "all";
  store.findTrackSub = "";
  store.ltSimOpen = false;
  store.ltSimKor = 0;
  store.ltSimMath = 0;
  store.ltSimEng = 0;
  store.ltSimQKor = 0;
  store.ltSimQMath = 0;
  store.reportTodos = null;
  store.reportHideScoresOnPrint = false;
  store.reportShareNotice = "";
  store.reportShareIncludeScores = false;
  store.reportShareConfirmed = false;
  store.roadOpen = null;
  store.follow = { kind: "subject", step: "year", term: null, query: "", known: null };
}
