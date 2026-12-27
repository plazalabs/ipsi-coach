/**
 * 입결 자료 요약 카드 · 개인정보 보호 공유 URL · 상담용 복사 · KST 작성일 순수 모듈 (P0-01 / P1-05 / P2-08 / 벤치마크24)
 *
 * [개인정보 보호 원칙 — P1-05 & 벤치마크24]
 * - 기본 공유 링크(#share=v=2...), 기본 요약·상담 텍스트 복사, 기본 A4 인쇄 모두에서
 *   내신·백분위·영어·학년·계열 등 민감 정보를 제외한다.
 * - 공유·텍스트·인쇄 각각 어떤 항목이 나가는지 별도 미리보기를 제공한다.
 * - 구형 쿼리 링크(?gpa=... 등)에서 범위 밖 수치(예: 5체제 gpa=8.00)나 빈 값(pct=)은 0.0이나 8.00으로
 *   변환하지 않고 미입력(undefined)으로 처리하며, 미리보기 종료 시 URL 쿼리 파라미터를 제거한다.
 * - 모든 작성일 표기는 브라우저 UTC가 아닌 서울(Asia/Seoul, KST) 기준이다.
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";
import { formatMetricValue, formatMetricDefinitionTitle, getRowMetrics, STAT_KIND_LABELS } from "./evaluator.js";
import { getKstDateParts } from "./calendar.js";
import { getEligibilityInfo } from "./search.js";
import { sanitizeRowId } from "./security.js";

export const STANDARD_DISCLAIMER =
  "※ 안내: 본 자료는 대학 입학처 및 공개 자료에 수록된 과거(2026·2025·2024학년도 등 연도별 표기) 입시결과를 원문 기준으로 열람하기 위한 입결 자료 탐색·과거 지표 참고 도구입니다. 실제 합격 확률을 제시하지 않으며, 대학별 환산기준·지원자격·수능최저·영어 감점·모집요강 변경에 따라 실제 결과는 달라집니다. 지원 전 반드시 해당 대학 입학처 최신 모집요강을 확인하세요.";

export const SHARE_PRIVACY_WARNING =
  "공유 링크는 조각 식별자(#share=...)를 사용해 서버 요청 쿼리 노출을 줄이지만, 링크를 전달받은 사람이 복제·재공유하거나 메신저·브라우저 기록·클립보드에 남을 수 있어요.";

export function getKstTodayIso(nowDate = new Date()) {
  return getKstDateParts(nowDate).isoDate;
}

/**
 * 요약(savedIds) · 비교(compareIds) 통합 카운터 산출
 * - 비교 목록에만 2개를 담아도 상단 '요약·비교' 배지가 0으로 표시되지 않도록 합집합 고유 개수를 계산한다.
 * - effectiveCompareCount는 Summary 비교 섹션의 실제 표시 개수(compareIds 우선, 없으면 savedIds 최대 4개)와 일치한다.
 */
export function getSummaryCompareCounts(state) {
  const savedSet = new Set(Array.isArray(state?.savedIds) ? state.savedIds.filter(Boolean) : []);
  const compareSet = new Set(Array.isArray(state?.compareIds) ? state.compareIds.filter(Boolean) : []);
  const unionSet = new Set([...savedSet, ...compareSet]);
  const effectiveCompareCount =
    compareSet.size > 0 ? Math.min(4, compareSet.size) : Math.min(4, savedSet.size);
  return {
    savedCount: savedSet.size,
    compareCount: compareSet.size,
    effectiveCompareCount,
    badgeCount: unionSet.size,
  };
}

function listSensitiveFields(state) {
  const fields = [];
  const prefix = state.isExampleScoreMode ? "[예시] " : "";
  if (state.gradeYear) fields.push(`${prefix}학년(${state.gradeYear})`);
  if (state.track) fields.push(`${prefix}계열(${state.track})`);
  if (typeof state.gpa === "number" && Number.isFinite(state.gpa)) {
    fields.push(`${prefix}입력 내신(${state.scale}등급제 ${state.gpa.toFixed(2)}등급)`);
  }
  if (typeof state.pct === "number" && Number.isFinite(state.pct)) {
    fields.push(`${prefix}수능·모고 백분위(${state.pct.toFixed(1)}%)`);
  }
  if (typeof state.engGrade === "number" && Number.isFinite(state.engGrade)) {
    fields.push(`${prefix}영어(${state.engGrade}등급)`);
  }
  return fields;
}

/**
 * 공유 페이로드 사전 요약 생성 (민감 항목 포함 시 사용자 별도 확인용)
 */
export function describeSharePayload(state, options = {}) {
  const includeSavedIds = options.includeSavedIds !== false;
  const includeSensitiveProfile = options.includeSensitiveProfile === true;

  const includedFields = [];
  if (state.susiFilter?.region && state.susiFilter.region !== "전체") {
    includedFields.push(`지역 필터(${state.susiFilter.region})`);
  }
  if (includeSavedIds && Array.isArray(state.savedIds) && state.savedIds.length > 0) {
    includedFields.push(`담아둔 관심 대학·학과 ${state.savedIds.slice(0, 8).length}개 ID`);
  }
  if (includeSensitiveProfile) {
    includedFields.push(...listSensitiveFields(state));
  }

  return {
    includeSavedIds,
    includeSensitiveProfile,
    includedFields,
    hasSensitive: includeSensitiveProfile,
    warning: SHARE_PRIVACY_WARNING,
  };
}

/**
 * 공유 링크 · 텍스트 복사 · A4 인쇄 3개 출력 채널별 포함 항목 분리 미리보기 (P1-05)
 */
export function describeExportPayloads(state, options = {}) {
  const includeSavedIds = options.includeSavedIds !== false;
  const includeSensitiveInShare = options.includeSensitiveInShare === true || options.includeSensitiveProfile === true;
  const includeSensitiveInText = options.includeSensitiveInText === true;
  const includeSensitiveInPrint = options.includeSensitiveInPrint === true;
  const counts = getSummaryCompareCounts(state);
  const savedCount = Math.min(8, counts.savedCount);
  const compareCount = counts.effectiveCompareCount;
  const sensitiveFields = listSensitiveFields(state);

  const shareFields = describeSharePayload(state, {
    includeSavedIds,
    includeSensitiveProfile: includeSensitiveInShare,
  }).includedFields;

  const textFields = [
    `관심 대학·학과 입결 원문(${savedCount}개)`,
    "지원자격 확인 상태·출처·상담 질문",
    ...(includeSensitiveInText ? ["전략 참고 진단(성적·학년·계열 기반)", ...sensitiveFields] : []),
  ];

  const printFields = [
    `관심 대학·학과 정리(${savedCount}개)`,
    ...(compareCount >= 2 ? [`비교표(${compareCount}개)`] : []),
    ...(includeSensitiveInPrint ? ["전략 참고 요약(성적·학년·계열 기반)", ...sensitiveFields] : []),
    "출처·원문 안내",
  ];

  return {
    share: {
      channel: "공유 링크",
      includeSensitive: includeSensitiveInShare,
      includedFields: shareFields,
      excludedNotice: includeSensitiveInShare ? "" : "내신·백분위·영어·학년·계열 제외",
    },
    text: {
      channel: "요약·상담 텍스트 복사",
      includeSensitive: includeSensitiveInText,
      includedFields: textFields,
      excludedNotice: includeSensitiveInText ? "" : "내신·백분위·영어·학년·계열 및 성적 기반 전략 문구 제외",
    },
    print: {
      channel: "A4 인쇄 / PDF 저장",
      includeSensitive: includeSensitiveInPrint,
      includedFields: printFields,
      excludedNotice: includeSensitiveInPrint ? "" : "내신·백분위·영어·학년·계열 및 성적 기반 전략 문구 제외 (관심 대학·원문만 출력)",
    },
  };
}

/**
 * 공유 문자열 직렬화 (v2 기본: 성적·학년·영어·계열 제외!)
 */
export function encodeShareState(state, options = {}) {
  const includeSavedIds = options.includeSavedIds !== false;
  const includeSensitiveProfile = options.includeSensitiveProfile === true;
  const params = new URLSearchParams();
  params.set("v", "2");

  const region = state.region || state.susiFilter?.region;
  if (region && region !== "전체") {
    params.set("rg", region);
  }

  if (includeSavedIds && Array.isArray(state.savedIds) && state.savedIds.length > 0) {
    const clean = state.savedIds.map(sanitizeRowId).filter(Boolean).slice(0, 8);
    if (clean.length > 0) {
      params.set("ids", clean.join(","));
    }
  }

  if (includeSensitiveProfile) {
    if (state.scale === "5" || state.scale === "9") params.set("sc", String(state.scale));
    if (state.gradeYear) params.set("gy", state.gradeYear);
    if (state.track === "문과" || state.track === "이과") params.set("tr", state.track);
    if (typeof state.gpa === "number" && Number.isFinite(state.gpa)) params.set("gpa", String(state.gpa));
    if (typeof state.pct === "number" && Number.isFinite(state.pct)) params.set("pct", String(state.pct));
    if (typeof state.engGrade === "number" && Number.isFinite(state.engGrade)) {
      params.set("eng", String(Math.round(state.engGrade)));
    }
  }

  return params.toString();
}

/**
 * 새 포맷(#share=...) 전체 URL 생성 (서버 요청 쿼리에서 민감 필드 제거)
 */
export function buildShareUrl(baseOriginPath, state, options = {}) {
  const encoded = encodeShareState(state, options);
  const cleanBase = String(baseOriginPath || "").split(/[?#]/)[0];
  return `${cleanBase}#share=${encoded}`;
}

function parseStrictShareNumber(rawVal) {
  if (rawVal === null || rawVal === undefined) return null;
  const trimmed = String(rawVal).trim();
  if (trimmed === "") return null;
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/**
 * 공유 상태 디코딩 (v2 fragment #share=... 및 구형 query ?... 모두 안전 복원 — P1-05)
 * - 빈 수치(pct="")는 0.0이 아닌 미입력(undefined)으로 처리
 * - 5등급 체제 범위 밖 gpa(예: sc=5&gpa=8.00)는 8.00이 아닌 미입력(undefined)으로 처리
 */
export function decodeShareState(inputString) {
  const raw = String(inputString || "").trim();
  let format = "v2";
  let qs = raw;
  let fromQueryString = false;

  if (raw.startsWith("#share=")) {
    format = "v2";
    qs = raw.slice("#share=".length);
  } else if (raw.startsWith("?")) {
    fromQueryString = true;
    qs = raw.slice(1);
    format = qs.includes("v=2") ? "v2" : "legacy";
  } else if (raw.startsWith("#")) {
    qs = raw.slice(1);
    if (qs.startsWith("share=")) qs = qs.slice("share=".length);
    format = qs.includes("v=2") ? "v2" : "legacy";
  } else {
    format = qs.includes("v=2") ? "v2" : "legacy";
  }

  const params = new URLSearchParams(qs);
  const out = {};
  const rejectedFields = [];
  let containsSensitive = false;
  let hasShareData = false;

  if (params.has("sc") && ["5", "9"].includes(params.get("sc"))) {
    out.scale = params.get("sc");
    containsSensitive = true;
    hasShareData = true;
  }
  const validGradeYears = ["중3", "고1", "고2-1", "고2-여름", "고2-2", "고3"];
  if (params.has("gy") && validGradeYears.includes(params.get("gy"))) {
    out.gradeYear = params.get("gy");
    containsSensitive = true;
    hasShareData = true;
  }
  if (params.has("tr") && ["문과", "이과"].includes(params.get("tr"))) {
    out.track = params.get("tr");
    containsSensitive = true;
    hasShareData = true;
  }
  if (params.has("gpa")) {
    const rawGpa = params.get("gpa");
    const n = parseStrictShareNumber(rawGpa);
    const maxGpa = out.scale === "5" ? 5 : 9;
    if (n !== null && n >= 1 && n <= maxGpa) {
      out.gpa = Math.round(n * 100) / 100;
      containsSensitive = true;
      hasShareData = true;
    } else if (rawGpa !== "") {
      rejectedFields.push(`gpa(${rawGpa} — ${out.scale || "9"}등급제 범위 1~${maxGpa} 이탈로 미입력 처리)`);
    }
  }
  if (params.has("pct")) {
    const rawPct = params.get("pct");
    const n = parseStrictShareNumber(rawPct);
    if (n !== null && n >= 0 && n <= 100) {
      out.pct = Math.round(n * 10) / 10;
      containsSensitive = true;
      hasShareData = true;
    } else if (rawPct !== "") {
      rejectedFields.push(`pct(${rawPct} — 0~100 범위 이탈로 미입력 처리)`);
    }
  }
  if (params.has("eng")) {
    const rawEng = params.get("eng");
    const n = parseStrictShareNumber(rawEng);
    if (n !== null && Number.isInteger(n) && n >= 1 && n <= 9) {
      out.engGrade = n;
      containsSensitive = true;
      hasShareData = true;
    } else if (rawEng !== "") {
      rejectedFields.push(`eng(${rawEng} — 1~9 정수 범위 이탈로 미입력 처리)`);
    }
  }
  if (params.has("rg")) {
    const rg = params.get("rg").trim();
    if (rg) {
      out.region = rg.slice(0, 30);
      hasShareData = true;
    }
  }
  if (params.has("ids")) {
    const cleanIds = params
      .get("ids")
      .split(",")
      .map((s) => sanitizeRowId(s))
      .filter(Boolean)
      .slice(0, 8);
    if (cleanIds.length > 0) {
      out.savedIds = cleanIds;
      hasShareData = true;
    }
  }
  if (params.get("v") === "2") {
    format = "v2";
  }

  out._meta = {
    format,
    fromQueryString,
    containsSensitive,
    hasShareData,
    rejectedFields,
    legacyExposureNotice:
      fromQueryString && containsSensitive
        ? "구형 쿼리 공유 링크는 최초 접속 시 브라우저 기록·서버 접근 로그에 남을 수 있어요. 미리보기를 종료하면 현재 화면의 URL 쿼리 파라미터를 지웁니다."
        : "",
  };
  return out;
}

/**
 * 상담·참고 요약 마크다운 텍스트 생성 (KST 작성일, 기본 민감 정보 및 성적 파생 전략 문구 완전 제외 — P0 / P1-05 / P2-08)
 */
export function buildSummaryMarkdown({ profile, savedItems, strategyResult, dateStr, nowDate, includeProfile = false }) {
  const today = dateStr || getKstTodayIso(nowDate || new Date());
  const allowSensitive = includeProfile === true;

  const lines = [
    `# 입시코치 입결 자료 탐색 · 참고 요약 (${today} KST)`,
    "",
  ];

  if (allowSensitive) {
    const scale = String(profile?.scale || "5");
    const gpa = typeof profile?.gpa === "number" && Number.isFinite(profile.gpa) ? profile.gpa : null;
    const pct = typeof profile?.pct === "number" && Number.isFinite(profile.pct) ? profile.pct : null;
    const eng = typeof profile?.engGrade === "number" && Number.isFinite(profile.engGrade) ? profile.engGrade : null;
    const exampleTag = profile?.isExampleScoreMode ? " [예시 값]" : "";

    let convText = "미입력";
    if (gpa !== null) {
      if (scale === "5") {
        const c = convert5To9Range(gpa);
        convText = `5등급제 ${gpa.toFixed(2)} → 9등급 추정 범위 ${c.low.toFixed(2)}~${c.high.toFixed(2)} (공식 환산 아님 · ${c.modelVersion})${exampleTag}`;
      } else {
        const c = convert9To5Range(gpa);
        convText = `9등급제 ${gpa.toFixed(2)} → 5등급 추정 범위 ${c.low.toFixed(2)}~${c.high.toFixed(2)} (공식 환산 아님 · ${c.modelVersion})${exampleTag}`;
      }
    }

    lines.push(
      "## 1. 참고 입력 정보 (선택 포함)",
      `- 학년·계열: ${profile?.gradeYear || "미입력"} / ${profile?.track || "미선택"}${exampleTag}`,
      `- 입력 내신: ${convText}`,
      `- 수능·모고 백분위: ${pct !== null ? `평균 ${pct.toFixed(1)}%` : "미입력"} (영어 ${eng !== null ? `${eng}등급` : "미입력"})${exampleTag}`,
      ""
    );
  } else {
    lines.push(
      "> ※ 성적 제외 기본 출력: 내신·백분위·영어·학년·계열 및 성적에서 파생된 전략 문구가 제외되어 있습니다.",
      ""
    );
  }

  lines.push("## 담아둔 관심 대학·학과 입결 자료 정리");

  if (!savedItems || savedItems.length === 0) {
    lines.push("- 아직 담아둔 대학·학과가 없습니다. 탐색 화면에서 [요약에 담기] 버튼을 눌러 추가해 주세요.");
  } else {
    for (const item of savedItems) {
      const tag = `[${item.eval.tierMeta.label}]`;
      const elig = getEligibilityInfo(item.row);
      const metrics = getRowMetrics(item.row, item.kind);
      const metricSummary =
        metrics.length === 0
          ? `${item.row.year}학년도 컷 미공개`
          : metrics
              .map(
                (m) =>
                  `${formatMetricDefinitionTitle(item.row, m)} ${formatMetricValue(m)} (${m.verifiedPrimary ? "대학 원문 확인" : "2차 집계 참고"})`
              )
              .join(" / ");
      const hakjongCaveat = item.eval.isComprehensive ? " ※학종: 서류·세특 별도 확인 필수(교과 성적 참고)" : "";
      const boundaryCaveat = item.eval.boundaryHold ? " ※5등급 환산 경계: 단일 판정 보류" : "";
      const uncompCaveat = !item.eval.comparable ? " ※직접 비교 불가(대학별 환산기준·조건 미확인)" : "";
      // P0 차단: 성적 제외 기본 출력에서 학생 점수에서 계산된 비교 격차 문구가 노출되지 않도록 방어
      const safeDiffText =
        !allowSensitive && (item.eval.comparable || item.eval.boundaryHold)
          ? "성적 제외 기본 출력 (과거 원문 지표만 표시)"
          : item.eval.diffText;
      lines.push(
        `- ${tag} ${item.row.univName}${item.row.campus && item.row.campus !== "본교" ? `(${item.row.campus})` : ""} ${item.row.dept} (${item.row.region} · ${item.row.admissionName} · 자격: ${elig.label}) — ${metricSummary} | ${safeDiffText}${hakjongCaveat}${boundaryCaveat}${uncompCaveat} [출처: ${item.row.source}, 등급 ${item.row.confidenceGrade}]`
      );
    }
  }

  // P0 차단: 성적·학년·계열 파생 전략 참고 문구는 includeProfile === true 일 때만 출력!
  if (allowSensitive && strategyResult && Array.isArray(strategyResult.decisions)) {
    lines.push("", "## 전략 참고 진단 (B/C 미검증 기준선 포함 · 선택 포함)");
    for (const d of strategyResult.decisions) {
      lines.push(`- ${d.title}: ${d.headline} (${d.badgeText})`);
    }
  }

  lines.push("", "---", STANDARD_DISCLAIMER);
  return lines.join("\n");
}

/**
 * 상담용 복사 텍스트 생성 (벤치마크24 P1 · F01 비자동연결:
 * 기본은 학과·2027 공식 요건·과거 입결·질문·원문만, 성적/학년/영어 제외 + 2027과 2026 자동 연결 안 함)
 */
export function buildConsultationCopyText({ targetProfile, dateStr, nowDate }) {
  const today = dateStr || getKstTodayIso(nowDate || new Date());
  if (!targetProfile) return "";

  const lines = [
    `[상담용 질문·원문 정리] ${targetProfile.displayUniv} ${targetProfile.dept} (${today} KST)`,
    "※ 성적·학년·영어·계열 등 개인 점수는 기본 제외되어 있습니다.",
    "※ 2027 공식 전형 요건(trackId)과 2026 등 과거 입결(row.id)은 자동 연결하지 않고 각각 독립 표기합니다.",
    "",
    "1. 2027학년도 공식 전형 요건 (올해 기준)",
  ];

  const off27 = targetProfile.official2027;
  if (off27 && off27.status === "loaded" && Array.isArray(off27.items) && off27.items.length > 0) {
    lines.push(
      `- 수록 현황: 총 ${off27.totalCount}건 (전체 확인 ${off27.completeCount}건 · 일부 확인 ${off27.partialCount}건)`
    );
    for (const item of off27.items) {
      const seasonLabel = item.key.season === "jeongsi" ? `정시(${item.key.group})` : "수시";
      const statusBadge = item.isComplete ? "전체 확인" : `일부 확인(미확인 ${item.factCounts.unknown}개)`;
      lines.push(`- [${seasonLabel} · ${statusBadge}] ${item.key.trackId}`);
      const recFact = item.facts?.recommendation;
      if (recFact) {
        lines.push(`  · 학교장 추천: ${recFact.summaryLines[0] || recFact.statusMeta.badge}`);
      }
      const eligFact = item.facts?.eligibility;
      if (eligFact) {
        lines.push(`  · 지원자격: ${eligFact.summaryLines[0] || eligFact.statusMeta.badge}`);
      }
      const quotaFact = item.facts?.quota;
      if (quotaFact && quotaFact.status === "verified") {
        lines.push(`  · 모집인원: ${quotaFact.summaryLines[0]}`);
      }
      if (item.primarySource?.officialUrl) {
        const loc = item.primarySource.locator?.pdfPage ? `PDF ${item.primarySource.locator.pdfPage}쪽` : "";
        lines.push(`  · 2027 요강 원문: ${item.primarySource.officialUrl}${loc ? ` (${loc})` : ""}`);
      }
    }
  } else {
    lines.push("- 2027 공식 전형 요건 미수록 · 미확인 (대학 입학처 최신 모집요강 직접 확인 필요)");
  }

  lines.push("", "2. 과거 입결 자료 (2026·2025·2024학년도 · 2027 전형 ID와 자동 연결 안 함)");

  const trackEntries = [
    ["수시 교과", targetProfile.cards?.gyogwa],
    ["수시 학종", targetProfile.cards?.hakjong],
    ["수시 논술", targetProfile.cards?.nonsul],
    ["수시 실기·특기자", targetProfile.cards?.silgi],
    ["정시 수능", targetProfile.cards?.jeongsi],
  ];

  let pastCount = 0;
  for (const [label, card] of trackEntries) {
    if (!card || !card.available || !card.row) continue;
    pastCount += 1;
    const r = card.row;
    const metrics = getRowMetrics(r, label.startsWith("정시") ? "jeongsi" : "susi");
    const metricStr =
      metrics.length === 0
        ? `${r.year}학년도 컷 미공개`
        : metrics
            .map(
              (m) =>
                `${r.year}학년도 ${m.cohort} ${STAT_KIND_LABELS[m.statKind] || m.label}: ${formatMetricValue(m)} [${m.verifiedPrimary ? "대학 원문 확인" : "2차 집계 참고"}]`
            )
            .join(" / ");
    lines.push(`- ${label} · ${r.admissionName} (${r.year}학년도)`);
    lines.push(`  · 과거 입결: ${metricStr}`);
    if (r.sourceUrl) lines.push(`  · 입결 출처: ${r.sourceUrl} (${r.sourceLocator || r.source})`);
  }
  if (pastCount === 0) {
    lines.push("- 수록된 과거 입결 없음 (신규 모집단위이거나 미수록 상태)");
  }

  if (targetProfile.beginnerActions?.schoolQuestions?.length > 0) {
    lines.push("", "3. 학교(담임·진학부)·상담 시 물어볼 질문");
    for (const q of targetProfile.beginnerActions.schoolQuestions) {
      lines.push(`- ${q}`);
    }
  }

  if (targetProfile.univ?.admissionUrl) {
    lines.push("", `4. 대학 입학처 공식 주소: ${targetProfile.univ.admissionUrl}`);
  }

  return lines.join("\n");
}
