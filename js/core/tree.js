/**
 * 입시 트리(Admissions Tree) 순수 로직 모듈
 * - 기존 입결 데이터의 admissionType으로 정확히 필터링
 * - 지어낸 숫자 금지: 논술·실기 등 데이터 없는 전형은 빈 배열 반환 → '준비 중' 안내
 * - 학종 '안정' 표현 엄격 금지 유지 (evaluateSusi 위임)
 */

import { evaluateSusi, evaluateJeongsi, summarizeTiers, matchKoreanSearch, TIER_META } from "./evaluator.js";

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
    desc: "내신 등급이 제일 중요해요",
    detail: "학교 시험(내신) 등급 숫자를 가장 크게 보는 전형이에요.",
    icon: "grade",
  },
  {
    id: "학종",
    title: "학생부종합",
    desc: "생기부가 제일 중요해요",
    detail: "내신뿐 아니라 수업 활동(세특)·과목 선택·진로 활동을 함께 봐요.",
    icon: "portfolio",
  },
  {
    id: "논술",
    title: "논술",
    desc: "대학별 글쓰기·수학 시험으로 뽑아요",
    detail: "내신보다 대학에서 직접 보는 논술 시험 성적이 중요해요.",
    icon: "essay",
  },
  {
    id: "실기·특기자",
    title: "실기·특기자",
    desc: "예체능 실기나 특기 실적으로 뽑아요",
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
    desc: "진로선택과목이나 이과 과학 위계(물·화·생 등)를 맞춰 들었어요.",
  },
  {
    id: "coreSubjects",
    title: "전공 핵심 과목 성적이 특히 좋아요",
    desc: "전체 평균보다 희망 학과와 관련 깊은 과목 등급이 더 좋아요.",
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
      "논술 전형은 학교 내신 등급보다 대학이 직접 출제하는 시험(글쓰기·수학 풀이·약술형) 점수로 뽑는 수시 전형이에요.",
    whyPending:
      "대학마다 시험 유형과 수능최저 기준이 다르고, 현재 입시코치에는 공식 논술 입결 파일이 아직 수록되지 않았어요. 지어낸 숫자를 넣지 않기 위해 '준비 중'으로 안내드려요.",
    howToCheck:
      "아래 대학 입학처 바로가기에서 관심 대학의 '수시 모집요강'과 '전년도 논술 입시결과'를 직접 확인해 주세요.",
  },
  "실기·특기자": {
    title: "실기·특기자 전형 입결 데이터는 준비 중이에요",
    badge: "데이터 준비 중",
    whatIsIt:
      "실기·특기자 전형은 미술·음악·체육·연기 같은 실기 시험 성적이나 어학·특기 실적으로 뽑는 수시 전형이에요.",
    whyPending:
      "실기 종목과 실기 반영 비율이 대학·학과마다 크게 다르고, 현재 입시코치에는 공식 실기·특기자 입결 파일이 아직 수록되지 않았어요. 지어낸 숫자를 넣지 않기 위해 '준비 중'으로 안내드려요.",
    howToCheck:
      "아래 대학 입학처 바로가기에서 관심 대학의 '실기 고사 안내'와 '전년도 입시결과'를 직접 확인해 주세요.",
  },
};

/**
 * 수시 입결 배열을 입시 트리 세부 전형(admissionType)으로 정확히 필터링한다.
 */
export function getSusiRowsByTreeType(susiRows, susiType) {
  if (!Array.isArray(susiRows) || !susiType) return [];
  if (susiType === "교과" || susiType === "학종" || susiType === "논술") {
    return susiRows.filter((row) => row.admissionType === susiType);
  }
  if (susiType === "실기·특기자") {
    return susiRows.filter(
      (row) =>
        row.admissionType === "실기·특기자" ||
        row.admissionType === "실기" ||
        row.admissionType === "특기자"
    );
  }
  return [];
}

/**
 * 해당 수시 세부 전형에 실제 공식 입결 데이터가 존재하는지 확인
 */
export function hasTreeDataForSusiType(susiRows, susiType) {
  return getSusiRowsByTreeType(susiRows, susiType).length > 0;
}

/**
 * 학종 생기부 강점 체크 정성 요약 (임의 등급 보정 수치 생성 엄격 금지)
 */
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
      headline: `생기부 강점 ${count}개 선택 — 서류 강점이 뚜렷해요`,
      advice:
        "교과선 상위·적정 구간은 물론, 교과선 하단 학과도 세특과 과목 선택 강점을 바탕으로 지원 검토해 볼 수 있어요. (내신 점수로 임의 가산하지 않고 정성 참고로만 안내해요.)",
    };
  }
  if (count >= 1) {
    return {
      count,
      total: HAKJONG_STRENGTHS.length,
      checkedItems: checked,
      level: "moderate",
      headline: `생기부 강점 ${count}개 선택 — 교과선 적정 이상부터 살펴보세요`,
      advice:
        "선택한 강점을 살릴 수 있는 학과 위주로 보고, 교과선 상위·교과선 적정 구간을 중심으로 검토하는 것이 안전해요.",
    };
  }
  return {
    count: 0,
    total: HAKJONG_STRENGTHS.length,
    checkedItems: [],
    level: "basic",
    headline: "선택한 생기부 강점이 없어요 — 교과선 상위·적정 위주로 확인하세요",
    advice:
      "아직 생기부 강점이 뚜렷하지 않다면 교과선 상위·적정 구간을 우선 살펴보고, 학생부교과 전형도 함께 비교해 보세요.",
  };
}

/**
 * 입시 트리 수시(교과/학종) 판정 결과 계산
 */
export function evaluateTreeSusi(state, data) {
  const { scale, gpa, track, tree } = state;
  const typedRows = getSusiRowsByTreeType(data.susi, tree.susiType);

  const baseRows = typedRows.filter((row) => {
    if (tree.region !== "전체" && row.region !== tree.region) return false;
    if (tree.onlyMyTrack && row.track !== "공통" && row.track !== track) return false;
    if (tree.query) {
      const target = `${row.univName} ${row.dept} ${row.college} ${row.region} ${row.admissionName}`;
      if (!matchKoreanSearch(target, tree.query)) return false;
    }
    return true;
  });

  const evaluatedAll = baseRows.map((row) => ({
    row,
    eval: evaluateSusi(gpa, scale, row),
  }));

  const tierCounts = summarizeTiers(evaluatedAll);

  const filtered = evaluatedAll
    .filter((item) => tree.tier === "전체" || item.eval.tier === tree.tier)
    .sort((a, b) => {
      const oDiff = TIER_META[a.eval.tier].order - TIER_META[b.eval.tier].order;
      if (oDiff !== 0) return oDiff;
      return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
    });

  return {
    totalForType: typedRows.length,
    tierCounts,
    filtered,
  };
}

/**
 * 입시 트리 정시 판정 결과 계산
 */
export function evaluateTreeJeongsi(state, data) {
  const { pct, engGrade, track, tree } = state;

  const baseRows = data.jeongsi.filter((row) => {
    if (tree.region !== "전체" && row.region !== tree.region) return false;
    if (tree.group !== "전체" && row.group !== tree.group) return false;
    if (tree.onlyMyTrack && row.track !== "공통" && row.track !== track) return false;
    if (tree.query) {
      const target = `${row.univName} ${row.dept} ${row.college} ${row.region} ${row.admissionName}`;
      if (!matchKoreanSearch(target, tree.query)) return false;
    }
    return true;
  });

  const evaluatedAll = baseRows.map((row) => ({
    row,
    eval: evaluateJeongsi(pct, engGrade, row),
  }));

  const tierCounts = summarizeTiers(evaluatedAll);

  const filtered = evaluatedAll
    .filter((item) => tree.tier === "전체" || item.eval.tier === tree.tier)
    .sort((a, b) => {
      const oDiff = TIER_META[a.eval.tier].order - TIER_META[b.eval.tier].order;
      if (oDiff !== 0) return oDiff;
      return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
    });

  return {
    totalForType: data.jeongsi.length,
    tierCounts,
    filtered,
  };
}

/**
 * 준비 중 전형(논술·실기 등)에서 입학처 링크를 보여줄 대학 목록 필터링
 */
export function filterPrepUniversities(universities, region = "전체", query = "") {
  if (!Array.isArray(universities)) return [];
  return universities.filter((u) => {
    if (!u.admissionUrl) return false;
    if (region !== "전체" && u.region !== region) return false;
    if (query && !matchKoreanSearch(`${u.name} ${u.campus} ${u.region} ${u.sido}`, query)) {
      return false;
    }
    return true;
  });
}
