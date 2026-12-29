/**
 * 2027학년도 대학 공식 전형 요건 (F01_batch222 · 7,165키 · 136캠퍼스) 순수 런타임·지연 청크 로더 모듈
 *
 * [핵심 원칙]
 * 1. 2027 공식 전형 요건과 2026 과거 입결 행은 절대 자동 연결하지 않는다.
 *    (같은 모집단위에 대해 2027 공식 요건 섹션과 과거 입결 섹션을 독립 표시)
 * 2. 각 전형의 전체 확인(verified_complete: 9/9 항목 verified 또는 not_applicable)과
 *    일부 확인(verified_some: 1개 이상 unknown) 상태를 명확히 구분 표시한다.
 * 3. '전체 확인'은 9개 정형 항목이 채워졌다는 표시일 뿐 모든 예외·최신 공지·지원 적격·합격 보장이 아니다.
 * 4. 각 항목의 비고(특히 필수응시과목 예외 문구), 배점 vs 반영비율 분리,
 *    모집인원 범위/기준, 출처(URL·PDF 쪽·인쇄 쪽·조항) 및 개정 이력을 보존하며 화면 표시는 100% 한국어로 변환한다.
 * 5. 수록되지 않은 캠퍼스/모집단위/미확인 필드는 지어내거나 타 캠퍼스·복수군에서 상속하지 않고 '미확인' 유지.
 */

import { validateDatasetSchema } from "./security.js";
import { canonicalizeDeptName } from "./search.js";
import {
  translateFieldKeyToKorean,
  translateDisplayValue,
  isInternalSlugValue,
} from "./koreanFieldLabels.js";

export const FACT_NAMES_2027 = Object.freeze([
  "eligibility",
  "recommendation",
  "selectionMethod",
  "csatMinimum",
  "quota",
  "reflectedSubjects",
  "requiredExamSubjects",
  "scoreAdjustments",
  "schedule",
]);

export const FACT_LABELS_2027 = Object.freeze({
  eligibility: "지원자격",
  recommendation: "학교장 추천",
  selectionMethod: "전형방법 (배점·비율)",
  csatMinimum: "수능최저학력기준",
  quota: "모집인원 (요강 공고)",
  reflectedSubjects: "반영교과·영역",
  requiredExamSubjects: "필수응시과목·예외",
  scoreAdjustments: "감점·가산점·학폭",
  schedule: "전형 일정",
});

export const CATALOG_STATUS_META = Object.freeze({
  verified_complete: Object.freeze({
    code: "verified_complete",
    badge: "전체 확인",
    shortLabel: "전체 확인 (9/9 항목)",
    tone: "complete",
    caveat:
      "9개 공식 요건 항목에 근거 확인 또는 해당없음이 기재되었습니다. 모든 예외·최신 변경공지·지원 적격·합격 보장을 뜻하지 않으므로 각 항목의 비고와 입학처 최신 공지를 확인하세요.",
  }),
  verified_some: Object.freeze({
    code: "verified_some",
    badge: "일부 확인",
    shortLabel: "일부 확인 (미확인 항목 포함)",
    tone: "partial",
    caveat:
      "9개 공식 요건 항목 중 1개 이상이 미확인 상태입니다. 미확인 항목을 임의로 추정하지 말고 대학 입학처 2027 모집요강 원문을 직접 확인하세요.",
  }),
});

export const FACT_STATUS_META = Object.freeze({
  verified: Object.freeze({ code: "verified", badge: "확인됨", tone: "verified" }),
  not_applicable: Object.freeze({ code: "not_applicable", badge: "해당없음", tone: "na" }),
  unknown: Object.freeze({ code: "unknown", badge: "미확인", tone: "unknown" }),
});

export const NO_AUTO_LINK_POLICY =
  "2027학년도 공식 전형 요건과 2026학년도 등 작년 입결 자료는 자동 연결하지 않고 각각 따로 보여드립니다.";

export function makeOfficialKeyString(keyObj) {
  if (!keyObj) return "";
  return [
    keyObj.campusId || "",
    keyObj.majorId || "",
    keyObj.trackId || "",
    String(keyObj.admissionYear || 2027),
    keyObj.season || "",
    keyObj.group || "",
  ].join("|");
}

function formatInlineValue(val, depth = 0) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "boolean" || typeof val === "number" || typeof val === "string") {
    return translateDisplayValue(val);
  }
  if (depth >= 4) return "세부 기준 원문 확인";
  if (Array.isArray(val)) {
    const parts = val
      .map((item) => formatInlineValue(item, depth + 1))
      .filter(Boolean);
    return parts.join(", ");
  }
  if (typeof val === "object") {
    if (val.event) {
      const s = translateDisplayValue(val.start || "");
      const e = translateDisplayValue(val.end || "");
      const range = e ? `${s} ~ ${e}` : s;
      return `${translateDisplayValue(val.event)}${range ? ` (${range})` : ""}`;
    }
    if (val.name && (val.weightsPct || val.points)) {
      const parts = [translateDisplayValue(val.name)];
      if (val.multiple != null) parts.push(`${val.multiple}배수`);
      if (val.weightsPct && typeof val.weightsPct === "object") {
        parts.push(
          "반영비율 " +
            Object.entries(val.weightsPct)
              .map(([rk, rv]) => `${translateFieldKeyToKorean(rk)} ${rv}%`)
              .join(" + ")
        );
      }
      if (val.points && typeof val.points === "object") {
        parts.push(
          "배점 " +
            Object.entries(val.points)
              .map(([rk, rv]) => `${translateFieldKeyToKorean(rk)} ${rv}점`)
              .join(" + ")
        );
      }
      if (val.maxPoints != null) parts.push(`총점 ${val.maxPoints}점`);
      return parts.join(" · ");
    }
    const entries = Object.entries(val)
      .filter(([ik, iv]) => iv !== null && iv !== undefined && iv !== "" && !isInternalSlugValue(ik, iv) && ik !== "timezone")
      .map(([ik, iv]) => {
        const koK = translateFieldKeyToKorean(ik);
        const koV = formatInlineValue(iv, depth + 1);
        if (!koV) return "";
        return `${koK}: ${koV}`;
      })
      .filter(Boolean);
    return entries.join(" · ");
  }
  return translateDisplayValue(val);
}

function formatKeyValuePair(k, v) {
  if (v === null || v === undefined || v === "") return null;
  if (k === "timezone" || isInternalSlugValue(k, v)) return null;
  const label = translateFieldKeyToKorean(k);
  if (!label) return null;

  if (typeof v === "boolean" || typeof v === "number" || typeof v === "string") {
    const valStr = translateDisplayValue(v);
    return valStr ? `${label}: ${valStr}` : null;
  }
  if (Array.isArray(v)) {
    if (v.length === 0) return null;
    const primitives = v.every((x) => typeof x === "string" || typeof x === "number" || typeof x === "boolean");
    if (primitives) {
      const joined = v.map((x) => translateDisplayValue(x)).filter(Boolean).join(", ");
      return joined ? `${label}: ${joined}` : null;
    }
    const joined = v.map((item) => formatInlineValue(item, 1)).filter(Boolean).join(" / ");
    return joined ? `${label}: ${joined}` : null;
  }
  if (typeof v === "object") {
    const inner = formatInlineValue(v, 1);
    return inner ? `${label}: ${inner}` : null;
  }
  return `${label}: ${translateDisplayValue(v)}`;
}

function extractSourcePageHint(sources) {
  if (!Array.isArray(sources) || sources.length === 0) return "";
  const pages = [];
  for (const s of sources) {
    const p = s?.locator?.pdfPage ?? s?.loc?.pdfPage;
    if (p != null && String(p).trim() !== "") {
      const ps = String(p).trim();
      if (!pages.includes(ps)) pages.push(ps);
    }
  }
  return pages.length > 0 ? `PDF ${pages.join("·")}쪽` : "";
}

function stripInternalQuotaMemo(text) {
  if (typeof text !== "string" || !text) return "";
  return text
    .replace(/[^.]*?(?:count는|count를)[^.]*?(?:쓰지\s*말\s*것|배정된\s*인원이\s*아닙니다)[^.]*\.?\s*/g, "")
    .replace(/[^.]*?복제해\s*합산하지\s*말\s*것[^.]*\.?\s*/g, "")
    .replace(/[^.]*?좌석\s*합계로\s*쓰지\s*말\s*것[^.]*\.?\s*/g, "")
    .replace(/[^.]*?실제\s*모집인원으로\s*쓰지\s*말\s*것[^.]*\.?\s*/g, "")
    .replace(/[^.]*?최종\s*모집인원으로\s*쓰지\s*말\s*것[^.]*\.?\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeDomainListForPlainSentence(domains) {
  const arr = Array.isArray(domains) ? domains : [];
  const notes = [];
  const cleaned = arr
    .map((d) => {
      const s = String(d || "").trim();
      if (!s) return "";
      const m = s.match(/^([^(]+)\(([^)]+)\)$/);
      if (m) {
        notes.push(`${m[1].trim()}: ${m[2].trim()}`);
        return m[1].trim();
      }
      return s;
    })
    .filter(Boolean);
  return { text: cleaned.join("·"), notes };
}

function formatThroughPlain(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  return s.endsWith("까지") ? s : `${s}까지`;
}

function formatReflectedSubjectsObject(v, pageHint) {
  if (!v || typeof v !== "object") return [];
  const handled = new Set();
  const mainParts = [];
  const detailLines = [];
  const domainNotes = [];

  // 1) 반영 교과군 + 잘 본 N과목
  const rawDomains = Array.isArray(v.domains)
    ? v.domains
    : Array.isArray(v.subjectGroups)
      ? v.subjectGroups
      : Array.isArray(v.subjects)
        ? v.subjects
        : null;
  if (v.domains) handled.add("domains");
  if (v.subjectGroups) handled.add("subjectGroups");
  if (v.subjects) handled.add("subjects");

  const topCount = v.topOverall ?? v.bestCount ?? v.courseCount ?? null;
  if ("topOverall" in v) handled.add("topOverall");
  if ("bestCount" in v) handled.add("bestCount");
  if ("courseCount" in v) handled.add("courseCount");

  if (rawDomains && rawDomains.length > 0) {
    const domInfo = normalizeDomainListForPlainSentence(rawDomains);
    domainNotes.push(...domInfo.notes);
    if (typeof topCount === "number" && Number.isFinite(topCount)) {
      mainParts.push(`${domInfo.text} 중 잘 본 ${topCount}과목`);
    } else if (typeof v.courseScope === "string" && v.courseScope.trim()) {
      handled.add("courseScope");
      mainParts.push(`${domInfo.text} (${translateDisplayValue(v.courseScope)})`);
    } else {
      mainParts.push(`${domInfo.text} 교과 반영`);
    }
  } else if (typeof topCount === "number" && Number.isFinite(topCount)) {
    mainParts.push(`잘 본 ${topCount}과목`);
  }

  // 2) 반영 학기
  const rawThrough = v.through || v.gradesThrough || v.termRange || v.appliesThroughTerm || "";
  if ("through" in v) handled.add("through");
  if ("gradesThrough" in v) handled.add("gradesThrough");
  if ("termRange" in v) handled.add("termRange");
  if ("appliesThroughTerm" in v) handled.add("appliesThroughTerm");
  if (rawThrough && typeof rawThrough === "string") {
    mainParts.push(formatThroughPlain(translateDisplayValue(rawThrough)));
  }

  // 3) 학년별 비중
  if ("noYearWeighting" in v || "noYearWeights" in v) {
    const noWt = v.noYearWeighting ?? v.noYearWeights;
    handled.add("noYearWeighting");
    handled.add("noYearWeights");
    if (noWt === true) mainParts.push("학년별 비중 없음");
    else if (noWt === false) mainParts.push("학년별 비중 적용");
  }

  // 4) 이수단위 가중
  if ("courseUnitsWeighted" in v || "creditsWeighted" in v || "creditWeighted" in v) {
    const cw = v.courseUnitsWeighted ?? v.creditsWeighted ?? v.creditWeighted;
    handled.add("courseUnitsWeighted");
    handled.add("creditsWeighted");
    handled.add("creditWeighted");
    if (cw === true) mainParts.push("이수단위 가중 반영");
    else if (cw === false) mainParts.push("이수단위 미반영");
  }

  // 5) 석차등급 한정 / 진로선택
  if ("rankedCoursesOnly" in v) {
    handled.add("rankedCoursesOnly");
    if (v.rankedCoursesOnly === true) detailLines.push("석차등급 산출 과목만 반영");
  }
  if ("careerAchievementUsed" in v) {
    handled.add("careerAchievementUsed");
    if (v.careerAchievementUsed === false) detailLines.push("진로선택 성취도 미반영");
    else if (v.careerAchievementUsed === true) detailLines.push("진로선택 성취도 반영");
  }
  if (typeof v.careerElectiveCount === "number") {
    handled.add("careerElectiveCount");
    detailLines.push(`진로선택 ${v.careerElectiveCount}과목 반영`);
  }
  if (typeof v.minimumCredits === "number" || typeof v.minCredits === "number") {
    const mc = v.minimumCredits ?? v.minCredits;
    handled.add("minimumCredits");
    handled.add("minCredits");
    detailLines.push(`최소 이수단위 ${mc}단위`);
  }
  if (domainNotes.length > 0) {
    detailLines.push(`교과 포함 기준: ${domainNotes.join(", ")}`);
  }

  // 6) 중첩 구조(학생부 / schoolRecord / 수능 / 실기 / 서류평가 / 비고)
  const knownNested = ["학생부", "학생부 교과", "schoolRecord", "수능", "실기", "서류평가", "비고", "note", "notes"];
  for (const nk of knownNested) {
    if (!(nk in v)) continue;
    handled.add(nk);
    const nv = v[nk];
    if (nv === null || nv === undefined || nv === "") continue;
    if (nk === "비고" || nk === "note" || nk === "notes") {
      const cleanedNote = stripInternalQuotaMemo(translateDisplayValue(nv));
      if (cleanedNote) detailLines.push(`참고: ${cleanedNote}`);
    } else if (typeof nv === "string") {
      detailLines.push(`${translateFieldKeyToKorean(nk)}: ${translateDisplayValue(nv)}`);
    } else if (Array.isArray(nv)) {
      const joined = nv.map((x) => formatInlineValue(x, 1)).filter(Boolean).join(", ");
      if (joined) detailLines.push(`${translateFieldKeyToKorean(nk)}: ${joined}`);
    } else if (typeof nv === "object") {
      if (nk === "학생부" || nk === "학생부 교과" || nk === "schoolRecord") {
        const subLines = formatReflectedSubjectsObject(nv, pageHint);
        for (const sl of subLines) {
          if (!detailLines.includes(sl)) detailLines.push(sl);
        }
      } else {
        const inline = formatInlineValue(nv, 1);
        if (inline) detailLines.push(`${translateFieldKeyToKorean(nk)}: ${inline}`);
      }
    }
  }

  // 7) 처리되지 않은 복잡한 구조/미인식 항목은 어색한 기계 번역 대신 '요강 원문 확인'과 쪽수를 표시
  const remainingKeys = Object.keys(v).filter(
    (k) => !handled.has(k) && v[k] !== null && v[k] !== undefined && v[k] !== "" && !isInternalSlugValue(k, v[k])
  );

  const lines = [];
  if (mainParts.length > 0) {
    lines.push(mainParts.join(", "));
  }
  for (const dl of detailLines) {
    if (!lines.includes(dl)) lines.push(dl);
  }
  if (remainingKeys.length > 0) {
    const pageSuffix = pageHint ? ` (${pageHint})` : "";
    lines.push(`세부 반영 기준: 요강 원문 확인${pageSuffix}`);
  }
  if (lines.length === 0) {
    const pageSuffix = pageHint ? ` (${pageHint})` : "";
    lines.push(`요강 원문 확인${pageSuffix}`);
  }
  return lines;
}

/**
 * F01 정형 Fact 값을 손실 없이 사람이 읽기 쉬운 요약 줄 배열로 포맷팅
 * - points와 weightsPct를 절대 혼동하지 않고 분리 표시
 * - note(특히 requiredExamSubjects 예외 문구)는 항상 함께 표시
 */
export function formatFactSummaryLines(factName, fact) {
  const pageHint = extractSourcePageHint(fact?.sources);
  if (!fact) return ["요강 원문 확인"];
  if (fact.status === "unknown") {
    const pageSuffix = pageHint ? ` (${pageHint})` : "";
    const lines = [`요강 원문 확인${pageSuffix}`];
    if (fact.note) {
      const cleaned = stripInternalQuotaMemo(translateDisplayValue(fact.note));
      if (cleaned) lines.push(`비고: ${cleaned}`);
    }
    return lines;
  }
  if (fact.status === "not_applicable") {
    const cleaned = fact.note ? stripInternalQuotaMemo(translateDisplayValue(fact.note)) : "";
    const lines = [cleaned ? `해당없음 — ${cleaned}` : "해당없음 (요강 근거 확인됨)"];
    return lines;
  }

  const v = fact.value;
  const lines = [];

  if (v === null || v === undefined) {
    if (fact.note) {
      const cleaned = stripInternalQuotaMemo(translateDisplayValue(fact.note));
      if (cleaned) lines.push(cleaned);
    }
    const pageSuffix = pageHint ? ` (${pageHint})` : "";
    return lines.length > 0 ? lines : [`요강 원문 확인${pageSuffix}`];
  }

  if (typeof v !== "object") {
    lines.push(translateDisplayValue(v));
  } else if (factName === "reflectedSubjects") {
    lines.push(...formatReflectedSubjectsObject(v, pageHint));
  } else if (factName === "quota") {
    const parts = [];
    const basisStr = String(v.countBasis || "");
    const isPool = /통합/.test(basisStr) || Boolean(v.seriesPool) || Boolean(v.sharedPool);
    if (typeof v.count === "number") {
      if (v.countIsMaximum) {
        parts.push(`이 전형 모집 상한 최대 ${v.count}명`);
      } else if (isPool && /계열/.test(basisStr)) {
        parts.push(`계열 통합 선발 ${v.count}명 (학과별 배정 미지정)`);
      } else {
        parts.push(`이 전형 모집인원 ${v.count}명`);
      }
    }
    if (v.scope) parts.push(translateDisplayValue(v.scope));
    if (v.stage) parts.push(translateDisplayValue(v.stage));
    if (v.category) parts.push(`계열: ${translateDisplayValue(v.category)}`);
    if (v.admissionsCampus || v.officialCampus || v.officialAdmissionCampus) {
      parts.push(`캠퍼스: ${translateDisplayValue(v.admissionsCampus || v.officialCampus || v.officialAdmissionCampus)}`);
    }
    if (v.instructionCampus) parts.push(`수업 캠퍼스: ${translateDisplayValue(v.instructionCampus)}`);
    if (parts.length > 0) lines.push(parts.join(" · "));

    if (typeof v.admissionQuota === "number") {
      lines.push(`참고 — 학과 전체 입학정원: ${v.admissionQuota}명`);
    }
    if (typeof v.guideBaselineCount === "number" && v.guideBaselineCount !== v.count) {
      lines.push(`최초 요강 기준 인원: ${v.guideBaselineCount}명`);
    }
    for (const [ok, ov] of Object.entries(v)) {
      if (
        [
          "count",
          "countIsMaximum",
          "admissionQuota",
          "guideBaselineCount",
          "scope",
          "stage",
          "category",
          "admissionsCampus",
          "officialCampus",
          "officialAdmissionCampus",
          "instructionCampus",
        ].includes(ok)
      ) {
        continue;
      }
      if (ok === "note" && typeof ov === "string") {
        const cleaned = stripInternalQuotaMemo(translateDisplayValue(ov));
        if (cleaned) lines.push(`비고: ${cleaned}`);
        continue;
      }
      const formatted = formatKeyValuePair(ok, ov);
      if (formatted) lines.push(formatted);
    }
  } else if (factName === "selectionMethod" && Array.isArray(v.stages)) {
    for (const st of v.stages) {
      const segs = [translateDisplayValue(st.name || "전형 단계")];
      if (st.multiple != null) segs.push(`${st.multiple}배수`);
      if (st.weightsPct && typeof st.weightsPct === "object") {
        segs.push(
          "반영비율: " +
            Object.entries(st.weightsPct)
              .map(([wk, wv]) => {
                const koK = translateFieldKeyToKorean(wk);
                if (Array.isArray(wv) && wv.length === 2) return `${koK} ${wv[0]}~${wv[1]}%`;
                if (wv && typeof wv === "object") return `${koK} (${formatInlineValue(wv, 1)})`;
                return `${koK} ${wv}%`;
              })
              .join(" + ")
        );
      }
      if (st.points && typeof st.points === "object") {
        segs.push(
          "배점: " +
            Object.entries(st.points)
              .map(([pk, pv]) => {
                const koK = translateFieldKeyToKorean(pk);
                if (Array.isArray(pv) && pv.length === 2) return `${koK} ${pv[0]}~${pv[1]}점`;
                if (pv && typeof pv === "object") return `${koK} (${formatInlineValue(pv, 1)})`;
                return `${koK} ${pv}점`;
              })
              .join(" + ")
        );
      }
      if (st.maxPoints != null) {
        segs.push(
          typeof st.maxPoints === "object"
            ? `만점: ${formatInlineValue(st.maxPoints, 1)}`
            : `만점 ${st.maxPoints}점`
        );
      }
      if (st.basePoints != null) {
        segs.push(
          typeof st.basePoints === "object"
            ? `기본점수: ${formatInlineValue(st.basePoints, 1)}`
            : `기본점수 ${st.basePoints}점`
        );
      }
      if (st.effectivePoints != null) {
        segs.push(
          typeof st.effectivePoints === "object"
            ? `실질반영: ${formatInlineValue(st.effectivePoints, 1)}`
            : `실질반영 ${st.effectivePoints}점`
        );
      }
      lines.push(segs.join(" · "));
    }
    for (const [ok, ov] of Object.entries(v)) {
      if (ok === "stages") continue;
      const formatted = formatKeyValuePair(ok, ov);
      if (formatted) lines.push(formatted);
    }
  } else if (factName === "schedule" && Array.isArray(v.events)) {
    const tzLabel = v.timezone ? ` (${translateDisplayValue(v.timezone)})` : "";
    for (const ev of v.events) {
      const startStr = translateDisplayValue(ev.start || "");
      const endStr = translateDisplayValue(ev.end || "");
      const range = endStr ? `${startStr} ~ ${endStr}` : startStr;
      lines.push(`${translateDisplayValue(ev.event || "일정")}: ${range}${ev.note ? ` — ${translateDisplayValue(ev.note)}` : ""}`);
    }
    if (tzLabel && lines.length > 0) lines[0] = `${lines[0]}${tzLabel}`;
    for (const [ok, ov] of Object.entries(v)) {
      if (ok === "events" || ok === "timezone") continue;
      const formatted = formatKeyValuePair(ok, ov);
      if (formatted) lines.push(formatted);
    }
  } else if (factName === "recommendation") {
    const isReq =
      v.required === true ||
      v.principalRecommendationRequired === true ||
      v.schoolHeadRecommendationRequired === true;
    const maxRec = v.maxPerSchool ?? v.maximumPerHighSchool ?? null;
    const limit =
      maxRec != null
        ? `고교별 최대 ${maxRec}명`
        : v.perSchoolLimit != null
          ? `고교별 ${v.perSchoolLimit}`
          : v.capPerSchool != null
            ? `고교별 ${v.capPerSchool}`
            : v.limitType === "unlimited"
              ? "고교별 추천 인원 제한 없음"
              : "";
    if (isReq) {
      lines.push(`학교장(기관) 추천 필요${limit ? ` (${limit})` : ""}`);
    }
    for (const [ok, ov] of Object.entries(v)) {
      if (["required", "principalRecommendationRequired", "schoolHeadRecommendationRequired", "maxPerSchool", "maximumPerHighSchool", "perSchoolLimit", "capPerSchool", "limitType"].includes(ok)) continue;
      const formatted = formatKeyValuePair(ok, ov);
      if (formatted) lines.push(formatted);
    }
  } else {
    for (const [ok, ov] of Object.entries(v)) {
      const formatted = formatKeyValuePair(ok, ov);
      if (formatted) lines.push(formatted);
    }
  }

  if (fact.note) {
    const cleanedNote = stripInternalQuotaMemo(translateDisplayValue(fact.note));
    if (cleanedNote) lines.push(`※ 비고·예외: ${cleanedNote}`);
  }
  const pageSuffix = pageHint ? ` (${pageHint})` : "";
  return lines.length > 0 ? lines : [`요강 원문 확인${pageSuffix}`];
}

export function detectRequiresRecommendation(facts) {
  const rec = facts?.recommendation;
  if (rec && rec.status === "verified" && rec.value && typeof rec.value === "object") {
    const v = rec.value;
    if (
      v.required === true ||
      v.principalRecommendationRequired === true ||
      v.schoolHeadRecommendationRequired === true
    ) {
      return true;
    }
    if (v.required === false) return false;
    return true;
  }
  const elig = facts?.eligibility;
  if (elig && elig.status === "verified" && elig.value && typeof elig.value === "object") {
    if (elig.value.principalRecommendationRequired === true) return true;
  }
  return false;
}

export function extractRecommendationLimit(facts) {
  const v = facts?.recommendation?.value;
  if (!v || typeof v !== "object") return "";
  const maxRec = v.maxPerSchool ?? v.maximumPerHighSchool ?? null;
  if (maxRec != null) return `고교별 최대 ${maxRec}명`;
  if (v.perSchoolLimit != null) return `고교별 ${v.perSchoolLimit}`;
  if (v.capPerSchool != null) return `고교별 ${v.capPerSchool}`;
  if (v.limitType === "unlimited") return "고교별 추천 인원 제한 없음";
  if (typeof v.limit === "string") return v.limit;
  return "";
}

export function formatSourceLocator(locator) {
  if (!locator || typeof locator !== "object") return "";
  const parts = [];
  if (locator.pdfPage != null) parts.push(`원문 ${locator.pdfPage}쪽`);
  if (locator.printedPage != null && String(locator.printedPage).trim() !== "") {
    parts.push(`인쇄 ${locator.printedPage}쪽`);
  }
  if (locator.section) parts.push(translateDisplayValue(String(locator.section)));
  if (locator.table) parts.push(`표: ${translateDisplayValue(String(locator.table))}`);
  if (locator.row) parts.push(`행: ${translateDisplayValue(String(locator.row))}`);
  return parts.join(" · ");
}

/**
 * 압축 청크 레코드 1건을 손실 없이 완전한 2027 공식 전형 요건 객체로 복원한다.
 * - autoLinkedToPastRow: false / linkedPastRowId: null 불변 보장
 */
export function hydrateOfficial2027Record(record, factNames, factPool, sourcesById, amendmentsByKey = null) {
  const [campusId, majorId, trackId, admissionYear, season, group] = record.k;
  const key = { campusId, majorId, trackId, admissionYear, season, group };
  const keyString = makeOfficialKeyString(key);

  const facts = {};
  let verifiedCount = 0;
  let notApplicableCount = 0;
  let unknownCount = 0;
  const unknownFields = [];
  const primarySourcesMap = new Map();

  for (let i = 0; i < factNames.length; i++) {
    const fn = factNames[i];
    const cf = factPool[record.f[i]];
    const status = cf?.s || "unknown";
    if (status === "verified") verifiedCount += 1;
    else if (status === "not_applicable") notApplicableCount += 1;
    else {
      unknownCount += 1;
      unknownFields.push(fn);
    }

    const sources = Array.isArray(cf?.src)
      ? cf.src.map((sr) => {
          const base = sourcesById?.[sr.sid] || { id: sr.sid, publisher: "", title: "", officialUrl: "" };
          if (base.id && !primarySourcesMap.has(base.id)) {
            primarySourcesMap.set(base.id, { ...base, locator: sr.loc || {} });
          }
          return {
            sourceId: base.id || sr.sid,
            publisher: base.publisher || "",
            title: base.title || "",
            officialUrl: base.officialUrl || "",
            documentKind: base.documentKind || "",
            admissionYear: base.admissionYear || 2027,
            verifiedAt: base.verifiedAt || "",
            locator: sr.loc || {},
            locatorText: formatSourceLocator(sr.loc),
          };
        })
      : [];

    const hydratedFact = {
      name: fn,
      label: FACT_LABELS_2027[fn] || fn,
      status,
      statusMeta: FACT_STATUS_META[status] || FACT_STATUS_META.unknown,
      value: cf && "v" in cf ? cf.v : null,
      note: cf?.n || "",
      sources,
    };
    hydratedFact.summaryLines = formatFactSummaryLines(fn, hydratedFact);
    facts[fn] = hydratedFact;
  }

  const catalogStatus = unknownCount === 0 ? "verified_complete" : "verified_some";
  const requiresRecommendation = detectRequiresRecommendation(facts);
  const recommendationLimit = extractRecommendationLimit(facts);
  const amendments = amendmentsByKey?.get?.(keyString) || [];
  const primarySource = primarySourcesMap.values().next().value || null;

  return {
    key,
    keyString,
    status: record.st || "final",
    institutionType: record.it || "four_year",
    catalogStatus,
    catalogStatusMeta: CATALOG_STATUS_META[catalogStatus],
    isComplete: catalogStatus === "verified_complete",
    factCounts: {
      total: factNames.length,
      verified: verifiedCount,
      notApplicable: notApplicableCount,
      unknown: unknownCount,
    },
    unknownFields,
    facts,
    requiresRecommendation,
    recommendationLimit,
    primarySource,
    sourcesList: Array.from(primarySourcesMap.values()),
    amendments,
    // 명시적 자동 연결 금지 불변식: 2027 공식 전형 ID는 2026 입결 행 ID와 자동 연결하지 않음
    autoLinkedToPastRow: false,
    linkedPastRowId: null,
  };
}

/**
 * 청크 JSON을 복원해 dataRef._official2027ByMajor Map에 병합한다.
 */
export function ingestOfficial2027Chunk(chunkPayload, manifest, targetByMajorMap) {
  const sourcesById = manifest?.sources || {};
  const factNames = chunkPayload.factNames || FACT_NAMES_2027;
  const factPool = chunkPayload.factPool || [];

  const amendmentsByKey = new Map();
  for (const am of chunkPayload.amendments || []) {
    const ks = makeOfficialKeyString(am.key);
    if (!amendmentsByKey.has(ks)) amendmentsByKey.set(ks, []);
    amendmentsByKey.get(ks).push(am);
  }

  const hydratedItems = [];
  for (let i = 0; i < chunkPayload.records.length; i++) {
    const item = hydrateOfficial2027Record(
      chunkPayload.records[i],
      factNames,
      factPool,
      sourcesById,
      amendmentsByKey
    );
    hydratedItems.push(item);
    const mid = item.key.majorId;
    if (!targetByMajorMap.has(mid)) targetByMajorMap.set(mid, []);
    const list = targetByMajorMap.get(mid);
    if (!list.some((x) => x.keyString === item.keyString)) {
      list.push(item);
    }
  }
  return hydratedItems;
}

const SEASON_ORDER = { susi: 0, jeongsi: 1 };
const GROUP_ORDER = { susi: 0, 가: 1, 나: 2, 다: 3, 정시: 4 };

function sortOfficial2027Items(items) {
  return items.slice().sort((a, b) => {
    const sa = SEASON_ORDER[a.key.season] ?? 9;
    const sb = SEASON_ORDER[b.key.season] ?? 9;
    if (sa !== sb) return sa - sb;
    if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
    const ga = GROUP_ORDER[a.key.group] ?? 9;
    const gb = GROUP_ORDER[b.key.group] ?? 9;
    if (ga !== gb) return ga - gb;
    return String(a.key.trackId || "").localeCompare(String(b.key.trackId || ""), "ko");
  });
}

/**
 * 특정 모집단위(majorId = "campusId||dept")의 2027 공식 전형 요건 조회
 * - 정확히 일치하는 majorId만 조회하며, 다른 캠퍼스나 2026 행에서 상속·자동 연결하지 않는다.
 */
function normalizeDeptFor2027Match(name) {
  return canonicalizeDeptName(name)
    .replace(/\(야\)/g, "(야간)")
    .replace(/\(주\)/g, "(주간)");
}

export function getOfficial2027ForMajor(majorId, data) {
  const manifest = data?.officialRequirements2027 || null;
  const indexData = data?.officialRequirements2027Index || null;
  const byMajor = data?._official2027ByMajor instanceof Map ? data._official2027ByMajor : null;
  const campusId = typeof majorId === "string" && majorId.includes("||") ? majorId.split("||")[0] : "";
  const rawDept = typeof majorId === "string" && majorId.includes("||") ? majorId.split("||").slice(1).join("||") : "";
  const canonDept = normalizeDeptFor2027Match(rawDept);

  let loadedItems = byMajor?.get?.(majorId) || null;
  if ((!loadedItems || loadedItems.length === 0) && byMajor && campusId && canonDept) {
    const merged = [];
    const seenKeys = new Set();
    const prefix = `${campusId}||`;
    for (const [k, list] of byMajor.entries()) {
      if (!k.startsWith(prefix)) continue;
      if (normalizeDeptFor2027Match(k.slice(prefix.length)) !== canonDept) continue;
      for (const it of list || []) {
        if (!seenKeys.has(it.keyString)) {
          seenKeys.add(it.keyString);
          merged.push(it);
        }
      }
    }
    if (merged.length > 0) loadedItems = merged;
  }
  if (loadedItems && loadedItems.length > 0) {
    const sorted = sortOfficial2027Items(loadedItems);
    const completeCount = sorted.filter((x) => x.isComplete).length;
    const partialCount = sorted.length - completeCount;
    const susiCount = sorted.filter((x) => x.key.season === "susi").length;
    const jeongsiCount = sorted.length - susiCount;
    return {
      status: "loaded",
      majorId,
      campusId,
      items: sorted,
      totalCount: sorted.length,
      completeCount,
      partialCount,
      susiCount,
      jeongsiCount,
      noAutoLinkNotice: NO_AUTO_LINK_POLICY,
    };
  }

  // 아직 청크 미적재 상태인지 인덱스에서 확인
  let indexMatch = null;
  if (indexData && Array.isArray(indexData.majors)) {
    indexMatch =
      indexData.majors.find((m) => m[0] === campusId && m[1] === rawDept) ||
      (canonDept
        ? indexData.majors.find((m) => m[0] === campusId && normalizeDeptFor2027Match(m[1]) === canonDept)
        : null) ||
      null;
  }

  const chunkFile = manifest?.campusToChunk?.[campusId] || null;
  const loadedChunks = data?._official2027LoadedChunks instanceof Set ? data._official2027LoadedChunks : null;
  const chunkAlreadyLoaded = Boolean(chunkFile && loadedChunks?.has(chunkFile));

  if (indexMatch && !chunkAlreadyLoaded) {
    const tracks = indexMatch[4] || [];
    return {
      status: "chunk_pending",
      majorId,
      campusId,
      chunkFile,
      items: [],
      indexTracks: tracks.map((t) => ({
        trackId: t[0],
        season: t[1],
        group: t[2],
        catalogStatus: t[3],
        isComplete: t[3] === "verified_complete",
      })),
      totalCount: tracks.length,
      completeCount: indexMatch[2] || 0,
      partialCount: indexMatch[3] || 0,
      susiCount: tracks.filter((t) => t[1] === "susi").length,
      jeongsiCount: tracks.filter((t) => t[1] === "jeongsi").length,
      noAutoLinkNotice: NO_AUTO_LINK_POLICY,
    };
  }

  return {
    status: "not_covered",
    majorId,
    campusId,
    items: [],
    totalCount: 0,
    completeCount: 0,
    partialCount: 0,
    susiCount: 0,
    jeongsiCount: 0,
    noAutoLinkNotice: NO_AUTO_LINK_POLICY,
  };
}

/**
 * 2027 공식 전형 요건 캠퍼스별 온디맨드 청크 로더
 * - 상세 화면 진입 시 해당 campusId가 속한 1개 청크만 검증·적재한다.
 */
export function createOfficial2027Loader(dataRef, fetchJson, statusRef = null) {
  if (!(dataRef._official2027ByMajor instanceof Map)) {
    dataRef._official2027ByMajor = new Map();
  }
  if (!(dataRef._official2027LoadedChunks instanceof Set)) {
    dataRef._official2027LoadedChunks = new Set();
  }
  const inFlight = new Map();

  async function ensureChunkFile(chunkFile) {
    const manifest = dataRef.officialRequirements2027;
    if (!manifest || !chunkFile) return false;
    if (dataRef._official2027LoadedChunks.has(chunkFile)) return true;
    if (inFlight.has(chunkFile)) return inFlight.get(chunkFile);

    const p = (async () => {
      const payload = await fetchJson(chunkFile);
      const check = validateDatasetSchema("officialRequirements2027Chunk", payload);
      if (!check.valid) {
        throw new Error(`2027 공식 요건 청크 스키마 오류(${chunkFile}): ${check.error}`);
      }
      ingestOfficial2027Chunk(payload, manifest, dataRef._official2027ByMajor);
      dataRef._official2027LoadedChunks.add(chunkFile);
      if (statusRef) {
        statusRef.official2027Chunks = {
          status: "ready",
          loadedChunks: dataRef._official2027LoadedChunks.size,
          totalChunks: manifest.chunks?.length || 0,
          error: null,
        };
      }
      return true;
    })()
      .catch((err) => {
        if (statusRef) {
          statusRef.official2027Chunks = {
            status: "error",
            loadedChunks: dataRef._official2027LoadedChunks.size,
            totalChunks: manifest?.chunks?.length || 0,
            error: err?.message || String(err),
          };
        }
        throw err;
      })
      .finally(() => {
        inFlight.delete(chunkFile);
      });

    inFlight.set(chunkFile, p);
    return p;
  }

  async function ensureCampus(campusId) {
    const chunkFile = dataRef.officialRequirements2027?.campusToChunk?.[campusId];
    if (!chunkFile) return false;
    return ensureChunkFile(chunkFile);
  }

  async function ensureAll() {
    const chunks = dataRef.officialRequirements2027?.chunks || [];
    const settled = await Promise.allSettled(chunks.map((c) => ensureChunkFile(c.file)));
    const failed = settled.filter((s) => s.status === "rejected");
    if (failed.length > 0) {
      throw new Error(`2027 공식 요건 청크 ${failed.length}개 적재 실패`);
    }
    return true;
  }

  function isCampusReady(campusId) {
    const chunkFile = dataRef.officialRequirements2027?.campusToChunk?.[campusId];
    if (!chunkFile) return true;
    return dataRef._official2027LoadedChunks.has(chunkFile);
  }

  return {
    ensureChunkFile,
    ensureCampus,
    ensureAll,
    isCampusReady,
  };
}
