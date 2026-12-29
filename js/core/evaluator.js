/**
 * 공식 입결 탐색 · 과거 지표 참고 및 비교 가능성 판별 순수 모듈 (P0-01 / P0-02 / P0-03)
 *
 * 핵심 안전 원칙:
 * 1. 출처의 사실과 내 성적 비교를 엄격히 분리한다.
 * 2. 대학별 환산기준(반영교과·진로선택·수능최저 / 정시 국수탐 가중치·탐구 과목 수·영어 환산·가산점·원척도)이
 *    확인되지 않은 행은 내 성적과 직접 비교하지 않고 '직접 비교 불가 · 단순 참고'로 표시하며,
 *    수치 차이(diffFromCut70)·위치 게이지·색 집계에서 제외한다.
 * 3. 교과·정시에서 '안정', '상향', '합격 가능성이 높아요', '합격선' 직결 표현을 사용하지 않는다.
 * 4. 5등급제 환산에서 양 끝(유리/보수) 경계가 서로 다른 구간이면 '경계 · 단일 판정 보류'로 처리한다.
 * 5. 학생부종합(학종)에는 '교과 성적 참고'만 부여하며 정량 비교 확정을 금지한다.
 * 6. 정시 비교 가능 행에서는 영어 반영 조건을 판정 전에 선검증해 영어 미확인 사례가 초록으로 보이지 않게 한다.
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";
import { extractChosung, matchUnifiedSearch } from "./search.js";

const EPS = 1e-9;
const CACHE_5TO9 = new Map();
const CACHE_9TO5 = new Map();

function cached5To9(val) {
  let r = CACHE_5TO9.get(val);
  if (!r) {
    r = convert5To9Range(val);
    if (CACHE_5TO9.size > 1000) CACHE_5TO9.clear();
    CACHE_5TO9.set(val, r);
  }
  return r;
}

function cached9To5(val) {
  let r = CACHE_9TO5.get(val);
  if (!r) {
    r = convert9To5Range(val);
    if (CACHE_9TO5.size > 2000) CACHE_9TO5.clear();
    CACHE_9TO5.set(val, r);
  }
  return r;
}

export const TIER_META = Object.freeze({
  above: Object.freeze({
    key: "above",
    label: "과거 기준 위",
    symbol: "●",
    colorName: "초록",
    shortDesc: "동일 척도·환산공식 확인 기준 과거 공개 지표보다 높은 구간(합격 확률 아님)",
    order: 1,
    isColorComparable: true,
  }),
  near: Object.freeze({
    key: "near",
    label: "과거 기준 근처",
    symbol: "◆",
    colorName: "파랑",
    shortDesc: "동일 척도·환산공식 확인 기준 과거 공개 지표와 비슷한 구간(참고용)",
    order: 2,
    isColorComparable: true,
  }),
  below_near: Object.freeze({
    key: "below_near",
    label: "과거 기준 다소 아래",
    symbol: "▲",
    colorName: "주황",
    shortDesc: "동일 척도·환산공식 확인 기준 과거 공개 지표보다 소폭 낮은 구간(참고용)",
    order: 3,
    isColorComparable: true,
  }),
  below: Object.freeze({
    key: "below",
    label: "과거 기준 아래",
    symbol: "★",
    colorName: "빨강",
    shortDesc: "동일 척도·환산공식 확인 기준 과거 공개 지표보다 낮은 구간(참고용)",
    order: 4,
    isColorComparable: true,
  }),
  boundary_hold: Object.freeze({
    key: "boundary_hold",
    label: "경계 · 단일 판정 보류",
    symbol: "◈",
    colorName: "남색",
    shortDesc: "5등급 환산 양 끝 경계가 서로 다른 구간에 걸쳐 단일 판정을 보류했어요",
    order: 5,
    isColorComparable: false,
  }),
  hakjong_ref: Object.freeze({
    key: "hakjong_ref",
    label: "교과 성적 참고",
    symbol: "◎",
    colorName: "청록",
    shortDesc: "학종은 서류·세특·과목 이수 종합 평가로 교과 성적은 단순 참고 지표예요",
    order: 6,
    isColorComparable: false,
  }),
  uncomparable: Object.freeze({
    key: "uncomparable",
    label: "직접 비교 불가 · 단순 참고",
    symbol: "○",
    colorName: "슬레이트",
    shortDesc: "대학별 환산기준·필수조건 미확인으로 내 성적과 직접 비교하지 않고 원문 지표만 열람해요",
    order: 7,
    isColorComparable: false,
  }),
  pending: Object.freeze({
    key: "pending",
    label: "컷 미공개 · 참고",
    symbol: "–",
    colorName: "회색",
    shortDesc: "공개된 컷 수치가 없어 모집인원·경쟁률 등 원문 정보만 참고해요",
    order: 8,
    isColorComparable: false,
  }),
});

/**
 * 학종 전용 메타 — 학종은 정량 비교 가능/불가 모두 '교과 성적 참고' 계열만 사용
 */
export const HAKJONG_TIER_META = Object.freeze({
  above: Object.freeze({ ...TIER_META.hakjong_ref, label: "교과 성적 참고 (기준 위)" }),
  near: Object.freeze({ ...TIER_META.hakjong_ref, label: "교과 성적 참고 (기준 근처)" }),
  below_near: Object.freeze({ ...TIER_META.hakjong_ref, label: "교과 성적 참고 (기준 다소 아래)" }),
  below: Object.freeze({ ...TIER_META.hakjong_ref, label: "교과 성적 참고 (기준 아래)" }),
  boundary_hold: TIER_META.boundary_hold,
  hakjong_ref: TIER_META.hakjong_ref,
  uncomparable: Object.freeze({
    ...TIER_META.uncomparable,
    label: "교과 성적 참고 · 직접 비교 불가",
    shortDesc: "학종은 정성평가 전형이며 대학별 환산기준 미확인으로 교과 수치만 참고 열람해요",
  }),
  pending: TIER_META.pending,
});

export const STAT_KIND_LABELS = Object.freeze({
  p50: "50%컷",
  p70: "70%컷",
  p75: "75%컷",
  p80: "80%컷",
  mean: "평균",
  min: "최저",
  mean_all_subjects: "전과목 평균",
});

function round2(v) {
  return Math.round(v * 100) / 100;
}

export function formatConfidenceGrade(grade) {
  if (grade === "A") return "입학처 공식 발표";
  if (grade === "B") return "공개 자료 참고";
  if (grade === "C") return "현장 설명회 참고";
  return "출처 구분 없음";
}

/**
 * 입결 연도(2026/2025/2024)를 상대 날짜('작년') 대신 명시적 학년도로 반환
 */
export function getDataYearMeta(year) {
  const y = Number(year);
  if (y === 2026) {
    return { year: 2026, label: "2026학년도", badgeLabel: "2026학년도", tone: "y2026", isOlder: false };
  }
  if (y === 2025) {
    return { year: 2025, label: "2025학년도", badgeLabel: "2025학년도 자료", tone: "y2025", isOlder: true };
  }
  if (Number.isFinite(y) && y > 0) {
    return { year: y, label: `${y}학년도`, badgeLabel: `${y}학년도 자료`, tone: "yolder", isOlder: y < 2026 };
  }
  return { year: null, label: "학년도 미표기", badgeLabel: "학년도 미표기", tone: "yolder", isOlder: false };
}

export function summarizeDataYears(rows = []) {
  const counts = {};
  for (const item of rows) {
    const row = item?.row ? item.row : item;
    const y = Number(row?.year);
    if (Number.isFinite(y) && y > 0) {
      counts[y] = (counts[y] || 0) + 1;
    }
  }
  const years = Object.keys(counts)
    .map(Number)
    .sort((a, b) => b - a);
  return { counts, years };
}

/**
 * 구조화된 metrics[] 배열을 반환한다. (cutLabel 정규식 추론 제거 — P0-02)
 * 구형/테스트 픽스처 행에 metrics가 없는 경우에만 cut50/cut70 숫자 존재 여부로 최소 배열 생성.
 */
export function getRowMetrics(row, kind = "susi") {
  if (!row) return [];
  if (Array.isArray(row.metrics)) {
    const out = [];
    for (let i = 0; i < row.metrics.length; i++) {
      const m = row.metrics[i];
      if (!m || typeof m.value !== "number" || !Number.isFinite(m.value)) continue;
      const verifiedPrimary =
        m.verifiedPrimary === true ||
        (m.verifiedPrimary !== false && m.sourceType === "official_primary");
      out.push({
        ...m,
        cohort: m.cohort || row.cohort || "공개 기준",
        rankingBasis: m.rankingBasis || row.rankingBasis || "원문 확인 필요",
        subjectRule: m.subjectRule || row.subjectRule || "대학 모집요강 확인 필요",
        source: m.source || row.source || row.univName || "",
        sourceUrl: m.sourceUrl !== undefined ? m.sourceUrl : (row.sourceUrl || ""),
        sourceLocator: m.sourceLocator || row.sourceLocator || "",
        sourceType: m.sourceType || (row.confidenceGrade === "A" ? "official_primary" : "secondary_aggregate"),
        verifiedPrimary,
        role: m.role || (verifiedPrimary ? "대학 원문 확인" : "공개 자료 참고"),
      });
    }
    return out;
  }

  // 레거시/단위 테스트 픽스처 폴백 (cutLabel 정규식 미사용, 명시된 statKind 또는 기본값만 사용)
  const cohort = row.cohort || "공개 기준";
  const unit = kind === "jeongsi" ? "%" : "등급";
  const scale = row.scoreScale || (kind === "jeongsi" ? "100점 백분위" : "9등급제");
  const out = [];
  const defaultOfficialVsDerived =
    row.officialVsDerived || (row.confidenceGrade === "B" ? "secondary" : "official");
  if (typeof row.cut50 === "number" && Number.isFinite(row.cut50)) {
    out.push({
      statKind: row.cut50Kind || "p50",
      label: `${cohort} ${STAT_KIND_LABELS[row.cut50Kind || "p50"] || "50%컷"}`,
      value: row.cut50,
      unit,
      scoreScale: scale,
      cohort,
      officialVsDerived: defaultOfficialVsDerived,
    });
  }
  if (typeof row.cut70 === "number" && Number.isFinite(row.cut70)) {
    out.push({
      statKind: row.cut70Kind || "p70",
      label: `${cohort} ${STAT_KIND_LABELS[row.cut70Kind || "p70"] || "70%컷"}`,
      value: row.cut70,
      unit,
      scoreScale: scale,
      cohort,
      officialVsDerived: defaultOfficialVsDerived,
    });
  }
  return out;
}

/**
 * 지표 1건의 단위를 구분해 포맷팅 (등급 / 백분위 % / 점수 / %p 구분 — P0-02)
 */
export function formatMetricValue(metric) {
  if (!metric || typeof metric.value !== "number" || !Number.isFinite(metric.value)) {
    return "미공개";
  }
  if (metric.unit === "등급") {
    return `${metric.value.toFixed(2)}등급`;
  }
  if (metric.unit === "%") {
    return `${metric.value.toFixed(1)}%`;
  }
  if (metric.unit === "점") {
    return metric.scaleMax
      ? `${metric.value.toFixed(2)}점 / ${metric.scaleMax}점`
      : `${metric.value.toFixed(2)}점`;
  }
  return `${metric.value}${metric.unit || ""}`;
}

/**
 * 학년도 · 기준집단 · 지표유형 결합 헤더 문자열 생성 (예: "2025학년도 · 최종등록자 75%컷")
 * - 광운대 논술처럼 단순 70%컷이 아니라 '환산점수 70% 위치 학생부 등급' 등 구체 정의가 있는 경우 짧은 라벨에도 정의를 보존한다.
 */
export function formatMetricDefinitionTitle(row, metric) {
  const ym = getDataYearMeta(row?.year);
  const cohort = metric?.cohort || row?.cohort || "기준 집단";
  if (metric?.shortLabel) {
    return `${ym.label} · ${cohort} ${metric.shortLabel}`;
  }
  if (typeof metric?.label === "string" && metric.label.includes("환산점수") && metric.label.includes("위치")) {
    const trimmed = metric.label.startsWith(cohort) ? metric.label.slice(cohort.length).trim() : metric.label;
    return `${ym.label} · ${cohort} ${trimmed}`;
  }
  const kindLabel = STAT_KIND_LABELS[metric?.statKind] || metric?.label || "지표";
  return `${ym.label} · ${cohort} ${kindLabel}`;
}

/**
 * 하위 호환용 지표 라벨 조회 (metrics[] 구조체 기반, cutLabel 정규식 미사용)
 */
export function getCutMetricLabels(row, kind = "susi") {
  const metrics = getRowMetrics(row, kind);
  const primary = pickPrimaryMetric(metrics, kind);
  const secondary = metrics.find((m) => m !== primary) || null;
  const label50 = secondary ? secondary.label : (primary ? primary.label : "공개 지표 없음");
  const label70 = primary ? primary.label : "공개 지표 없음";
  const shortCut70 = primary
    ? (primary.shortLabel ||
        (typeof primary.label === "string" && primary.label.includes("환산점수") && primary.label.includes("위치")
          ? "환산점수 70% 위치 학생부 등급"
          : (STAT_KIND_LABELS[primary.statKind] || primary.label)))
    : "미공개";
  return { label50, label70, shortCut70, metrics };
}

function pickPrimaryMetric(metrics, kind = "susi") {
  if (!Array.isArray(metrics) || metrics.length === 0) return null;
  const priority = kind === "jeongsi"
    ? ["p70", "p75", "p80", "min", "p50", "mean"]
    : ["p70", "p75", "p80", "min", "p50", "mean"];
  const primaryVerified = metrics.filter((m) => m.verifiedPrimary === true);
  const pool = primaryVerified.length > 0 ? primaryVerified : metrics;
  for (const sk of priority) {
    const found = pool.find((m) => m.statKind === sk);
    if (found) return found;
  }
  return pool[0];
}

/**
 * 실제 공개된 지표 쌍·단위·정렬 기준 기반 역전 요약 라벨 생성 (P0-02: '50·70 역전' 통칭 하드코딩 금지)
 */
export function formatInversionSummary(row) {
  const inv = row?.inversionAudit;
  if (!inv) return null;
  const metrics = Array.isArray(row?.metrics) ? row.metrics : [];
  const pairKinds = Array.isArray(inv.pair) && inv.pair.length === 2
    ? inv.pair
    : metrics.length >= 2
      ? [metrics[0].statKind, metrics[1].statKind]
      : null;
  const pairLabel = inv.pairLabel || (pairKinds
    ? pairKinds.map((k) => STAT_KIND_LABELS[k] || k).join("·")
    : "지표 쌍");
  const unit = inv.unit || metrics[0]?.unit || "";
  const unitSuffix = unit ? ` (${unit})` : "";
  const statusText = inv.status === "confirmed" ? "원문 대조 확인됨" : "원문 확인 필요";
  const badgeLabel = `${pairLabel} 순서 역전${unitSuffix} · ${statusText}`;
  const detailNote = inv.note || `${pairLabel} 순서가 일반 기대와 반대입니다(정렬 기준: ${inv.rankingBasis || row.rankingBasis || "원문 확인 필요"}).`;
  return {
    status: inv.status,
    pairLabel,
    unit,
    badgeLabel,
    detailNote,
    rankingBasis: inv.rankingBasis || row.rankingBasis || "",
    sourceLocator: inv.sourceLocator || row.sourceLocator || "",
    auditRef: inv.auditRef || "",
  };
}

/**
 * 고속 사전 필터링용 O(1) 비교 상태 판별 (P2-07 성능 최적화)
 * - formulaVerified !== true 인 행(현재 실데이터 전수)은 evaluateSusi/evaluateJeongsi의
 *   무거운 문자열 포맷 없이 즉시 "pending" 또는 "uncomparable"을 반환한다.
 * - formulaVerified === true 인 행은 null을 반환해 정밀 평가로 넘긴다.
 */
export function getFastRowTier(row, kind = "susi") {
  if (!row) return "pending";
  if (row.formulaVerified === true || row.comparability?.formulaVerified === true) {
    return null;
  }
  const metrics = Array.isArray(row.metrics) ? row.metrics : getRowMetrics(row, kind);
  let hasValidMetric = false;
  for (let i = 0; i < metrics.length; i++) {
    const m = metrics[i];
    if (m && typeof m.value === "number" && Number.isFinite(m.value)) {
      hasValidMetric = true;
      break;
    }
  }
  return hasValidMetric ? "uncomparable" : "pending";
}

const PRE_SORTED_SUSI_CACHE = new WeakMap();
const PRE_SORTED_JEONGSI_CACHE = new WeakMap();

/**
 * 32,812행 고속 탐색용 사전 정렬 인덱스 캐시 (P2-07)
 * - formulaVerified가 모두 false인 상태에서는 기본 정렬 순서(tier, year desc, A등급 우선, univName, dept)가
 *   검색어·성적 입력과 무관하게 불변이므로, 1회만 정렬해 WeakMap에 캐시하고 매 입력마다 O(N log N) 재정렬을 생략한다.
 */
export function getPreSortedRowPlan(rows, kind = "susi") {
  if (!Array.isArray(rows)) {
    return { indices: [], tiers: [], hasFormulaVerified: false, length: 0 };
  }
  const cache = kind === "jeongsi" ? PRE_SORTED_JEONGSI_CACHE : PRE_SORTED_SUSI_CACHE;
  const cached = cache.get(rows);
  if (cached && cached.length === rows.length) {
    return cached;
  }

  const n = rows.length;
  const tiers = new Array(n);
  const indices = new Array(n);
  let hasFormulaVerified = false;

  for (let i = 0; i < n; i++) {
    const t = getFastRowTier(rows[i], kind);
    tiers[i] = t;
    indices[i] = i;
    if (t === null) hasFormulaVerified = true;
  }

  if (!hasFormulaVerified && n > 1) {
    indices.sort((ia, ib) => {
      const oa = TIER_META[tiers[ia]].order;
      const ob = TIER_META[tiers[ib]].order;
      if (oa !== ob) return oa - ob;
      const ra = rows[ia];
      const rb = rows[ib];
      const yDiff = (rb.year || 0) - (ra.year || 0);
      if (yDiff !== 0) return yDiff;
      if (ra.confidenceGrade !== rb.confidenceGrade) {
        return ra.confidenceGrade === "A" ? -1 : 1;
      }
      if (ra.univName !== rb.univName) {
        return ra.univName < rb.univName ? -1 : 1;
      }
      return ra.dept < rb.dept ? -1 : ra.dept > rb.dept ? 1 : 0;
    });
  }

  const plan = { indices, tiers, hasFormulaVerified, length: n };
  cache.set(rows, plan);
  return plan;
}

/**
 * 수시 비교 가능성 검증 (P0-01 실데이터 공식 활성화 게이트)
 * - false뿐 아니라 값 부재(undefined/null)도 모두 차단한다.
 * - 대학별 환산식·반영교과·진로선택·수능최저 개별 조건이 모두 명시적으로 true인 경우에만 비교 허용.
 */
export function checkSusiComparability(row, metrics) {
  const reasons = [];
  if (!row) return { comparable: false, reasons: ["행 데이터 없음"] };
  if (!metrics || metrics.length === 0) {
    return { comparable: false, reasons: ["공개된 컷 수치가 없음"], isEmptyMetrics: true };
  }

  const primary = pickPrimaryMetric(metrics, "susi");
  if (!primary || primary.unit !== "등급") {
    reasons.push("9등급제 동일 척도 지표가 아님");
  }

  const hasSeparateAllSubj = metrics.some((m) => m.statKind === "mean_all_subjects");
  if (hasSeparateAllSubj) {
    reasons.push("대학 지정교과 기준과 전과목 평균이 별개 지표로 분리됨");
  }

  const comp = row.comparability && typeof row.comparability === "object" ? row.comparability : null;
  const formulaOk = row.formulaVerified === true && comp?.formulaVerified === true;
  if (!formulaOk) {
    reasons.push("대학별 공식 환산식 검증이 아직 완료되지 않았어요");
  } else {
    if (comp.subjectRuleVerified !== true) {
      reasons.push("대학별 반영교과 기준 확인이 아직 완료되지 않았어요");
    }
    if (comp.careerSubjectVerified !== true) {
      reasons.push("진로선택과목 반영 기준 확인이 아직 완료되지 않았어요");
    }
    if (comp.suneungMinVerified !== true) {
      reasons.push("수능최저학력기준 확인이 아직 완료되지 않았어요");
    }
  }

  if (comp && comp.comparable === false) {
    reasons.push(comp.reason || "대학별 환산 동등성 미확인");
  }

  if (row.admissionType === "논술") {
    reasons.push("논술 전형은 논술고사·수능최저가 핵심이며 내신 단독 비교 불가");
  } else if (row.admissionType === "실기" || row.admissionType === "실기·특기자") {
    reasons.push("실기·특기자 전형은 실기 비중이 커 내신 단독 비교 불가");
  }

  return {
    comparable: reasons.length === 0,
    reasons,
    primaryMetric: primary,
  };
}

/**
 * 정시 비교 가능성 검증 (P0-01 실데이터 공식 활성화 게이트)
 * - false뿐 아니라 값 부재(undefined/null)도 모두 차단한다.
 * - formulaVerified=true만 있고 weightsVerified / englishRuleVerified / bonusAndRequirementVerified가
 *   비어 있으면 반드시 차단해 격차·색 판정을 생성하지 않는다.
 */
export function checkJeongsiComparability(row, metrics, studentEngGrade) {
  const reasons = [];
  if (!row) return { comparable: false, reasons: ["행 데이터 없음"] };
  if (!metrics || metrics.length === 0) {
    return { comparable: false, reasons: ["공개된 컷 수치가 없음"], isEmptyMetrics: true };
  }

  const primary = pickPrimaryMetric(metrics, "jeongsi");
  if (!primary) {
    return { comparable: false, reasons: ["비교 가능한 지표 없음"], isEmptyMetrics: true };
  }

  if (primary.unit !== "%" || (primary.scaleMax && primary.scaleMax !== 100)) {
    reasons.push(`원척도(${primary.scoreScale || `${primary.scaleMax || ""}점`})와 100점 백분위 단순 평균 간 공식 동등성 미확인`);
  }

  const isSingleMeanOnly = metrics.length === 1 && primary.statKind === "mean" && row.comparability?.meanComparable !== true;
  if (isSingleMeanOnly) {
    reasons.push("70%컷이 아닌 단독 평균 지표로 직접 비교 불가");
  }

  const comp = row.comparability && typeof row.comparability === "object" ? row.comparability : null;
  const formulaOk = row.formulaVerified === true && comp?.formulaVerified === true;
  const weightsOk = comp?.weightsVerified === true;
  const engRuleOk = comp?.englishRuleVerified === true;
  const bonusOk = comp?.bonusAndRequirementVerified === true;

  if (!formulaOk) {
    reasons.push("대학별 국·수·탐 가중치, 탐구 반영 과목 수, 영어 환산·가산점, 필수 응시 조건이 아직 확인되지 않았어요");
  } else {
    if (!weightsOk) reasons.push("모집연도별 국·수·탐 가중치·탐구 반영 과목 수 확인이 아직 완료되지 않았어요");
    if (!engRuleOk) reasons.push("대학별 영어 환산·감점 기준 확인이 아직 완료되지 않았어요");
    if (!bonusOk) reasons.push("가산점 및 필수 응시 과목 조건 확인이 아직 완료되지 않았어요");
  }

  if (formulaOk && engRuleOk) {
    const eng = Number(studentEngGrade);
    if (!Number.isFinite(eng) || eng < 1 || eng > 9) {
      reasons.push("학생 영어 등급 미입력으로 영어 조건 확인 불가");
    }
  }

  if (comp && comp.comparable === false) {
    reasons.push(comp.reason || "공식 동등성 미확인");
  }

  return {
    comparable: reasons.length === 0,
    reasons,
    primaryMetric: primary,
  };
}

/**
 * 수시 9등급 동일 척도 비교 구간 분류 (비교 가능 확인된 행 전용)
 */
function classifySusiBy9Grade(studentGrade9, cut50, cut70, isComprehensive) {
  const mainCut = cut70;
  const boldDelta = isComprehensive ? 0.5 : mainCut <= 1.5 + EPS ? 0.15 : 0.25;
  const safeMargin = mainCut <= 1.5 + EPS ? 0.15 : 0.25;

  let aboveLine;
  if (typeof cut50 === "number" && Number.isFinite(cut50) && cut50 < mainCut - EPS) {
    aboveLine = cut50;
  } else if (mainCut <= 1.0 + EPS) {
    aboveLine = 0.99;
  } else {
    aboveLine = Math.max(1.0, round2(mainCut - safeMargin));
  }

  if (studentGrade9 <= aboveLine + EPS) return "above";
  if (studentGrade9 <= mainCut + EPS) return "near";
  if (studentGrade9 <= round2(mainCut + boldDelta) + EPS) return "below_near";
  return "below";
}

/**
 * 수시 대학·학과 1건 평가 (비교 가능 여부 선검증 + 5등급 양 끝 경계 보류 + 학종 참고 전용)
 */
export function evaluateSusi(studentGrade, scale, row) {
  const isComprehensive = row?.admissionType === "학종";
  const yearMeta = getDataYearMeta(row?.year);
  const metrics = getRowMetrics(row, "susi");
  const comp = checkSusiComparability(row, metrics);
  const yrPrefix = yearMeta.year ? `${yearMeta.label} ` : "";

  // 1) 컷 수치 자체가 비어 있는 행 -> pending (컷 미공개 · 참고)
  if (comp.isEmptyMetrics) {
    return {
      tier: "pending",
      tierMeta: TIER_META.pending,
      comparable: false,
      uncomparableReasons: comp.reasons,
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText: `${yrPrefix}공개된 컷 수치가 없어 모집인원·경쟁률 등 원문 정보만 참고할 수 있어요.`,
      extraNote: row?.note ? String(row.note) : "",
      isComprehensive,
      noSafeAllowed: true,
      isUnjudgable: true,
      isBoundary: false,
      boundaryHold: false,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  // 2) 대학별 환산기준·필수조건 미확인 -> 직접 비교 불가 · 단순 참고 (수치 차이·색 집계 제외)
  if (!comp.comparable) {
    const meta = isComprehensive ? HAKJONG_TIER_META.uncomparable : TIER_META.uncomparable;
    const primary = comp.primaryMetric;
    const primaryDesc = primary ? `${formatMetricDefinitionTitle(row, primary)} ${formatMetricValue(primary)}` : "";
    const diffText = isComprehensive
      ? `학종 교과 성적 참고(직접 비교 불가) — ${comp.reasons[0]}. 원문 지표(${primaryDesc})만 참고 열람하세요.`
      : `직접 비교 불가(단순 참고) — ${comp.reasons[0]}. 원문 지표(${primaryDesc})만 열람하며 내 성적과 수치 차이를 계산하지 않아요.`;

    const extraNotes = [];
    if (row?.inversionAudit) extraNotes.push(row.inversionAudit.note);
    if (yearMeta.isOlder && yearMeta.year) {
      extraNotes.push(`${yearMeta.label} 자료예요(다른 학년도 자료와 연도를 구분해 참고하세요).`);
    }

    return {
      tier: "uncomparable",
      tierMeta: meta,
      comparable: false,
      uncomparableReasons: comp.reasons,
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText,
      extraNote: extraNotes.join(" "),
      isComprehensive,
      noSafeAllowed: true,
      isUnjudgable: true,
      isBoundary: false,
      boundaryHold: false,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  // 3) 등급제 미선택 또는 학생 내신 미입력
  const validScale = String(scale) === "5" || String(scale) === "9" ? String(scale) : null;
  if (!validScale) {
    return {
      tier: "uncomparable",
      tierMeta: { ...TIER_META.uncomparable, label: "등급제 선택 필요 · 계산 대기" },
      comparable: false,
      uncomparableReasons: ["5등급제인지 9등급제인지 먼저 선택해야 계산할 수 있어요"],
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText: "5등급제인지 9등급제인지 먼저 선택해 주세요.",
      extraNote: "",
      isComprehensive,
      noSafeAllowed: true,
      isUnjudgable: true,
      isBoundary: false,
      boundaryHold: false,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  const numGrade = studentGrade === null || studentGrade === undefined || studentGrade === "" ? NaN : Number(studentGrade);
  if (!Number.isFinite(numGrade)) {
    return {
      tier: "uncomparable",
      tierMeta: { ...TIER_META.uncomparable, label: "내신 입력 필요 · 단순 참고" },
      comparable: false,
      uncomparableReasons: [`${validScale}등급제 내신 점수가 입력되지 않았어요`],
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText: `${validScale}등급제 평균 내신을 입력하면 공시 척도 일치 항목의 과거 지표 위치를 확인할 수 있어요.`,
      extraNote: "",
      isComprehensive,
      noSafeAllowed: true,
      isUnjudgable: true,
      isBoundary: false,
      boundaryHold: false,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  // 4) 대학별 환산기준·척도 확인된 행의 과거 지표 상대 위치 비교
  const primary = comp.primaryMetric;
  const secondary = metrics.find((m) => m !== primary && (m.statKind === "p50" || m.statKind === "mean")) || null;
  const cut70 = primary.value;
  const cut50 = secondary ? secondary.value : cut70;

  const isScale5 = String(scale) === "5";
  const clampedInput = isScale5
    ? Math.min(5.0, Math.max(1.0, numGrade))
    : Math.min(9.0, Math.max(1.0, numGrade));

  let compareGrade9 = clampedInput;
  let convertedStudent = null;
  let cut70In5 = null;

  if (isScale5) {
    convertedStudent = cached5To9(clampedInput);
    compareGrade9 = convertedStudent.mid;
    cut70In5 = cached9To5(cut70);
  }

  const rawTier = classifySusiBy9Grade(compareGrade9, cut50, cut70, isComprehensive);
  let tier = rawTier;
  let isBoundary = false;
  let boundaryHold = false;
  let boundaryDetail = null;

  // P0-01 & P0-03: 5등급 환산 양 끝(low / high) 경계가 서로 다른 구간이면 '경계 · 단일 판정 보류'
  if (convertedStudent) {
    const lowTier = classifySusiBy9Grade(convertedStudent.low, cut50, cut70, isComprehensive);
    const highTier = classifySusiBy9Grade(convertedStudent.high, cut50, cut70, isComprehensive);
    if (lowTier !== highTier) {
      isBoundary = true;
      boundaryHold = true;
      tier = "boundary_hold";
      boundaryDetail = {
        lowTier,
        highTier,
        lowLabel: (isComprehensive ? HAKJONG_TIER_META : TIER_META)[lowTier].label,
        highLabel: (isComprehensive ? HAKJONG_TIER_META : TIER_META)[highTier].label,
        low9: convertedStudent.low,
        high9: convertedStudent.high,
      };
    }
  }

  const metricTitle = formatMetricDefinitionTitle(row, primary);

  // 경계 보류: 단일 판정·단일 격차 미출력
  if (boundaryHold) {
    const notes = [
      `5등급 추정 모델(공식 환산 아님 · ${convertedStudent.modelVersion}) 양 끝(9등급 추정 ${convertedStudent.low.toFixed(2)}~${convertedStudent.high.toFixed(2)})에서 '${boundaryDetail.lowLabel}'과 '${boundaryDetail.highLabel}'으로 갈려 단일 판정을 보류했어요.`,
    ];
    if (isComprehensive) {
      notes.push("학종은 서류·세특·과목 이수 종합 평가로 교과 수치만으로 판단할 수 없어요.");
    }
    if (yearMeta.isOlder && yearMeta.year) {
      notes.push(`${yearMeta.label} 입결 자료예요(연도를 구분해 참고하세요).`);
    }

    return {
      tier: "boundary_hold",
      rawTier,
      tierMeta: TIER_META.boundary_hold,
      comparable: true,
      metrics,
      compareGrade9: round2(compareGrade9),
      convertedStudent,
      cut70In5,
      diffFromCut70: null,
      diffUnit: "등급",
      diffText: `${metricTitle} (${cut70.toFixed(2)}등급) 대비 5등급 환산 양 끝 구간이 달라 단일 판정을 보류했어요.`,
      extraNote: notes.join(" "),
      isComprehensive,
      noSafeAllowed: true,
      isUnjudgable: false,
      isBoundary: true,
      boundaryHold: true,
      boundaryDetail,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  const diffFromCut70 = round2(cut70 - compareGrade9);
  const absDiff = Math.abs(diffFromCut70).toFixed(2);
  let diffText = "";
  if (diffFromCut70 > 0.01) {
    diffText = `${metricTitle} (${cut70.toFixed(2)}등급)보다 ${absDiff}등급 높은 구간이에요 (과거 지표 참고, 합격 확률 아님)`;
  } else if (diffFromCut70 < -0.01) {
    diffText = `${metricTitle} (${cut70.toFixed(2)}등급)보다 ${absDiff}등급 낮은 구간이에요 (과거 지표 참고)`;
  } else {
    diffText = `${metricTitle} (${cut70.toFixed(2)}등급)과 거의 같은 위치예요 (과거 지표 참고)`;
  }

  const barPct = Math.max(5, Math.min(95, Math.round(50 + diffFromCut70 * 35)));
  const notes = [];

  if (isComprehensive) {
    tier = "hakjong_ref";
    notes.push("학종은 정성평가 전형으로 교과 성적은 단순 참고 지표예요. 세특·과목 이수·성취도를 함께 확인하세요.");
  }
  if (convertedStudent) {
    notes.push(
      `5등급→9등급 추정 범위(${convertedStudent.low.toFixed(2)}~${convertedStudent.high.toFixed(2)}, 공식 환산 아님 · ${convertedStudent.modelVersion}) 기준 참고 결과예요.`
    );
  }
  if (row?.inversionAudit) notes.push(row.inversionAudit.note);
  if (yearMeta.isOlder && yearMeta.year) {
    notes.push(`${yearMeta.label} 입결 자료예요(다른 학년도 자료와 연도를 구분해 참고하세요).`);
  }

  const tierMeta = isComprehensive ? HAKJONG_TIER_META[rawTier] : TIER_META[tier];

  return {
    tier,
    rawTier,
    tierMeta,
    comparable: true,
    metrics,
    compareGrade9: round2(compareGrade9),
    convertedStudent,
    cut70In5,
    diffFromCut70,
    diffUnit: "등급",
    diffText,
    extraNote: notes.join(" "),
    isComprehensive,
    noSafeAllowed: true,
    isUnjudgable: false,
    isBoundary: false,
    boundaryHold: false,
    dataYear: yearMeta.year,
    isOlderYear: yearMeta.isOlder,
    barPct: isComprehensive ? null : barPct,
  };
}

/**
 * 정시 대학·학과 1건 평가 (비교 가능성 + 영어 조건 선검증 — P0-01 / P0-02)
 */
export function evaluateJeongsi(studentPct, studentEngGrade, row) {
  const yearMeta = getDataYearMeta(row?.year);
  const metrics = getRowMetrics(row, "jeongsi");
  const comp = checkJeongsiComparability(row, metrics, studentEngGrade);
  const yrPrefix = yearMeta.year ? `${yearMeta.label} ` : "";

  // 1) 공개된 컷 수치 자체가 비어 있음
  if (comp.isEmptyMetrics) {
    return {
      tier: "pending",
      tierMeta: TIER_META.pending,
      comparable: false,
      uncomparableReasons: comp.reasons,
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText: `${yrPrefix}공개된 컷 수치가 없어 모집인원·경쟁률 등 원문 정보만 참고할 수 있어요.`,
      extraNote: "",
      englishWarning: false,
      englishWarningText: "",
      isUnjudgable: true,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  // 2) 대학별 환산기준·가중치·영어 환산·원척도 동등성 미확인 -> 직접 비교 불가 · 단순 참고
  if (!comp.comparable) {
    const primary = comp.primaryMetric;
    const primaryDesc = primary ? `${formatMetricDefinitionTitle(row, primary)} ${formatMetricValue(primary)}` : "";
    const extraNotes = [];
    if (row?.inversionAudit) extraNotes.push(row.inversionAudit.note);
    if (yearMeta.isOlder && yearMeta.year) {
      extraNotes.push(`${yearMeta.label} 자료예요(다른 학년도 자료와 연도를 구분해 참고하세요).`);
    }

    return {
      tier: "uncomparable",
      tierMeta: TIER_META.uncomparable,
      comparable: false,
      uncomparableReasons: comp.reasons,
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText: `직접 비교 불가(단순 참고) — ${comp.reasons[0]}. 원문 지표(${primaryDesc})만 열람하며 격차·색 판정에서 제외해요.`,
      extraNote: extraNotes.join(" "),
      englishWarning: false,
      englishWarningText: "",
      isUnjudgable: true,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  const numPct = studentPct === null || studentPct === undefined || studentPct === "" ? NaN : Number(studentPct);
  if (!Number.isFinite(numPct)) {
    return {
      tier: "uncomparable",
      tierMeta: { ...TIER_META.uncomparable, label: "백분위 입력 필요 · 단순 참고" },
      comparable: false,
      uncomparableReasons: ["수능 백분위가 입력되지 않았어요"],
      metrics,
      diffFromCut70: null,
      diffUnit: null,
      diffText: "국·수·탐 평균 백분위를 입력해 주세요.",
      extraNote: "",
      englishWarning: false,
      englishWarningText: "",
      isUnjudgable: true,
      dataYear: yearMeta.year,
      isOlderYear: yearMeta.isOlder,
      barPct: null,
    };
  }

  const pct = Math.min(100, Math.max(0, numPct));
  const primary = comp.primaryMetric;
  const secondary = metrics.find((m) => m !== primary && (m.statKind === "p50" || m.statKind === "mean")) || null;
  const cut70 = primary.value;
  const cut50 = secondary ? secondary.value : null;

  // 영어 조건 선검증 (판정 전에 영어 감점/기준 초과 확인 -> 초록 차단)
  const eng = Number(studentEngGrade);
  let englishWarning = false;
  let englishWarningText = "";
  let englishBlocksAbove = false;
  if (Number.isFinite(eng) && eng >= 1 && eng <= 9) {
    const maxNoPenalty = typeof row.comparability?.englishMaxGradeForNoPenalty === "number"
      ? row.comparability.englishMaxGradeForNoPenalty
      : null;
    if (maxNoPenalty != null && eng > maxNoPenalty) {
      englishWarning = true;
      englishBlocksAbove = true;
      englishWarningText = `영어 ${eng}등급 — 감점 구간(무감점 기준 ${maxNoPenalty}등급 이하)이라 초록 '과거 기준 위' 표시를 제한했어요`;
    } else if (typeof row.engAvg === "number" && eng >= row.engAvg + 0.9 - EPS) {
      englishWarning = true;
      englishBlocksAbove = true;
      englishWarningText = `영어 감점 주의 — 과거 평균 영어 ${row.engAvg}등급 (내 영어 ${eng}등급), 초록 '과거 기준 위' 표시를 제한했어요`;
    } else if (eng >= 4) {
      englishWarning = true;
      englishBlocksAbove = true;
      englishWarningText = `영어 ${eng}등급 — 대학별 영어 감점표 확인 필요 (초록 표시 제한)`;
    } else if (typeof row.engAvg !== "number" && eng >= 3 && cut70 >= 85) {
      englishWarning = true;
      englishBlocksAbove = true;
      englishWarningText = `영어 ${eng}등급 — 상위권 정시 영어 감점 영향 확인 필요 (초록 표시 제한)`;
    }
  }

  let aboveLine;
  if (typeof cut50 === "number" && Number.isFinite(cut50) && cut50 > cut70 + EPS) {
    aboveLine = cut50;
  } else if (cut70 >= 100 - EPS) {
    aboveLine = 100.01;
  } else {
    aboveLine = Math.min(100.0, round2(cut70 + 2.0));
  }
  const boldDelta = cut70 >= 95 - EPS ? 1.5 : 2.5;

  let tier;
  if (pct >= aboveLine - EPS) {
    tier = englishBlocksAbove ? "near" : "above";
  } else if (pct >= cut70 - EPS) {
    tier = "near";
  } else if (pct >= round2(cut70 - boldDelta) - EPS) {
    tier = "below_near";
  } else {
    tier = "below";
  }

  // 퍼센트포인트(%p) 단위 명시 (P0-02)
  const diffFromCut70 = round2(pct - cut70);
  const absDiff = Math.abs(diffFromCut70).toFixed(1);
  const metricTitle = formatMetricDefinitionTitle(row, primary);
  let diffText = "";
  if (diffFromCut70 > 0.05) {
    diffText = `${metricTitle} (${cut70.toFixed(1)}%)보다 +${absDiff}%p 높은 구간이에요 (과거 지표 참고, 합격 확률 아님)`;
  } else if (diffFromCut70 < -0.05) {
    diffText = `${metricTitle} (${cut70.toFixed(1)}%)보다 -${absDiff}%p 낮은 구간이에요 (과거 지표 참고)`;
  } else {
    diffText = `${metricTitle} (${cut70.toFixed(1)}%)과 거의 같은 위치예요 (과거 지표 참고)`;
  }

  const barPct = Math.max(5, Math.min(95, Math.round(50 + diffFromCut70 * 5)));
  const notes = [];
  if (row?.inversionAudit) notes.push(row.inversionAudit.note);
  if (yearMeta.isOlder && yearMeta.year) {
    notes.push(`${yearMeta.label} 입결 자료예요(다른 학년도 자료와 연도를 구분해 참고하세요).`);
  }

  return {
    tier,
    tierMeta: TIER_META[tier],
    comparable: true,
    metrics,
    diffFromCut70,
    diffUnit: "%p",
    diffText,
    extraNote: notes.join(" "),
    englishWarning,
    englishWarningText,
    isUnjudgable: false,
    dataYear: yearMeta.year,
    isOlderYear: yearMeta.isOlder,
    barPct,
  };
}

/**
 * 판정 결과 분포 집계
 * - 색 집계(above / near / below_near / below)에는 비교 가능(comparable) 확인된 행만 포함
 * - 직접 비교 불가(uncomparable), 경계 보류(boundary_hold), 학종 참고(hakjong_ref), 컷 미공개(pending)는 별도 집계
 */
export function summarizeTiers(evaluatedList) {
  const counts = {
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
  for (const item of evaluatedList) {
    const t = item.eval ? item.eval.tier : item.tier;
    if (t in counts) {
      counts[t] += 1;
      counts.total += 1;
      if (t === "above" || t === "near" || t === "below_near" || t === "below") {
        counts.comparableTotal += 1;
      }
    }
  }
  return counts;
}

export function countUnjudgable(evaluatedList) {
  let cnt = 0;
  for (const item of evaluatedList) {
    const t = item.eval ? item.eval.tier : item.tier;
    if (t === "pending" || t === "uncomparable") cnt += 1;
  }
  return cnt;
}

// 검색 유틸 재노출 (하위 호환성 유지, 내부적으로 통합 검색 모듈 위임)
export { extractChosung };
export function matchKoreanSearch(targetText, query) {
  return matchUnifiedSearch(targetText, query);
}
