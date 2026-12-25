/**
 * 2~4개 대학·학과 비교 및 CSV 내보내기 순수 모듈 (P2-07)
 * - 같은 모수(cohort)·지표유형(statKind)·척도(scoreScale)·단위(unit)일 때만 동일 축 비교 허용
 * - 서로 다른 정의(예: 평택대 상위 9과목 최저 vs 아주대 70%컷 vs 순천대 300점 평균)는 별도 패널로 분리
 * - 결측 지표(null)를 0으로 섞지 않고 항상 '미공개' / 공란으로 보존
 * - 보유 학년도가 1개뿐이면 다년 추세를 꾸며내지 않음
 */

import {
  getRowMetrics,
  formatMetricValue,
  formatMetricDefinitionTitle,
  STAT_KIND_LABELS,
} from "./evaluator.js";

function primaryMetricOf(item) {
  const metrics = getRowMetrics(item.row, item.kind);
  if (metrics.length === 0) return null;
  for (const sk of ["p70", "p75", "p80", "min", "p50", "mean"]) {
    const found = metrics.find((m) => m.statKind === sk);
    if (found) return found;
  }
  return metrics[0];
}

function definitionKeyOf(item, metric) {
  if (!metric) return `${item.kind}|empty`;
  return [
    item.kind,
    metric.cohort || item.row.cohort || "unknown",
    metric.statKind || "unknown",
    metric.unit || "unknown",
    metric.scaleMax || "",
    metric.scoreScale || item.row.scoreScale || "",
  ].join("|");
}

/**
 * 2~4개 항목 비교 모델 생성
 * - 동일 정의 그룹(comparableGroups)과 비교 불가 개별 패널(separateItems)로 분리
 */
export function buildComparisonModel(items = []) {
  const selected = Array.isArray(items) ? items.slice(0, 4) : [];
  if (selected.length === 0) {
    return {
      items: [],
      allShareSameAxis: false,
      axisMismatchReasons: [],
      comparableGroups: [],
      separateItems: [],
    };
  }

  const enriched = selected.map((item) => {
    const metrics = getRowMetrics(item.row, item.kind);
    const primary = primaryMetricOf(item);
    const defKey = definitionKeyOf(item, primary);
    return {
      ...item,
      metrics,
      primary,
      defKey,
      defSummary: primary
        ? `${formatMetricDefinitionTitle(item.row, primary)} (${primary.scoreScale || item.row.scoreScale || primary.unit})`
        : `${item.row.year}학년도 · 컷 미공개`,
    };
  });

  const bucketMap = new Map();
  for (const entry of enriched) {
    if (!bucketMap.has(entry.defKey)) {
      bucketMap.set(entry.defKey, []);
    }
    bucketMap.get(entry.defKey).push(entry);
  }

  const comparableGroups = [];
  const separateItems = [];
  for (const [key, group] of bucketMap.entries()) {
    const isEmptyKey = key.endsWith("|empty");
    if (!isEmptyKey && group.length >= 2) {
      const m = group[0].primary;
      const values = group.map((g) => g.primary.value);
      const minVal = Math.min(...values);
      const maxVal = Math.max(...values);
      comparableGroups.push({
        key,
        kind: group[0].kind,
        statKind: m.statKind,
        statLabel: STAT_KIND_LABELS[m.statKind] || m.label,
        cohort: m.cohort || group[0].row.cohort,
        unit: m.unit,
        scoreScale: m.scoreScale || group[0].row.scoreScale,
        minVal,
        maxVal,
        items: group,
      });
    } else {
      separateItems.push(...group);
    }
  }

  const axisMismatchReasons = [];
  const kinds = new Set(enriched.map((e) => e.kind));
  const units = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.unit));
  const scales = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.scoreScale || e.row.scoreScale));
  const statKinds = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.statKind));
  const cohorts = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.cohort || e.row.cohort));
  const hasEmpty = enriched.some((e) => !e.primary);

  if (kinds.size > 1) axisMismatchReasons.push("수시와 정시가 섞여 있음");
  if (units.size > 1) axisMismatchReasons.push(`단위 상이(${[...units].join(" vs ")})`);
  if (scales.size > 1) axisMismatchReasons.push(`척도 상이(${[...scales].join(" vs ")})`);
  if (statKinds.size > 1) {
    axisMismatchReasons.push(`지표유형 상이(${[...statKinds].map((k) => STAT_KIND_LABELS[k] || k).join(" vs ")})`);
  }
  if (cohorts.size > 1) axisMismatchReasons.push(`기준 집단 상이(${[...cohorts].join(" vs ")})`);
  if (hasEmpty) axisMismatchReasons.push("컷 미공개 항목 포함(0으로 대체 금지)");

  const allShareSameAxis =
    enriched.length >= 2 && comparableGroups.length === 1 && separateItems.length === 0;

  return {
    items: enriched,
    allShareSameAxis,
    axisMismatchReasons,
    comparableGroups,
    separateItems,
  };
}

/**
 * 동일 캠퍼스·모집단위 다년 이력 조회 (보유 학년도 1건이면 추세 미생성 명시)
 */
export function collectMultiYearHistory(row, allRows) {
  if (!row || !Array.isArray(allRows)) {
    return { years: [], rows: [], hasMultiYear: false, note: "다년 이력 없음" };
  }
  const sameDept = allRows
    .filter((r) => r.univId === row.univId && r.dept === row.dept)
    .slice()
    .sort((a, b) => (b.year || 0) - (a.year || 0));

  const years = Array.from(new Set(sameDept.map((r) => r.year).filter(Boolean))).sort((a, b) => b - a);
  if (years.length <= 1) {
    return {
      years,
      rows: sameDept,
      hasMultiYear: false,
      note: `보유 학년도 ${years.length}개(${years[0] || "미표기"}학년도) — 다년 추세를 꾸며내지 않아요.`,
    };
  }
  return {
    years,
    rows: sameDept,
    hasMultiYear: true,
    note: `${years.join("·")}학년도 이력 (전형명·척도·공개 여부 변경 사항을 그대로 보존해 표시해요).`,
  };
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return "";
  let s = String(val);
  // CSV 수식 주입 방어
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * 비교/담아둔 항목 CSV 내보내기 (결측값은 공란/미공개 유지, 0으로 치환 금지)
 */
export function buildComparisonCsv(items = []) {
  const headers = [
    "구분",
    "학년도",
    "대학명",
    "캠퍼스",
    "지역",
    "모집단위",
    "전형유형",
    "전형명",
    "모집군",
    "비교상태",
    "기준집단",
    "척도",
    "공개지표_원문",
    "모집인원",
    "경쟁률",
    "충원순위",
    "신뢰등급",
    "출처",
    "원문URL",
    "검증일",
  ];

  const rows = [headers.map(escapeCsvCell).join(",")];
  for (const item of items) {
    const r = item.row;
    const metrics = getRowMetrics(r, item.kind);
    const metricText =
      metrics.length === 0
        ? "미공개"
        : metrics.map((m) => `${m.label}: ${formatMetricValue(m)}`).join(" | ");

    const cols = [
      item.kind === "jeongsi" ? "정시" : "수시",
      r.year != null ? `${r.year}학년도` : "",
      r.univName || "",
      r.campus || "본교",
      r.region || "",
      r.dept || "",
      item.kind === "jeongsi" ? "정시" : r.admissionType || "",
      r.admissionName || "",
      item.kind === "jeongsi" ? r.group || "미표기" : "",
      item.eval?.tierMeta?.label || "직접 비교 불가 · 단순 참고",
      r.cohort || "",
      r.scoreScale || "",
      metricText,
      typeof r.quota === "number" ? String(r.quota) : "",
      typeof r.competitionRate === "number" ? `${r.competitionRate}:1` : "",
      typeof r.waitlistRank === "number" ? String(r.waitlistRank) : "",
      r.confidenceGrade || "",
      r.source || "",
      r.sourceUrl || "",
      r.verifiedAt || "",
    ];
    rows.push(cols.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${rows.join("\n")}`;
}
