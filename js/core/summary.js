/**
 * 공식 입결 요약 카드 · 개인정보 보호 공유 URL · 마크다운 요약 생성 순수 모듈 (P0-01 / P1-05)
 *
 * [공유 URL 개인정보 보호 원칙 — P1-05]
 * - 새 기본 공유 포맷(v2): 성적(내신·백분위·영어)·학년·등급제·계열을 기본 제외한다.
 * - 관심 대학 목록(ids) 포함도 사용자가 선택할 수 있다.
 * - 민감 성적 포함 옵션(includeSensitiveProfile: true)을 명시적으로 켠 경우에만,
 *   사전 포함 필드 요약과 '수신자 복제·메신저/클립보드 잔존 위험' 별도 확인 후 URL 조각(#share=...)에 담는다.
 * - 구형 쿼리 링크(?gpa=... 등)는 호환 열람만 허용하며 경고 안내와 함께 사용자 저장 상태를 덮어쓰지 않는다.
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";
import { formatMetricValue, formatMetricDefinitionTitle, getRowMetrics } from "./evaluator.js";
import { sanitizeRowId } from "./security.js";

export const STANDARD_DISCLAIMER =
  "※ 안내: 본 자료는 대학 입학처 및 공개 자료에 수록된 과거(2026·2025·2024학년도 등 연도별 표기) 입시결과를 원문 기준으로 열람하기 위한 공식 입결 탐색·과거 지표 참고 도구입니다. 실제 합격 확률을 제시하지 않으며, 대학별 환산기준·반영교과·수능최저·영어 감점·모집요강 변경에 따라 실제 결과는 달라집니다. 지원 전 반드시 해당 대학 입학처 최신 모집요강을 확인하세요.";

export const SHARE_PRIVACY_WARNING =
  "공유 링크는 조각 식별자(#share=...)를 사용해 서버 요청 쿼리 노출을 줄이지만, 링크를 전달받은 사람이 복제·재공유하거나 메신저·브라우저 기록·클립보드에 남을 수 있어요.";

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
    if (state.gradeYear) includedFields.push(`학년(${state.gradeYear})`);
    if (state.track) includedFields.push(`계열(${state.track})`);
    if (state.scale) includedFields.push(`내신 체제(${state.scale}등급제)`);
    if (typeof state.gpa === "number" && Number.isFinite(state.gpa)) {
      includedFields.push(`입력 내신(${state.gpa.toFixed(2)}등급)`);
    }
    if (typeof state.pct === "number" && Number.isFinite(state.pct)) {
      includedFields.push(`수능·모고 백분위(${state.pct.toFixed(1)}%)`);
    }
    if (typeof state.engGrade === "number" && Number.isFinite(state.engGrade)) {
      includedFields.push(`영어 등급(${state.engGrade}등급)`);
    }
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
 * 공유 문자열 직렬화 (v2 기본: 성적·학년·영어·계열 제외!)
 * @param {object} state
 * @param {object} [options]
 * @param {boolean} [options.includeSavedIds=true]
 * @param {boolean} [options.includeSensitiveProfile=false]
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

/**
 * 공유 상태 디코딩 (v2 fragment #share=... 및 구형 query ?... 모두 안전 복원)
 */
export function decodeShareState(inputString) {
  const raw = String(inputString || "").trim();
  let format = "v2";
  let qs = raw;

  if (raw.startsWith("#share=")) {
    format = "v2";
    qs = raw.slice("#share=".length);
  } else if (raw.startsWith("?")) {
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
    const n = Number(params.get("gpa"));
    if (Number.isFinite(n) && n >= 1 && n <= 9) {
      out.gpa = n;
      containsSensitive = true;
      hasShareData = true;
    }
  }
  if (params.has("pct")) {
    const n = Number(params.get("pct"));
    if (Number.isFinite(n) && n >= 0 && n <= 100) {
      out.pct = n;
      containsSensitive = true;
      hasShareData = true;
    }
  }
  if (params.has("eng")) {
    const n = Number(params.get("eng"));
    if (Number.isFinite(n) && n >= 1 && n <= 9) {
      out.engGrade = Math.round(n);
      containsSensitive = true;
      hasShareData = true;
    }
  }
  if (params.has("rg")) {
    out.region = params.get("rg").slice(0, 30);
    hasShareData = true;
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
    containsSensitive,
    hasShareData,
  };
  return out;
}

/**
 * 상담·참고 요약 마크다운 텍스트 생성
 * - '안정', '상향', '합격선', '합격 가능성이 높아요' 직결 표현 제거 (P0-01)
 * - 5등급 환산 경계 보류, 직접 비교 불가, 학종 참고, 학년도·원문 지표 단위 명시
 */
export function buildSummaryMarkdown({ profile, savedItems, strategyResult, dateStr, includeProfile = true }) {
  const today = dateStr || new Date().toISOString().slice(0, 10);
  const scale = String(profile?.scale || "5");
  const gpa = typeof profile?.gpa === "number" && Number.isFinite(profile.gpa) ? profile.gpa : null;

  let convText = "미입력";
  if (gpa !== null) {
    if (scale === "5") {
      const c = convert5To9Range(gpa);
      convText = `5등급제 ${gpa.toFixed(2)} → 9등급 추정 범위 ${c.low.toFixed(2)}~${c.high.toFixed(2)} (공식 환산 아님 · ${c.modelVersion})`;
    } else {
      const c = convert9To5Range(gpa);
      convText = `9등급제 ${gpa.toFixed(2)} → 5등급 추정 범위 ${c.low.toFixed(2)}~${c.high.toFixed(2)} (공식 환산 아님 · ${c.modelVersion})`;
    }
  }

  const lines = [
    `# 입시코치 공식 입결 탐색 · 참고 요약 (${today})`,
    "",
  ];

  if (includeProfile) {
    lines.push(
      "## 1. 참고 입력 정보 (익명)",
      `- 학년·계열: ${profile?.gradeYear || "미선택"} / ${profile?.track || "이과"}`,
      `- 입력 내신: ${convText}`,
      `- 수능·모고 백분위: 평균 ${Number(profile?.pct ?? 75).toFixed(1)}% (영어 ${profile?.engGrade ?? 3}등급)`,
      ""
    );
  }

  lines.push("## 2. 담아둔 관심 대학·학과 공식 입결 정리");

  if (!savedItems || savedItems.length === 0) {
    lines.push("- 아직 담아둔 대학·학과가 없습니다. 수시·정시 화면에서 [요약에 담기] 버튼을 눌러 추가해 주세요.");
  } else {
    for (const item of savedItems) {
      const tag = `[${item.eval.tierMeta.label}]`;
      const metrics = getRowMetrics(item.row, item.kind);
      const metricSummary =
        metrics.length === 0
          ? `${item.row.year}학년도 컷 미공개`
          : metrics
              .map((m) => `${formatMetricDefinitionTitle(item.row, m)} ${formatMetricValue(m)}`)
              .join(" / ");
      const hakjongCaveat = item.eval.isComprehensive ? " ※학종: 서류·세특 별도 확인 필수(교과 성적 참고)" : "";
      const boundaryCaveat = item.eval.boundaryHold ? " ※5등급 환산 경계: 단일 판정 보류" : "";
      const uncompCaveat = !item.eval.comparable ? " ※직접 비교 불가(대학별 환산기준·조건 미확인)" : "";
      lines.push(
        `- ${tag} ${item.row.univName} ${item.row.dept} (${item.row.region} · ${item.row.admissionName}) — ${metricSummary} | ${item.eval.diffText}${hakjongCaveat}${boundaryCaveat}${uncompCaveat} [출처: ${item.row.source}, 등급 ${item.row.confidenceGrade}]`
      );
    }
  }

  if (strategyResult && Array.isArray(strategyResult.decisions)) {
    lines.push("", "## 3. 전략 참고 진단 (B/C 미검증 기준선 포함)");
    for (const d of strategyResult.decisions) {
      lines.push(`- ${d.title}: ${d.headline} (${d.badgeText})`);
    }
  }

  lines.push("", "---", STANDARD_DISCLAIMER);
  return lines.join("\n");
}
