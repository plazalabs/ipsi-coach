/**
 * 입시 트리(Admissions Tree) 순수 로직 모듈 (P0-01 / P0-02 / P2-07 고속 최적화)
 * - 통합 검색 모듈(search.js) + WeakMap 대학 사전 캐시 + getFastRowTier 지연 평가로 고속 필터링
 * - 대학별 환산기준 미확인 행은 '직접 비교 불가 · 단순 참고'로 표시하고 색 집계에서 제외
 */

import {
  evaluateSusi,
  evaluateJeongsi,
  getPreSortedRowPlan,
  getRowMetrics,
  formatMetricValue,
  TIER_META,
} from "./evaluator.js";
import { convert5To9Range } from "./converter.js";
import {
  getOrBuildRowSearchIndex,
  getOrBuildUnivMap,
  tokenizeQuery,
  matchIndexedBlob,
  matchUnifiedSearch,
  matchesAdvancedFilters,
} from "./search.js";

export const TREE_REGIONS = [
  "전체",
  "부산·울산·경남",
  "대구·경북",
  "대전·세종·충청",
  "광주·전라",
  "강원",
  "경기·인천",
  "서울",
  "제주",
];

export const SUSI_SUBTYPES = [
  {
    id: "교과",
    title: "학생부교과",
    desc: "학교 내신 교과 성적이 중심이에요",
    detail: "대학별 반영교과·진로선택 반영·수능최저 기준을 함께 확인해야 하는 수시 전형이에요.",
    icon: "grade",
  },
  {
    id: "학종",
    title: "학생부종합",
    desc: "생기부·서류 종합 평가가 중심이에요",
    detail: "공개된 내신 등급은 '교과 성적 참고'이며, 수업 활동(세특)·과목 선택·성취도를 함께 봐요.",
    icon: "portfolio",
  },
  {
    id: "논술",
    title: "논술",
    desc: "대학별 논술고사와 수능최저가 중심이에요",
    detail: "대학별 글쓰기·수학 시험과 수능최저가 핵심이며 내신 수치는 단순 참고용이에요.",
    icon: "essay",
  },
  {
    id: "실기·특기자",
    title: "실기·특기자",
    desc: "예체능 실기나 특기 실적이 중심이에요",
    detail: "미술·음악·체육 실기 시험이나 어학·특기 실적이 핵심이에요.",
    icon: "palette",
  },
];

export const HAKJONG_STRENGTHS = [
  {
    id: "seteuk",
    title: "세특(수업 활동 기록)이 구체적이에요",
    desc: "수업 발표·탐구 보고서가 희망 전공과 잘 이어져 있어요.",
  },
  {
    id: "coursework",
    title: "전공 관련 과목을 잘 챙겨 들었어요",
    desc: "진로선택과목이나 희망 계열 관련 과목을 맞춰 들었어요.",
  },
  {
    id: "coreSubjects",
    title: "전공 핵심 과목 성취도가 좋아요",
    desc: "전체 평균보다 희망 학과와 관련 깊은 과목 성취도가 좋아요.",
  },
  {
    id: "continuity",
    title: "동아리·독서·진로 흐름이 일관돼요",
    desc: "학년이 올라가며 진로 관심사가 한 방향으로 이어져 있어요.",
  },
];

export const PREP_TYPE_INFO = {
  논술: {
    title: "논술 전형 입결 데이터는 준비 중이에요",
    badge: "데이터 준비 중",
    whatIsIt:
      "논술 전형은 학교 내신 등급보다 대학이 직접 출제하는 시험(글쓰기·수학 풀이·약술형)과 수능최저가 핵심인 수시 전형이에요.",
    whyPending:
      "현재 로드된 공식 입결 파일이 없어 지어낸 숫자를 넣지 않고 '준비 중'으로 안내드려요.",
    howToCheck:
      "아래 대학 입학처 바로가기에서 관심 대학의 '수시 모집요강'과 '공식 논술 입시결과'를 직접 확인해 주세요.",
  },
  "실기·특기자": {
    title: "실기·특기자 전형 입결 데이터는 준비 중이에요",
    badge: "데이터 준비 중",
    whatIsIt:
      "실기·특기자 전형은 미술·음악·체육·연기 같은 실기 시험 성적이나 어학·특기 실적으로 선발하는 수시 전형이에요.",
    whyPending:
      "실기 종목과 반영 비율이 대학·학과마다 크게 달라, 현재 로드된 공식 입결이 없을 때는 '준비 중'으로 안내드려요.",
    howToCheck:
      "아래 대학 입학처 바로가기에서 관심 대학의 '실기 고사 안내'와 '공식 입시결과'를 직접 확인해 주세요.",
  },
};

function matchesTreeSusiType(row, susiType) {
  if (!row || !susiType) return false;
  if (susiType === "교과" || susiType === "학종" || susiType === "논술") {
    return row.admissionType === susiType;
  }
  if (susiType === "실기·특기자") {
    return (
      row.admissionType === "실기·특기자" ||
      row.admissionType === "실기" ||
      row.admissionType === "특기자"
    );
  }
  return false;
}

export function getSusiRowsByTreeType(susiRows, susiType) {
  if (!Array.isArray(susiRows) || !susiType) return [];
  return susiRows.filter((row) => matchesTreeSusiType(row, susiType));
}

export function hasTreeDataForSusiType(susiRows, susiType, cutoffsMeta = null) {
  if (getSusiRowsByTreeType(susiRows, susiType).length > 0) return true;
  if (cutoffsMeta?.susiByType) {
    const key = susiType === "실기·특기자" ? "실기" : susiType;
    return Number(cutoffsMeta.susiByType[key] || 0) > 0;
  }
  return false;
}

export function getTreeCountForSusiType(data, susiType) {
  const loaded = getSusiRowsByTreeType(data?.susi, susiType).length;
  if (loaded > 0) return loaded;
  if (data?.cutoffsMeta?.susiByType) {
    const key = susiType === "실기·특기자" ? "실기" : susiType;
    return Number(data.cutoffsMeta.susiByType[key] || 0);
  }
  return 0;
}

export function summarizeHakjongStrengths(selectedIds = []) {
  const validSet = new Set(HAKJONG_STRENGTHS.map((s) => s.id));
  const checked = HAKJONG_STRENGTHS.filter((s) => selectedIds.includes(s.id) && validSet.has(s.id));
  const count = checked.length;

  if (count >= 3) {
    return {
      count,
      total: HAKJONG_STRENGTHS.length,
      checkedItems: checked,
      level: "strong",
      headline: `생기부 강점 ${count}개 선택 — 정성 점검 참고`,
      advice:
        "세특과 과목 이수 강점을 바탕으로 대학별 학종 서류평가 요소와 공식 교과 성적 참고 수치를 함께 확인해 보세요. (내신 점수로 임의 가산하거나 합격 확률로 환산하지 않아요.)",
    };
  }
  if (count >= 1) {
    return {
      count,
      total: HAKJONG_STRENGTHS.length,
      checkedItems: checked,
      level: "moderate",
      headline: `생기부 강점 ${count}개 선택 — 대학별 서류평가 기준 함께 확인`,
      advice:
        "선택한 강점이 잘 드러나는 모집단위를 중심으로 대학별 학종 서류평가 요소와 원문 입결을 함께 확인하세요.",
    };
  }
  return {
    count: 0,
    total: HAKJONG_STRENGTHS.length,
    checkedItems: [],
    level: "basic",
    headline: "선택한 생기부 강점이 없어요 — 대학별 서류평가 요소부터 확인해 보세요",
    advice:
      "학종은 내신 숫자만으로 판단할 수 없어요. 각 대학의 2027 서류평가 요소·비율과 학생부교과 전형 원문을 함께 탐색해 보세요.",
  };
}

function makeLazyEvalEntry(row, tier, precomputedEval, evalFn) {
  let cached = precomputedEval;
  return {
    row,
    tier,
    get eval() {
      if (!cached) cached = evalFn(row);
      return cached;
    },
  };
}

function compareLazyEntries(a, b) {
  const oDiff = TIER_META[a.tier].order - TIER_META[b.tier].order;
  if (oDiff !== 0) return oDiff;
  if (a.tier !== "uncomparable" && a.tier !== "pending") {
    const ea = a.eval;
    const eb = b.eval;
    if (ea?.comparable && eb?.comparable && ea.diffFromCut70 != null && eb.diffFromCut70 != null) {
      return Math.abs(ea.diffFromCut70) - Math.abs(eb.diffFromCut70);
    }
  }
  if ((b.row.year || 0) !== (a.row.year || 0)) return (b.row.year || 0) - (a.row.year || 0);
  if (a.row.confidenceGrade !== b.row.confidenceGrade) return a.row.confidenceGrade === "A" ? -1 : 1;
  if (a.row.univName !== b.row.univName) return a.row.univName < b.row.univName ? -1 : 1;
  return a.row.dept < b.row.dept ? -1 : a.row.dept > b.row.dept ? 1 : 0;
}

export function evaluateTreeSusi(state, data) {
  const { scale, gpa, track, tree } = state;
  const allRows = data.susi || [];
  const tokens = tokenizeQuery(tree.query);
  const index = tokens.length > 0 ? getOrBuildRowSearchIndex(allRows) : null;
  const univMap = getOrBuildUnivMap(data.universities);

  let totalForType = 0;
  let pendingCount = 0;
  const tierCounts = {
    above: 0,
    near: 0,
    below_near: 0,
    below: 0,
    boundary_hold: 0,
    hakjong_ref: 0,
    uncomparable: 0,
    pending: 0,
    comparableTotal: 0,
    total: 0,
  };
  const yearCounts = {};
  const campusSet = new Set();
  const plan = getPreSortedRowPlan(allRows, "susi");
  const filtered = [];
  const wantTier = tree.tier || "전체";
  const evalFn = (r) => evaluateSusi(gpa, scale, r);

  for (let k = 0; k < plan.indices.length; k++) {
    const i = plan.indices[k];
    const row = allRows[i];
    if (!matchesTreeSusiType(row, tree.susiType)) continue;
    totalForType += 1;
    if (tree.region !== "전체" && row.region !== tree.region) continue;
    if (tree.year && tree.year !== "전체" && String(row.year) !== String(tree.year)) continue;
    if (tree.onlyMyTrack && track && row.track !== "공통" && row.track !== track) continue;
    if (index && !matchIndexedBlob(index[i], tokens)) continue;
    if (!matchesAdvancedFilters(row, tree, univMap)) continue;

    if (row.year) yearCounts[row.year] = (yearCounts[row.year] || 0) + 1;
    campusSet.add(row.univId);

    const fastTier = plan.tiers[i];
    let tier = fastTier;
    let ev = null;
    if (fastTier === null) {
      ev = evalFn(row);
      tier = ev.tier;
    }

    tierCounts[tier] = (tierCounts[tier] || 0) + 1;
    tierCounts.total += 1;
    if (tier === "above" || tier === "near" || tier === "below_near" || tier === "below") {
      tierCounts.comparableTotal += 1;
    }
    if (tier === "pending" || tier === "uncomparable") pendingCount += 1;

    if (wantTier === "전체" || tier === wantTier) {
      filtered.push(makeLazyEvalEntry(row, tier, ev, evalFn));
    }
  }

  if (plan.hasFormulaVerified) {
    filtered.sort(compareLazyEntries);
  }

  const yearSummary = {
    counts: yearCounts,
    years: Object.keys(yearCounts).map(Number).sort((a, b) => b - a),
  };

  return {
    totalForType,
    campusCount: campusSet.size,
    tierCounts,
    yearSummary,
    pendingCount,
    filtered,
  };
}

export function evaluateTreeJeongsi(state, data) {
  const { pct, engGrade, track, tree } = state;
  const allRows = data.jeongsi || [];
  const tokens = tokenizeQuery(tree.query);
  const index = tokens.length > 0 ? getOrBuildRowSearchIndex(allRows) : null;
  const univMap = getOrBuildUnivMap(data.universities);

  let pendingCount = 0;
  const tierCounts = {
    above: 0,
    near: 0,
    below_near: 0,
    below: 0,
    boundary_hold: 0,
    hakjong_ref: 0,
    uncomparable: 0,
    pending: 0,
    comparableTotal: 0,
    total: 0,
  };
  const yearCounts = {};
  const campusSet = new Set();
  const plan = getPreSortedRowPlan(allRows, "jeongsi");
  const filtered = [];
  const wantTier = tree.tier || "전체";
  const evalFn = (r) => evaluateJeongsi(pct, engGrade, r);

  for (let k = 0; k < plan.indices.length; k++) {
    const i = plan.indices[k];
    const row = allRows[i];
    if (tree.region !== "전체" && row.region !== tree.region) continue;
    if (tree.year && tree.year !== "전체" && String(row.year) !== String(tree.year)) continue;
    if (tree.group !== "전체" && row.group !== tree.group) continue;
    if (tree.onlyMyTrack && track && row.track !== "공통" && row.track !== track) continue;
    if (index && !matchIndexedBlob(index[i], tokens)) continue;
    if (!matchesAdvancedFilters(row, tree, univMap)) continue;

    if (row.year) yearCounts[row.year] = (yearCounts[row.year] || 0) + 1;
    campusSet.add(row.univId);

    const fastTier = plan.tiers[i];
    let tier = fastTier;
    let ev = null;
    if (fastTier === null) {
      ev = evalFn(row);
      tier = ev.tier;
    }

    tierCounts[tier] = (tierCounts[tier] || 0) + 1;
    tierCounts.total += 1;
    if (tier === "above" || tier === "near" || tier === "below_near" || tier === "below") {
      tierCounts.comparableTotal += 1;
    }
    if (tier === "pending" || tier === "uncomparable") pendingCount += 1;

    if (wantTier === "전체" || tier === wantTier) {
      filtered.push(makeLazyEvalEntry(row, tier, ev, evalFn));
    }
  }

  if (plan.hasFormulaVerified) {
    filtered.sort(compareLazyEntries);
  }

  const yearSummary = {
    counts: yearCounts,
    years: Object.keys(yearCounts).map(Number).sort((a, b) => b - a),
  };

  return {
    totalForType: allRows.length,
    campusCount: campusSet.size,
    tierCounts,
    yearSummary,
    pendingCount,
    filtered,
  };
}

export function filterPrepUniversities(universities, region = "전체", query = "") {
  if (!Array.isArray(universities)) return [];
  return universities.filter((u) => {
    if (!u.admissionUrl) return false;
    if (region !== "전체" && u.region !== region) return false;
    if (query && !matchUnifiedSearch(`${u.name} ${u.campus} ${u.region} ${u.sido}`, query, u.id)) {
      return false;
    }
    return true;
  });
}

export const GRADE_GUIDE_ROUTES = Object.freeze([
  {
    id: "susi_gyogwa",
    label: "수시 · 학생부교과",
    shortLabel: "학생부교과",
    desc: "내신 교과 성적 중심 · 공개 입결 참고",
    kind: "susi",
    admType: "교과",
    gradeAnswerable: true,
  },
  {
    id: "susi_hakjong",
    label: "수시 · 학생부종합",
    shortLabel: "학생부종합",
    desc: "생기부·서류 종합 평가 · 문서형 요강 연결",
    kind: "susi",
    admType: "학종",
    gradeAnswerable: false,
  },
  {
    id: "susi_nonsul",
    label: "수시 · 논술 / 실기",
    shortLabel: "논술·실기",
    desc: "대학별 시험·실기 중심 · 검색 문서형 연결",
    kind: "susi",
    admType: "논술",
    gradeAnswerable: false,
  },
  {
    id: "jeongsi",
    label: "정시 · 수능",
    shortLabel: "정시(수능)",
    desc: "수능 백분위·모집군 · 공개 입결 참고",
    kind: "jeongsi",
    admType: "전체",
    gradeAnswerable: true,
  },
]);

const VERIFIED_FALLBACK_TARGETS = Object.freeze([
  {
    univId: "u_078",
    displayUniv: "부산대학교",
    dept: "기계공학부",
    region: "부산·울산·경남",
    admissionName: "2027 요강 · 과거 입결 문서",
    year: null,
    metricText: "요강·입결 문서 열기",
    rowId: null,
    trackKind: "gyogwa",
  },
  {
    univId: "u_138",
    displayUniv: "아주대학교",
    dept: "소프트웨어학과",
    region: "경기·인천",
    admissionName: "2027 요강 · 과거 입결 문서",
    year: null,
    metricText: "요강·입결 문서 열기",
    rowId: null,
    trackKind: "gyogwa",
  },
  {
    univId: "u_046",
    displayUniv: "경희대학교",
    dept: "전자공학부 전자공학과",
    region: "서울",
    admissionName: "2027 요강 · 과거 입결 문서",
    year: null,
    metricText: "요강·입결 문서 열기",
    rowId: null,
    trackKind: "gyogwa",
  },
  {
    univId: "u_184",
    displayUniv: "충남대학교",
    dept: "컴퓨터인공지능학부",
    region: "대전·세종·충청",
    admissionName: "2027 요강 · 과거 입결 문서",
    year: null,
    metricText: "요강·입결 문서 열기",
    rowId: null,
    trackKind: "gyogwa",
  },
]);

function pickPrimaryNumericMetric(row, kind) {
  const metrics = getRowMetrics(row, kind);
  if (!Array.isArray(metrics) || metrics.length === 0) return null;
  const preferredOrder = ["p70", "p75", "p80", "p50", "mean", "min"];
  for (const sk of preferredOrder) {
    const found = metrics.find(
      (m) =>
        m &&
        m.statKind === sk &&
        typeof m.value === "number" &&
        Number.isFinite(m.value) &&
        ((kind === "susi" && m.unit === "등급") || (kind === "jeongsi" && m.unit === "%"))
    );
    if (found) return found;
  }
  return (
    metrics.find(
      (m) =>
        m &&
        typeof m.value === "number" &&
        Number.isFinite(m.value) &&
        ((kind === "susi" && m.unit === "등급") || (kind === "jeongsi" && m.unit === "%"))
    ) || null
  );
}

function formatSuggestionItem(row, kind, metric) {
  const campusSuffix = row.campus && row.campus !== "본교" && row.campus !== "미표기" ? ` (${row.campus})` : "";
  const trackKind =
    kind === "jeongsi"
      ? "jeongsi"
      : row.admissionType === "교과"
        ? "gyogwa"
        : row.admissionType === "학종"
          ? "hakjong"
          : row.admissionType === "논술"
            ? "nonsul"
            : "silgi";
  const metricText = metric
    ? `${row.year ? `${row.year} ` : ""}${metric.label || "공개 기준"} ${formatMetricValue(metric)}`
    : `${row.year ? `${row.year} ` : ""}요강·입결 문서 열기`;
  return {
    univId: row.univId,
    displayUniv: `${row.univName}${campusSuffix}`,
    dept: row.dept,
    region: row.region || "",
    admissionName: row.admissionName || row.admissionType || "",
    year: row.year || null,
    metricText,
    rowId: row.id || null,
    trackKind,
  };
}

/**
 * '내 등급으로 찾기' 1/3 → 2/3 → 3/3 단계용 순수 추천/연결 빌더
 * - 합격 확률·안정/적정 판정은 절대 생성하지 않음
 * - 답하기 어려운 길(학종·논술·실기·미입력·0건 구간)은 빈 결과 벽 대신 검색 문서형 연결 정보와 실제 학과 문서를 반환
 */
export function buildGradeGuideRecommendation(state, data) {
  const tree = state?.tree || {};
  const routeId = GRADE_GUIDE_ROUTES.some((r) => r.id === tree.gradeRoute)
    ? tree.gradeRoute
    : "susi_gyogwa";
  const routeMeta = GRADE_GUIDE_ROUTES.find((r) => r.id === routeId) || GRADE_GUIDE_ROUTES[0];
  const region = TREE_REGIONS.includes(tree.gradeRegion) ? tree.gradeRegion : "전체";
  const scale = state?.scale === "9" ? "9" : "5";
  const hasGpa = typeof state?.gpa === "number" && Number.isFinite(state.gpa);
  const hasPct = typeof state?.pct === "number" && Number.isFinite(state.pct);

  const isJeongsi = routeMeta.kind === "jeongsi";
  const sourceRows = isJeongsi ? (data?.jeongsi || []) : (data?.susi || []);

  // 참고 기준값 계산 (합격 판정이 아닌 인근 공개 자료 탐색용 기준점)
  let targetValue = null;
  let referenceSummary = "점수 미입력";
  if (isJeongsi) {
    if (hasPct) {
      targetValue = state.pct;
      referenceSummary = `수능 국·수·탐 평균 ${state.pct.toFixed(1)}%`;
    }
  } else if (hasGpa) {
    if (scale === "5") {
      const conv = convert5To9Range(state.gpa);
      targetValue = Math.round(((conv.low + conv.high) / 2) * 100) / 100;
      referenceSummary = `5등급제 ${state.gpa.toFixed(2)}등급 (9등급 참고 폭 ${conv.low.toFixed(2)}~${conv.high.toFixed(2)}, 비공식)`;
    } else {
      targetValue = state.gpa;
      referenceSummary = `9등급제 ${state.gpa.toFixed(2)}등급`;
    }
  }

  // 범위 내 행 수집 (고속 단일 스캔)
  const campusSet = new Set();
  const inScopeRows = [];
  const nearbyCandidates = [];
  const maxDist = isJeongsi ? 8.0 : 0.75;

  for (let i = 0; i < sourceRows.length; i++) {
    const row = sourceRows[i];
    if (!isJeongsi) {
      if (routeId === "susi_nonsul") {
        if (row.admissionType !== "논술" && row.admissionType !== "실기" && row.admissionType !== "실기·특기자") continue;
      } else if (row.admissionType !== routeMeta.admType) {
        continue;
      }
    }
    if (region !== "전체" && row.region !== region) continue;
    campusSet.add(row.univId);
    inScopeRows.push(row);

    if (routeMeta.gradeAnswerable && targetValue !== null) {
      const m = pickPrimaryNumericMetric(row, routeMeta.kind);
      if (m) {
        const dist = Math.abs(m.value - targetValue);
        if (dist <= maxDist) {
          nearbyCandidates.push({ row, metric: m, dist });
        }
      }
    }
  }

  // 1) 등급/백분위로 인근 공개 자료를 안내할 수 있는 경우
  if (routeMeta.gradeAnswerable && targetValue !== null && nearbyCandidates.length > 0) {
    nearbyCandidates.sort((a, b) => {
      if (a.dist !== b.dist) return a.dist - b.dist;
      if ((b.row.year || 0) !== (a.row.year || 0)) return (b.row.year || 0) - (a.row.year || 0);
      return a.row.univName < b.row.univName ? -1 : a.row.univName > b.row.univName ? 1 : 0;
    });

    const seen = new Set();
    const suggestions = [];
    for (const c of nearbyCandidates) {
      const key = `${c.row.univId}||${c.row.dept}`;
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push(formatSuggestionItem(c.row, routeMeta.kind, c.metric));
      if (suggestions.length >= 6) break;
    }

    return {
      route: routeId,
      routeLabel: routeMeta.label,
      shortLabel: routeMeta.shortLabel,
      region,
      canAnswerByGrade: true,
      bridgeReason: "",
      referenceSummary,
      totalInScope: inScopeRows.length,
      campusCountInScope: campusSet.size,
      suggestions,
      fallbackUsed: false,
      listViewTarget: isJeongsi ? "jeongsi" : "susi",
      listAdmType: routeMeta.admType,
    };
  }

  // 2) 답 못 주는 길 (학종 · 논술/실기 · 점수 미입력 · 해당 구간/지역 0건) -> 빈 결과 벽 없이 문서형 검색으로 연결
  let bridgeReason = "";
  if (routeId === "susi_nonsul") {
    bridgeReason =
      "논술·실기 전형은 내신 등급 숫자만으로 가늠할 수 없고, 대학별 시험 유형과 수능 최저 기준을 요강 문서에서 직접 확인해야 해요.";
  } else if (routeId === "susi_hakjong") {
    bridgeReason =
      "학생부종합전형은 내신 등급만으로 판단할 수 없고, 생기부 세특과 대학별 서류평가 기준을 학과 문서에서 함께 확인해야 해요.";
  } else if (targetValue === null) {
    bridgeReason =
      "등급이나 점수를 입력하지 않아도 괜찮아요. 관심 대학·학과를 검색 문서형에서 바로 열어 2027 지원 조건과 작년 입결을 볼 수 있어요.";
  } else if (inScopeRows.length === 0) {
    bridgeReason =
      `선택하신 '${region}' 지역 '${routeMeta.shortLabel}' 조건에 수록된 과거 입결이 없어, 빈 화면 대신 검색 문서형과 대표 학과로 바로 연결해 드려요.`;
  } else {
    bridgeReason =
      `입력하신 구간(${referenceSummary})과 가까운 '${region}' 지역 과거 수치가 적어, 조건을 넓혀 바로 찾으실 수 있도록 검색 문서형과 대표 학과로 연결해 드려요.`;
  }

  // 실제 데이터에서 대표 학과 뽑기 (범위 내 -> 없으면 전체 -> 최종 검증된 4곳 폴백, 절대 0건 불가)
  const pool = inScopeRows.length > 0 ? inScopeRows : sourceRows;
  const seen = new Set();
  const suggestions = [];
  for (let i = 0; i < pool.length && suggestions.length < 5; i++) {
    const row = pool[i];
    const key = `${row.univId}||${row.dept}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const m = pickPrimaryNumericMetric(row, routeMeta.kind);
    suggestions.push(formatSuggestionItem(row, routeMeta.kind, m));
  }

  if (suggestions.length === 0) {
    for (const fb of VERIFIED_FALLBACK_TARGETS) {
      suggestions.push({ ...fb });
    }
  }

  return {
    route: routeId,
    routeLabel: routeMeta.label,
    shortLabel: routeMeta.shortLabel,
    region,
    canAnswerByGrade: false,
    bridgeReason,
    referenceSummary,
    totalInScope: inScopeRows.length,
    campusCountInScope: campusSet.size,
    suggestions,
    fallbackUsed: true,
    listViewTarget: isJeongsi ? "jeongsi" : "susi",
    listAdmType: inScopeRows.length > 0 ? routeMeta.admType : "전체",
  };
}
