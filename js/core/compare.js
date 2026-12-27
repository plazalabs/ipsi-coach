/**
 * 2~4개 대학·학과 비교 및 CSV 내보내기 순수 모듈 (P0-02 / P2-07 / 벤치마크24 P0)
 *
 * [비교 축 엄격 분리 원칙 — 2차 감사 P2-07]
 * - 숫자 단위(등급 / %)만 같고 반영과목·환산산식·정렬기준이 미확인인 행(예: 가야대 susi_01977 vs 가천대 susi_01994)은
 *   '동일 정의 그룹'으로 묶지 않고 개별 비교 불가 패널로 분리한다.
 * - 동일 축 직접 비교는 formulaVerified === true 이고 모수(cohort)·지표유형(statKind)·척도(scoreScale)·
 *   단위(unit)·정렬기준(rankingBasis)·반영기준(subjectRule)이 모두 확인·일치하는 경우에만 허용한다.
 * - 캠퍼스는 행 필드 -> univMap 사전 조회 -> 미확인 시 '미표기'로 기록('본교' 임의 대입 금지).
 * - 결측 지표(null)를 0으로 섞지 않고 항상 '미공개' / 공란으로 보존한다.
 * - 다년 이력은 같은 캠퍼스·모집단위·전형·산식이 이어진 경우에만 추세 가능으로 표시한다.
 */

import {
  getRowMetrics,
  formatMetricValue,
  formatMetricDefinitionTitle,
  STAT_KIND_LABELS,
} from "./evaluator.js";
import { getKstDateParts } from "./calendar.js";
import { getEligibilityInfo } from "./search.js";

const GENERIC_UNVERIFIED_RE = /(원문\s*확인\s*필요|요강\s*확인\s*필요|미확인|확인\s*불가|확인\s*필요)/;

function primaryMetricOf(item) {
  const metrics = getRowMetrics(item.row, item.kind);
  if (metrics.length === 0) return null;
  const primaryVerified = metrics.filter((m) => m.verifiedPrimary === true);
  const pool = primaryVerified.length > 0 ? primaryVerified : metrics;
  for (const sk of ["p70", "p75", "p80", "min", "p50", "mean"]) {
    const found = pool.find((m) => m.statKind === sk);
    if (found) return found;
  }
  return pool[0];
}

function isSpecificRuleText(txt) {
  const s = String(txt || "").trim();
  if (!s) return false;
  return !GENERIC_UNVERIFIED_RE.test(s);
}

/**
 * 두 행이 숫자 단위 일치뿐 아니라 산식·반영과목·정렬기준·모집단까지 확인되어
 * 동일 축 비교가 가능한지 판정 (P2-07)
 */
export function checkItemAxisComparability(item, metric) {
  const row = item?.row;
  if (!row || !metric) {
    return { axisComparable: false, reason: "공개된 컷 지표 없음(0으로 대체 금지)" };
  }
  const reasons = [];
  const formulaOk = row.formulaVerified === true && row.comparability?.formulaVerified === true;
  if (!formulaOk) {
    reasons.push("대학별 환산산식 미확인");
  }
  const rankBasis = metric.rankingBasis || row.rankingBasis || "";
  if (!isSpecificRuleText(rankBasis)) {
    reasons.push("원문 정렬기준 미확인");
  }
  const subjRule = metric.subjectRule || row.subjectRule || "";
  if (!isSpecificRuleText(subjRule)) {
    reasons.push("반영과목·반영기준 미확인");
  }
  return {
    axisComparable: reasons.length === 0,
    reason: reasons.length > 0
      ? "대학마다 반영 과목과 점수 계산법이 다르고 공식 계산식이 아직 확인되지 않아 점수 우열을 바로 비교할 수 없어요."
      : "",
    technicalReasons: reasons,
  };
}

export function definitionKeyOf(item, metric) {
  if (!metric) return `${item.kind}|empty`;
  const check = checkItemAxisComparability(item, metric);
  if (!check.axisComparable) {
    return `${item.kind}|unverified_axis|${item.row.id}`;
  }
  return [
    item.kind,
    metric.cohort || item.row.cohort || "unknown",
    metric.statKind || "unknown",
    metric.unit || "unknown",
    metric.scaleMax || "",
    metric.scoreScale || item.row.scoreScale || "",
    metric.rankingBasis || item.row.rankingBasis || "",
    metric.subjectRule || item.row.subjectRule || "",
  ].join("|");
}

/**
 * 2~4개 항목 비교 모델 생성
 * - 산식·과목·정렬·모집단·단위가 모두 확인되고 일치하는 경우만 comparableGroups
 * - 정보 부족(산식·반영과목·정렬기준 미확인) 또는 정의 불일치 항목은 separateItems로 분리
 */
export function buildComparisonModel(items = []) {
  const selected = Array.isArray(items) ? items.slice(0, 4) : [];
  if (selected.length === 0) {
    return {
      items: [],
      allShareSameAxis: false,
      axisMismatchReasons: [],
      plainMismatchReasons: [],
      comparableGroups: [],
      separateItems: [],
    };
  }

  const enriched = selected.map((item) => {
    const metrics = getRowMetrics(item.row, item.kind);
    const primary = primaryMetricOf(item);
    const axisCheck = checkItemAxisComparability(item, primary);
    const defKey = definitionKeyOf(item, primary);
    return {
      ...item,
      metrics,
      primary,
      axisComparable: axisCheck.axisComparable,
      separateReason: axisCheck.reason,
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
    const isBlocked = key.endsWith("|empty") || key.includes("|unverified_axis|");
    if (!isBlocked && group.length >= 2) {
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
        rankingBasis: m.rankingBasis || group[0].row.rankingBasis,
        subjectRule: m.subjectRule || group[0].row.subjectRule,
        minVal,
        maxVal,
        items: group,
      });
    } else {
      for (const g of group) {
        separateItems.push({
          ...g,
          separateReason:
            g.separateReason ||
            "다른 비교 항목과 점수 기준이나 반영 과목이 달라 같은 기준으로 바로 비교할 수 없어요.",
        });
      }
    }
  }

  const axisMismatchReasons = [];
  const plainMismatchReasons = [];
  const kinds = new Set(enriched.map((e) => e.kind));
  const units = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.unit));
  const scales = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.scoreScale || e.row.scoreScale));
  const statKinds = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.statKind));
  const cohorts = new Set(enriched.filter((e) => e.primary).map((e) => e.primary.cohort || e.row.cohort));
  const hasEmpty = enriched.some((e) => !e.primary);
  const hasUnverifiedFormula = enriched.some((e) => e.primary && !e.axisComparable);

  if (kinds.size > 1) {
    axisMismatchReasons.push("수시와 정시가 섞여 있음");
    plainMismatchReasons.push("수시와 정시 전형이 함께 담겨 있어 같은 기준으로 비교할 수 없어요.");
  }
  if (units.size > 1) {
    axisMismatchReasons.push(`단위 상이(${[...units].join(" vs ")})`);
    plainMismatchReasons.push(`점수 단위(${[...units].join(" · ")})가 서로 달라 바로 견줄 수 없어요.`);
  }
  if (scales.size > 1) {
    axisMismatchReasons.push(`척도 상이(${[...scales].join(" vs ")})`);
    plainMismatchReasons.push(`성적 기준(${[...scales].join(" · ")})이 서로 달라 직접 비교할 수 없어요.`);
  }
  if (statKinds.size > 1) {
    axisMismatchReasons.push(`지표유형 상이(${[...statKinds].map((k) => STAT_KIND_LABELS[k] || k).join(" vs ")})`);
    plainMismatchReasons.push(`발표 기준(${[...statKinds].map((k) => STAT_KIND_LABELS[k] || k).join(" · ")})이 달라 바로 비교할 수 없어요.`);
  }
  if (cohorts.size > 1) {
    axisMismatchReasons.push(`기준 집단 상이(${[...cohorts].join(" vs ")})`);
    plainMismatchReasons.push(`발표 대상(${[...cohorts].join(" · ")})이 서로 달라 같은 기준으로 볼 수 없어요.`);
  }
  if (hasUnverifiedFormula) {
    axisMismatchReasons.push("반영과목·환산산식·정렬기준 미확인(숫자 단위 일치만으로 직접 우열 비교 불가)");
    plainMismatchReasons.push("대학마다 내신·수능 계산법과 반영 과목이 다르고, 아직 공식 계산식이 확인되지 않아 자동 점수 비교를 막아 두었어요.");
  }
  if (hasEmpty) {
    axisMismatchReasons.push("컷 미공개 항목 포함(0으로 대체 금지)");
    plainMismatchReasons.push("입결 숫자가 공개되지 않은 학과가 포함되어 있어 점수로 비교할 수 없어요.");
  }

  const allShareSameAxis =
    enriched.length >= 2 && comparableGroups.length === 1 && separateItems.length === 0;

  return {
    items: enriched,
    allShareSameAxis,
    axisMismatchReasons,
    plainMismatchReasons,
    comparableGroups,
    separateItems,
  };
}

/**
 * 동일 캠퍼스·모집단위·전형·산식 다년 이력 조회 (P2-07)
 * - 같은 캠퍼스(univId)·모집단위(dept)·전형(admissionType+admissionName)·모집군·산식이 이어진 경우만 추세 가능
 * - 보유 학년도 1건이거나 전형/산식 연속성이 없으면 추세를 꾸며내지 않음
 */
export function collectMultiYearHistory(row, allRows) {
  if (!row || !Array.isArray(allRows)) {
    return { years: [], rows: [], hasMultiYear: false, canShowTrend: false, note: "다년 이력 없음" };
  }
  const sameTrack = allRows
    .filter(
      (r) =>
        r.univId === row.univId &&
        r.dept === row.dept &&
        (r.admissionType || "") === (row.admissionType || "") &&
        r.admissionName === row.admissionName &&
        (r.group || "") === (row.group || "")
    )
    .slice()
    .sort((a, b) => (b.year || 0) - (a.year || 0));

  const years = Array.from(new Set(sameTrack.map((r) => r.year).filter(Boolean))).sort((a, b) => b - a);
  if (years.length <= 1) {
    return {
      years,
      rows: sameTrack,
      hasMultiYear: false,
      canShowTrend: false,
      note: `보유 학년도 ${years.length}개(${years[0] || "미표기"}학년도) — 다년 추세를 꾸며내지 않아요.`,
    };
  }

  const scales = new Set(sameTrack.map((r) => r.scoreScale || ""));
  const allFormulaVerified = sameTrack.every((r) => r.formulaVerified === true);
  const canShowTrend = scales.size === 1 && allFormulaVerified;

  return {
    years,
    rows: sameTrack,
    hasMultiYear: true,
    canShowTrend,
    note: canShowTrend
      ? `${years.join("·")}학년도 동일 캠퍼스·전형·산식 확인 이력이에요.`
      : `${years.join("·")}학년도 이력이 있으나 연도별 반영산식 연속성이 미확인되어 단순 연도별 원문만 나열해요(추세선 미생성).`,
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

export function resolveCampusLabel(row, univMap = null) {
  if (row?.campus && String(row.campus).trim() !== "") return String(row.campus).trim();
  const u = univMap?.get?.(row?.univId);
  if (u?.campus && String(u.campus).trim() !== "") return String(u.campus).trim();
  return "미표기";
}

export function getComparisonCsvFilename(nowDate = new Date()) {
  const kstDate = getKstDateParts(nowDate).isoDate;
  return `ipsi-coach-compare-${kstDate}.csv`;
}

/**
 * 비교/담아둔 항목 CSV 내보내기 (P0-02 / P2-07)
 * - 캠퍼스: 행 필드 -> univMap 사전 조회 -> 미확인 시 '미표기' ('본교' 임의 대입 금지)
 * - 지표마다 학년도·단위·정렬기준·반영기준·원문 좌표·지표별 검증상태·미공개 사유 보존
 * - 결측값은 공란/'미공개' 유지, 0으로 치환 금지
 */
export function buildComparisonCsv(items = [], univMap = null) {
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
    "지원자격_확인상태",
    "비교상태",
    "기준집단",
    "척도",
    "지표별_원문_정의_값_단위",
    "지표별_검증상태",
    "지표별_정렬기준",
    "지표별_반영기준",
    "지표별_원문좌표",
    "미공개_또는_비교불가_사유",
    "모집인원",
    "경쟁률",
    "충원순위",
    "신뢰등급",
    "지표별_출처",
    "지표별_원문URL",
    "검증일",
  ];

  const rows = [headers.map(escapeCsvCell).join(",")];
  for (const item of items) {
    const r = item.row;
    const metrics = getRowMetrics(r, item.kind);
    const campus = resolveCampusLabel(r, univMap);
    const elig = getEligibilityInfo(r);

    const metricText =
      metrics.length === 0
        ? "미공개"
        : metrics
            .map((m) => `${r.year}학년도 ${m.label || formatMetricDefinitionTitle(r, m)}: ${formatMetricValue(m)} [단위:${m.unit}]`)
            .join(" | ");

    const verifyText =
      metrics.length === 0
        ? "미공개"
        : metrics
            .map((m) =>
              m.verifiedPrimary
                ? `${STAT_KIND_LABELS[m.statKind] || m.statKind}: 대학 원문 확인`
                : m.sourceType === "supplement_source"
                  ? `${STAT_KIND_LABELS[m.statKind] || m.statKind}: 보완 출처 참고(원문 재확인)`
                  : `${STAT_KIND_LABELS[m.statKind] || m.statKind}: 공개 자료 참고(입학처 확인 필요)`
            )
            .join(" | ");

    const rankText =
      metrics.length === 0
        ? r.rankingBasis || "미공개"
        : metrics.map((m) => `${STAT_KIND_LABELS[m.statKind] || m.statKind}: ${m.rankingBasis || r.rankingBasis || "원문 확인 필요"}`).join(" | ");

    const subjText =
      metrics.length === 0
        ? r.subjectRule || "대학 모집요강 확인 필요"
        : metrics.map((m) => `${STAT_KIND_LABELS[m.statKind] || m.statKind}: ${m.subjectRule || r.subjectRule || "대학 모집요강 확인 필요"}`).join(" | ");

    const locText =
      metrics.length === 0
        ? r.sourceLocator || "원문 좌표 미확인"
        : metrics.map((m) => `${STAT_KIND_LABELS[m.statKind] || m.statKind}: ${m.sourceLocator || r.sourceLocator || "좌표 미확인"}`).join(" | ");

    const srcText =
      metrics.length === 0
        ? r.source || ""
        : metrics.map((m) => `${STAT_KIND_LABELS[m.statKind] || m.statKind}: ${m.source || r.source || ""}`).join(" | ");

    const urlText =
      metrics.length === 0
        ? r.sourceUrl || ""
        : metrics.map((m) => `${STAT_KIND_LABELS[m.statKind] || m.statKind}: ${m.sourceUrl || r.sourceUrl || ""}`).join(" | ");

    const unavailableReason =
      metrics.length === 0
        ? r.note || "대학 원문에 컷 수치가 미공개되었거나 소수인원 비공개 대상"
        : Array.isArray(item.eval?.uncomparableReasons) && item.eval.uncomparableReasons.length > 0
          ? item.eval.uncomparableReasons.join("; ")
          : "";

    const cols = [
      item.kind === "jeongsi" ? "정시" : "수시",
      r.year != null ? `${r.year}학년도` : "",
      r.univName || "",
      campus,
      r.region || "",
      r.dept || "",
      item.kind === "jeongsi" ? "정시" : r.admissionType || "",
      r.admissionName || "",
      item.kind === "jeongsi" ? r.group || "미표기" : "",
      elig.label,
      item.eval?.tierMeta?.label || "직접 비교 불가 · 단순 참고",
      r.cohort || "",
      r.scoreScale || "",
      metricText,
      verifyText,
      rankText,
      subjText,
      locText,
      unavailableReason,
      typeof r.quota === "number" ? String(r.quota) : "",
      typeof r.competitionRate === "number" ? `${r.competitionRate}:1` : "",
      typeof r.waitlistRank === "number" ? String(r.waitlistRank) : "",
      r.confidenceGrade || "",
      srcText,
      urlText,
      r.verifiedAt || "",
    ];
    rows.push(cols.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${rows.join("\n")}`;
}
