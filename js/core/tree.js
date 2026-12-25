/**
 * 입시 트리(Admissions Tree) 순수 로직 모듈 (P0-01 / P0-02 / P2-07)
 * - 통합 검색 모듈(search.js)을 사용해 복합 검색·별칭·초성·캠퍼스·고급 필터 지원
 * - 대학별 환산기준 미확인 행은 '직접 비교 불가 · 단순 참고'로 표시하고 색 집계에서 제외
 */

import {
  evaluateSusi,
  evaluateJeongsi,
  summarizeTiers,
  summarizeDataYears,
  countUnjudgable,
  TIER_META,
} from "./evaluator.js";
import {
  getOrBuildRowSearchIndex,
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

export function evaluateTreeSusi(state, data) {
  const { scale, gpa, track, tree } = state;
  const allRows = data.susi || [];
  const tokens = tokenizeQuery(tree.query);
  const index = tokens.length > 0 ? getOrBuildRowSearchIndex(allRows) : null;
  const univMap = new Map((data.universities || []).map((u) => [u.id, u]));

  let totalForType = 0;
  const baseRows = [];
  for (let i = 0; i < allRows.length; i++) {
    const row = allRows[i];
    if (!matchesTreeSusiType(row, tree.susiType)) continue;
    totalForType += 1;
    if (tree.region !== "전체" && row.region !== tree.region) continue;
    if (tree.year && tree.year !== "전체" && String(row.year) !== String(tree.year)) continue;
    if (tree.onlyMyTrack && row.track !== "공통" && row.track !== track) continue;
    if (index && !matchIndexedBlob(index[i], tokens)) continue;
    if (!matchesAdvancedFilters(row, tree, univMap)) continue;
    baseRows.push(row);
  }

  const evaluatedAll = baseRows.map((row) => ({
    row,
    eval: evaluateSusi(gpa, scale, row),
  }));

  const tierCounts = summarizeTiers(evaluatedAll);
  const yearSummary = summarizeDataYears(baseRows);
  const pendingCount = countUnjudgable(evaluatedAll);
  const campusCount = new Set(baseRows.map((r) => r.univId)).size;

  const filtered = evaluatedAll
    .filter((item) => tree.tier === "전체" || item.eval.tier === tree.tier)
    .sort((a, b) => {
      const oDiff = TIER_META[a.eval.tier].order - TIER_META[b.eval.tier].order;
      if (oDiff !== 0) return oDiff;
      if (a.eval.comparable && b.eval.comparable && a.eval.diffFromCut70 != null && b.eval.diffFromCut70 != null) {
        return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
      }
      if ((b.row.year || 0) !== (a.row.year || 0)) return (b.row.year || 0) - (a.row.year || 0);
      if (a.row.confidenceGrade !== b.row.confidenceGrade) return a.row.confidenceGrade === "A" ? -1 : 1;
      if (a.row.univName !== b.row.univName) return a.row.univName < b.row.univName ? -1 : 1;
      return a.row.dept < b.row.dept ? -1 : a.row.dept > b.row.dept ? 1 : 0;
    });

  return {
    totalForType,
    campusCount,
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
  const univMap = new Map((data.universities || []).map((u) => [u.id, u]));

  const baseRows = [];
  for (let i = 0; i < allRows.length; i++) {
    const row = allRows[i];
    if (tree.region !== "전체" && row.region !== tree.region) continue;
    if (tree.year && tree.year !== "전체" && String(row.year) !== String(tree.year)) continue;
    if (tree.group !== "전체" && row.group !== tree.group) continue;
    if (tree.onlyMyTrack && row.track !== "공통" && row.track !== track) continue;
    if (index && !matchIndexedBlob(index[i], tokens)) continue;
    if (!matchesAdvancedFilters(row, tree, univMap)) continue;
    baseRows.push(row);
  }

  const evaluatedAll = baseRows.map((row) => ({
    row,
    eval: evaluateJeongsi(pct, engGrade, row),
  }));

  const tierCounts = summarizeTiers(evaluatedAll);
  const yearSummary = summarizeDataYears(baseRows);
  const pendingCount = countUnjudgable(evaluatedAll);
  const campusCount = new Set(baseRows.map((r) => r.univId)).size;

  const filtered = evaluatedAll
    .filter((item) => tree.tier === "전체" || item.eval.tier === tree.tier)
    .sort((a, b) => {
      const oDiff = TIER_META[a.eval.tier].order - TIER_META[b.eval.tier].order;
      if (oDiff !== 0) return oDiff;
      if (a.eval.comparable && b.eval.comparable && a.eval.diffFromCut70 != null && b.eval.diffFromCut70 != null) {
        return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
      }
      if ((b.row.year || 0) !== (a.row.year || 0)) return (b.row.year || 0) - (a.row.year || 0);
      if (a.row.confidenceGrade !== b.row.confidenceGrade) return a.row.confidenceGrade === "A" ? -1 : 1;
      if (a.row.univName !== b.row.univName) return a.row.univName < b.row.univName ? -1 : 1;
      return a.row.dept < b.row.dept ? -1 : a.row.dept > b.row.dept ? 1 : 0;
    });

  return {
    totalForType: allRows.length,
    campusCount,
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
