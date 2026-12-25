/**
 * 상담 요약 카드 무상태 URL 공유 및 텍스트/마크다운 요약 생성 순수 모듈
 * 원칙: 실명·개인정보 저장 금지, "합격 보장 아님, 작년 기준" 고지 필수 포함
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";

export const STANDARD_DISCLAIMER =
  "※ 안내: 본 결과는 대학 입학처가 공개한 작년(과거) 입시결과를 바탕으로 한 참고용 예측입니다. 합격을 보장하지 않으며, 대학별 성적 반영 방법과 모집요강에 따라 실제 결과는 달라질 수 있습니다. 지원 전 반드시 해당 대학 입학처 최신 모집요강을 확인하세요.";

export function encodeShareState(state) {
  const params = new URLSearchParams();
  if (state.scale) params.set("sc", String(state.scale));
  if (state.gradeYear) params.set("gy", state.gradeYear);
  if (state.track) params.set("tr", state.track);
  if (state.gpa != null) params.set("gpa", String(state.gpa));
  if (state.pct != null) params.set("pct", String(state.pct));
  if (state.engGrade != null) params.set("eng", String(state.engGrade));
  if (state.region) params.set("rg", state.region);
  if (Array.isArray(state.savedIds) && state.savedIds.length > 0) {
    params.set("ids", state.savedIds.slice(0, 8).join(","));
  }
  return params.toString();
}

export function decodeShareState(queryString) {
  const clean = String(queryString || "").replace(/^[?#]/, "");
  const params = new URLSearchParams(clean);
  const out = {};
  if (params.has("sc") && ["5", "9"].includes(params.get("sc"))) out.scale = params.get("sc");
  if (params.has("gy")) out.gradeYear = params.get("gy");
  if (params.has("tr") && ["문과", "이과"].includes(params.get("tr"))) out.track = params.get("tr");
  if (params.has("gpa")) {
    const n = Number(params.get("gpa"));
    if (Number.isFinite(n) && n >= 1 && n <= 9) out.gpa = n;
  }
  if (params.has("pct")) {
    const n = Number(params.get("pct"));
    if (Number.isFinite(n) && n >= 0 && n <= 100) out.pct = n;
  }
  if (params.has("eng")) {
    const n = Number(params.get("eng"));
    if (Number.isFinite(n) && n >= 1 && n <= 9) out.engGrade = Math.round(n);
  }
  if (params.has("rg")) out.region = params.get("rg");
  if (params.has("ids")) {
    out.savedIds = params
      .get("ids")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
  }
  return out;
}

export function buildSummaryMarkdown({ profile, savedItems, strategyResult, dateStr }) {
  const today = dateStr || new Date().toISOString().slice(0, 10);
  const scale = String(profile.scale || "5");
  const gpa = Number(profile.gpa || 2.5);
  const convText =
    scale === "5"
      ? `5등급 ${gpa.toFixed(2)} → 9등급 추정 ${convert5To9Range(gpa).low.toFixed(2)}~${convert5To9Range(gpa).high.toFixed(2)}`
      : `9등급 ${gpa.toFixed(2)} → 5등급 추정 ${convert9To5Range(gpa).low.toFixed(2)}~${convert9To5Range(gpa).high.toFixed(2)}`;

  const lines = [
    `# 입시코치 상담 요약 카드 (${today})`,
    "",
    "## 1. 학생 입력 정보 (익명)",
    `- 학년·계열: ${profile.gradeYear || "고2-2"} / ${profile.track || "이과"}`,
    `- 내신 성적: ${convText}`,
    `- 수능·모고 백분위: 평균 ${Number(profile.pct ?? 75).toFixed(1)}% (영어 ${profile.engGrade ?? 3}등급)`,
    "",
    "## 2. 담아둔 관심 대학·학과 판정 결과",
  ];

  if (!savedItems || savedItems.length === 0) {
    lines.push("- 아직 담아둔 대학·학과가 없습니다. 수시·정시 화면에서 [담기] 버튼을 눌러 추가해 주세요.");
  } else {
    for (const item of savedItems) {
      const tag = `[${item.eval.tierMeta.label}]`;
      const hakjongCaveat = item.eval.isComprehensive ? " ※학종: 서류·세특 별도 확인 필수(안정 단정 불가)" : "";
      const cutStr =
        item.kind === "susi"
          ? `작년 ${item.row.year}학년도 기준선 ${item.row.cut70.toFixed(2)}등급 (${item.row.cutLabel || "70%컷"})`
          : `작년 ${item.row.year}학년도 백분위 ${item.row.cut70.toFixed(1)}% (${item.row.cutLabel || "70%컷"})`;
      lines.push(
        `- ${tag} ${item.row.univName} ${item.row.dept} (${item.row.region} · ${item.row.admissionName}) — ${cutStr} / ${item.eval.diffText}${hakjongCaveat} [출처: ${item.row.source}, 등급 ${item.row.confidenceGrade}]`
      );
    }
  }

  if (strategyResult && Array.isArray(strategyResult.decisions)) {
    lines.push("", "## 3. 전략 진단 핵심 요약");
    for (const d of strategyResult.decisions) {
      lines.push(`- ${d.title}: ${d.headline} (${d.badgeText})`);
    }
  }

  lines.push("", "---", STANDARD_DISCLAIMER);
  return lines.join("\n");
}
