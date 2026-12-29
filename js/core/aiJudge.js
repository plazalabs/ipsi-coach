/**
 * 입시코치 AI 판단 순수 코어 모듈 (계산 계층 / 해석 계층 / 가드레일 / 내보내기 분리)
 *
 * [설계 원칙]
 * 1. 계산(computeAdmissionMetrics)은 100% 결정론적 코드가 2027 공식 요강(officialRequirements2027)과
 *    과거 입결(susi/jeongsi cutoffs)에서 직접 꺼내 수행한다. 없는 숫자를 지어내지 않는다.
 * 2. 2027 공식 전형 요건과 2026(및 과거) 입결 행은 절대 자동 연결하지 않고 각각 분리 보관한다.
 * 3. formulaVerified !== true(또는 evaluator comparable !== true)인 행은 컷 차이(cutDiff: null)를
 *    산출하지 않고 '직접 비교 불가'로 차단한다.
 * 4. 해석(generateJudgment)은 규칙 기반 해석 엔진(defaultRuleProvider)을 기본으로 하되,
 *    나중에 Gemini API 프록시(createGeminiProxyProvider)로 교체할 수 있도록 인터페이스를 분리한다.
 * 5. enforceJudgmentGuardrails는 어떤 해석 엔진(규칙 기반 또는 외부 LLM 프록시)이 붙더라도
 *    formulaVerified === false 행에 대해 비교 불가 차단을 절대 뚫지 못하도록 강제한다.
 */

import { convert5To9Range, COHORT_SCALE_GUIDE } from "./converter.js";
import {
  evaluateSusi,
  evaluateJeongsi,
  getRowMetrics,
  formatMetricValue,
  formatMetricDefinitionTitle,
  formatInversionSummary,
  getDataYearMeta,
  STAT_KIND_LABELS,
} from "./evaluator.js";
import {
  getOfficial2027ForMajor,
  NO_AUTO_LINK_POLICY,
} from "./officialRequirements2027.js";
import {
  canonicalizeDeptName,
  getEligibilityInfo,
} from "./search.js";
import { formatUnivCampusLabel } from "./bottomup.js";
import { getKstDateParts } from "./calendar.js";

export const AI_JUDGE_VERSION = "ai-judge-v1";
export const RULE_ENGINE_ID = "rule-based-v1";

const FORBIDDEN_VERDICT_RE =
  /(합격\s*확실|합격\s*보장|합격\s*예측|무조건\s*합격|●\s*안정|\[안정\]|합격선|합격\s*가능성|합격\s*확률(?!\s*아님|\s*이나|\s*을\s*보장)|합격이?\s*유력|안정\s*지원|적정\s*지원|상향\s*지원|소신\s*지원|안정권|적정권|적정\s*수준|안정\s*수준|상향\s*수준|안정으로\s*볼|여유가\s*있|유리합니다|유리해\s*보|적극\s*추천|추천합니다|추천드립|지원을\s*추천|2027\s*(?:학년도)?\s*(?:예상\s*|예측\s*|합격\s*)?컷|올해\s*(?:예상\s*)?컷|도전해\s*볼\s*만|도전할\s*만|노려\s*볼\s*만|노려볼\s*만|지원해\s*볼\s*만|승산이?\s*있)/g;

const FORBIDDEN_LINE_PATTERNS = [
  /합격\s*확실|합격\s*보장|합격\s*예측|무조건\s*합격|합격선|합격이?\s*유력/,
  /합격\s*가능성/,
  /합격\s*확률(?!\s*아님|\s*이나|\s*을\s*보장)/,
  /●\s*안정|\[안정\]|안정\s*지원|적정\s*지원|상향\s*지원|소신\s*지원|안정권|적정권|적정\s*수준|안정\s*수준|상향\s*수준|안정으로\s*볼/,
  /여유가\s*있|유리합니다|유리해\s*보|충분히\s*유리/,
  /적극\s*추천|추천합니다|추천드립|지원을\s*추천|추천할\s*만/,
  /2027\s*(?:학년도)?\s*(?:예상\s*|예측\s*|합격\s*)?컷|올해\s*(?:예상\s*)?컷/,
  /도전해\s*볼\s*만|도전할\s*만|노려\s*볼\s*만|노려볼\s*만|지원해\s*볼\s*만|해\s*볼\s*만합니다|승산이?\s*있/,
];

function isForbiddenJudgmentLine(line) {
  const s = String(line || "");
  if (!s) return false;
  return FORBIDDEN_LINE_PATTERNS.some((re) => re.test(s));
}
const POSITIVE_TIER_CODES = new Set(["above", "near", "below_near", "below", "safe", "fit", "reach"]);

function round2(v) {
  return Math.round(v * 100) / 100;
}

function parseOptionalGrade(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  if (r < 1 || r > 9) return null;
  return r;
}

function sanitizeStudentInput(raw = {}) {
  const rawScale =
    raw.scale === null || raw.scale === undefined || raw.scale === "" ? null : String(raw.scale).trim();
  const scale = rawScale === "5" || rawScale === "9" ? rawScale : null;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const rawGpa = raw.gpa === null || raw.gpa === undefined || raw.gpa === "" ? null : Number(raw.gpa);
  const gpa =
    rawGpa !== null && Number.isFinite(rawGpa) && rawGpa >= 1.0 && rawGpa <= maxGpa ? round2(rawGpa) : null;

  const rawPct = raw.pct === null || raw.pct === undefined || raw.pct === "" ? null : Number(raw.pct);
  const pct =
    rawPct !== null && Number.isFinite(rawPct) && rawPct >= 0 && rawPct <= 100 ? Math.round(rawPct * 10) / 10 : null;

  const cg = raw.csatGrades && typeof raw.csatGrades === "object" ? raw.csatGrades : {};
  const eng = parseOptionalGrade(cg.eng ?? raw.engGrade);
  const csatGrades = {
    kor: parseOptionalGrade(cg.kor),
    math: parseOptionalGrade(cg.math),
    eng,
    inq1: parseOptionalGrade(cg.inq1),
    inq2: parseOptionalGrade(cg.inq2),
    hist: parseOptionalGrade(cg.hist),
  };

  return {
    scale,
    gpa,
    gpa9Estimate: gpa !== null && scale === "5" ? convert5To9Range(gpa) : null,
    needsScaleChoice: gpa !== null && scale === null,
    pct,
    engGrade: eng,
    csatGrades,
  };
}

function normalizeAreaName(token) {
  const s = String(token || "").replace(/\s+/g, "");
  if (!s) return null;
  if (s.includes("국어")) return "kor";
  if (s.includes("수학")) return "math";
  if (s.includes("영어")) return "eng";
  if (s.includes("탐구") || s.includes("사회") || s.includes("과학")) return "inq";
  if (s.includes("한국사")) return "hist";
  return null;
}

const AREA_KO = Object.freeze({
  kor: "국어",
  math: "수학",
  eng: "영어",
  inq: "탐구",
  hist: "한국사",
});

// (가) 수능최저 계산에 직접 사용하는 항목 허용 목록
export const CSAT_CALCULATION_KEYS = new Set([
  // 영역 목록
  "areas",
  "eligibleDomains",
  "scoringAreas",
  "availableAreas",
  "eligiblePool",
  "eligibleAreas",
  "domains",
  "pool",
  "allRequiredGradeSumAreas",
  "choiceDomains",
  "fixedDomains",
  // 선택 영역 수
  "chooseCount",
  "pick",
  "bestCount",
  "areaCount",
  "numberCounted",
  "selectAreas",
  "requiredAreaCount",
  "bestAreaCount",
  "requiredBestAreas",
  "requiredCount",
  "bestDomains",
  "bestDomainsIncludingRequired",
  "selectCount",
  // 등급 합 / 각 영역 상한
  "maxGradeSum",
  "maxSum",
  "gradeSumMax",
  "sumGradesMax",
  "sumAtMost",
  "requiredTop2SumMax",
  "requiredTop3SumMax",
  "sumGradeMax",
  "eachMaxGrade",
  "maxGradeEach",
  "maxGradePerIncludedArea",
  "atLeastOneAreaMaxGrade",
  "maxGrade",
  "gradeMax",
  // 필수 포함 / 최소 1개 포함 / 최대 1개 포함 / 복합 OR 조건
  "mustIncludeArea",
  "mustIncludeAreas",
  "requiredInSum",
  "requiredInCount",
  "mustCountAreas",
  "requiredWithinCount",
  "requiredIncludedAreas",
  "mandatoryAmongSelected",
  "requiredDomains",
  "inquiryRequiredInSum",
  "scienceInquiryMustBeAmongThree",
  "requiredAtLeastOneOf",
  "atMostOneOfAreas",
  "anyOf",
  // 영어 / 한국사 별도 기준 및 영어 환산
  "englishGradeMax",
  "englishGradeConversion",
  "englishNote",
  "englishCountsAsGradeOne",
  "koreanHistoryMaxGrade",
  "koreanHistoryGradeMax",
  "historyMaxGrade",
  "koreanHistorySeparateCutoff",
  "koreanHistoryGradeCutoff",
  // 탐구 과목 수 / 산정 방식
  "inquiryCountApplied",
  "inquiryCount",
  "inquiryScoredCount",
  "inquiryGradeAverageSubjectCount",
  "inquiryChooseBestCount",
  "inquiryAppliedCount",
  "inquiryTopSubjectCount",
  "inquirySubjectsCount",
  "inquirySubjectCount",
  "inquirySubjectCountIfSelected",
  "inquirySubjectsIfUsed",
  "scienceInquiryScoredCount",
  "inquiryAverageFloor",
  "truncateDecimals",
  "inquiryGradesCountIndividually",
  "inquirySubjectsCannotCountAsSeparateAreas",
  "inquiryAggregation",
  "inquiryRule",
  "inquiryScoring",
  "inquirySelection",
  "inquiry",
  "scienceInquiry",
  "scienceInquiryAggregation",
  // 표준 문장 패턴 (엄격 검증)
  "standard",
  // 수학·탐구 선택과목별 등급 조정 규칙 (자동 계산 불가 시 명시적 manual_check 처리)
  "mathematicsRule",
  "inquiryAdjustmentRule",
  // 적용 여부
  "applicable",
]);

// (나) 등급 합/각 등급 판정 수치와 무관하다고 확인한 메타·미반영·안내 항목 허용 목록
export const CSAT_NON_AFFECTING_KEYS = new Set([
  "year",
  "kind",
  "type",
  "required",
  "note",
  "koreanHistoryNotCounted",
  "koreanHistoryRequired",
  "koreanHistoryScored",
  "koreanHistoryGradeUsedInThreshold",
  "koreanHistoryAttendanceRequired",
  "koreanHistoryTreatment",
  "koreanHistorySeparateFromSum",
  "koreanHistoryRole",
  "koreanHistorySitRequired",
  "historyIncluded",
  "koreanHistoryReflected",
  "secondForeignLanguageSubstitution",
  "secondForeignLanguageOrClassicalChineseSubstitution",
  "secondForeignNotApplied",
  "excludedSubjects",
  "excludedInquiryAlternates",
  "excludedInquiryOptions",
  "disallowedSubstitutions",
  "inquiryAreas",
  "inquiryChoiceAreas",
  "inquiryOptions",
  "inquiryAllowedTypes",
  "inquiryTypes",
  "inquiryArea",
  "inquiryAreaChoices",
  "allowedInquiryCombinations",
  "mathOptions",
  "mathChoices",
  "mathSelectionRestricted",
  "mathematicsAllowedIfCounted",
  "requiredMathChoices",
  "noPrescribedMathOrInquiryElective",
  "koreanChooseOne",
  "mathChooseOne",
  "missingRequiredAreaGrade",
  "mathGradeBoost",
]);

export const ALLOWED_CSAT_KEYS = new Set([
  ...CSAT_CALCULATION_KEYS,
  ...CSAT_NON_AFFECTING_KEYS,
]);

const ALLOWED_INQUIRY_OBJ_KEYS = new Set([
  "allowed",
  "count",
  "aggregate",
  "aggregation",
  "rounding",
  "excluded",
  "restriction",
  "eligibleStreams",
  "selectedSubjectCount",
  "subjectsRequiredIfCounted",
  "singleSubjectNotCounted",
  "requiredAttendanceCount",
]);

function extractSingleCsatSpec(v, inherited = null) {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    return { ok: false, reason: "수능최저 구조가 객체 형식이 아니어 자동 계산 불가" };
  }

  const keys = Object.keys(v);
  if (keys.length === 0) {
    return { ok: false, reason: "수능최저 항목이 비어 있어 자동 계산 불가" };
  }

  // 1) 허용목록 외 항목이 하나라도 있으면 즉시 manual_check
  const unknownKeys = keys.filter((k) => !ALLOWED_CSAT_KEYS.has(k));
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      reason: `허용목록 외 항목(${unknownKeys.join(", ")}) 포함 — 요강 직접 확인 필요`,
    };
  }

  // 2) applicable === false (해당없음 명시)
  if (v.applicable === false) {
    const onlyAppNote = keys.every((k) => k === "applicable" || k === "note");
    if (onlyAppNote) {
      return { ok: true, notApplicable: true, note: v.note || "수능최저학력기준 미적용" };
    }
    return { ok: false, reason: "applicable=false와 복합 항목이 혼재되어 직접 확인 필요" };
  }
  if (v.applicable !== undefined && v.applicable !== true) {
    return { ok: false, reason: "applicable 값 형식 미지원" };
  }

  // 3) 메타/미반영 플래그 안전성 검증 및 선택과목별 등급 조정 규칙 처리
  if (v.required === false) return { ok: false, reason: "required=false 예외 조건 직접 확인 필요" };
  if (v.koreanHistoryNotCounted === false) return { ok: false, reason: "한국사 합산 예외(koreanHistoryNotCounted=false) 직접 확인 필요" };
  if (v.koreanHistorySeparateFromSum === false) return { ok: false, reason: "한국사 합산 예외(koreanHistorySeparateFromSum=false) 직접 확인 필요" };
  if (v.koreanHistoryScored === true) return { ok: false, reason: "한국사 합산 반영(koreanHistoryScored=true) 직접 확인 필요" };
  if (v.koreanHistoryGradeUsedInThreshold === true) return { ok: false, reason: "한국사 최저 합산(koreanHistoryGradeUsedInThreshold=true) 직접 확인 필요" };
  if (v.historyIncluded === true) return { ok: false, reason: "한국사 포함(historyIncluded=true) 직접 확인 필요" };
  if (v.koreanHistoryReflected === true) return { ok: false, reason: "한국사 반영(koreanHistoryReflected=true) 직접 확인 필요" };
  if (v.secondForeignLanguageSubstitution === true) return { ok: false, reason: "제2외국어·한문 탐구 대체 허용 — 직접 확인 필요" };
  if (v.secondForeignLanguageOrClassicalChineseSubstitution === true) return { ok: false, reason: "제2외국어·한문 대체 허용 — 직접 확인 필요" };
  if (v.secondForeignNotApplied === false) return { ok: false, reason: "제2외국어·한문 반영 예외 — 직접 확인 필요" };
  if (v.mathGradeBoost === true) return { ok: false, reason: "수학 선택과목 등급 상향(mathGradeBoost=true) — 직접 확인 필요" };
  if (v.mathSelectionRestricted === true) return { ok: false, reason: "수학 선택과목 제한(mathSelectionRestricted=true) — 직접 확인 필요" };
  if (v.mathematicsRule !== undefined && v.mathematicsRule !== null) {
    return { ok: false, reason: "수학 선택과목별 등급 조정(mathematicsRule) 자동 계산 불가 — 요강 직접 확인 필요" };
  }
  if (v.inquiryAdjustmentRule !== undefined && v.inquiryAdjustmentRule !== null) {
    return { ok: false, reason: "탐구 계열별 등급 조정(inquiryAdjustmentRule) 자동 계산 불가 — 요강 직접 확인 필요" };
  }

  if (v.koreanHistorySeparateCutoff !== undefined && v.koreanHistorySeparateCutoff !== null && typeof v.koreanHistorySeparateCutoff !== "number") {
    return { ok: false, reason: "한국사 별도 기준 형식 미지원" };
  }
  if (v.koreanHistoryGradeCutoff !== undefined && v.koreanHistoryGradeCutoff !== null && typeof v.koreanHistoryGradeCutoff !== "number") {
    return { ok: false, reason: "한국사 등급 기준 형식 미지원" };
  }

  // 4) inquiry / scienceInquiry 하위 객체 허용목록 검증
  for (const subKey of ["inquiry", "scienceInquiry"]) {
    const sub = v[subKey];
    if (sub && typeof sub === "object" && !Array.isArray(sub)) {
      const badSub = Object.keys(sub).filter((sk) => !ALLOWED_INQUIRY_OBJ_KEYS.has(sk));
      if (badSub.length > 0) {
        return {
          ok: false,
          reason: `${subKey} 하위 미지원 항목(${badSub.join(", ")}) 포함 — 요강 직접 확인 필요`,
        };
      }
    }
  }

  // 5) 별도 한국사/영어 기준
  let koreanHistoryMaxGrade =
    v.koreanHistoryMaxGrade ??
    v.koreanHistoryGradeMax ??
    v.historyMaxGrade ??
    (typeof v.koreanHistorySeparateCutoff === "number" ? v.koreanHistorySeparateCutoff : null) ??
    (typeof v.koreanHistoryGradeCutoff === "number" ? v.koreanHistoryGradeCutoff : null) ??
    null;

  let englishGradeMax = typeof v.englishGradeMax === "number" ? v.englishGradeMax : null;

  // 6) anyOf 복합 OR 분기 처리 (각 분기도 동일 허용목록 통과 필수)
  if (v.anyOf !== undefined) {
    if (!Array.isArray(v.anyOf) || v.anyOf.length === 0) {
      return { ok: false, reason: "anyOf 분기 목록이 비어 있어 직접 확인 필요" };
    }
    const inheritedCtx = {
      inquiryRule: v.inquiryRule ?? inherited?.inquiryRule,
      inquiryAggregation: v.inquiryAggregation ?? inherited?.inquiryAggregation,
      inquiryScoring: v.inquiryScoring ?? inherited?.inquiryScoring,
      inquirySelection: v.inquirySelection ?? inherited?.inquirySelection,
      inquiryCount:
        v.inquiryCountApplied ??
        v.inquiryCount ??
        v.inquiryScoredCount ??
        inherited?.inquiryCount ??
        null,
      inquiryGradesCountIndividually:
        v.inquiryGradesCountIndividually ?? inherited?.inquiryGradesCountIndividually ?? false,
    };
    const branches = [];
    for (let i = 0; i < v.anyOf.length; i++) {
      const bRes = extractSingleCsatSpec(v.anyOf[i], inheritedCtx);
      if (!bRes.ok || bRes.notApplicable || bRes.isAnyOf) {
        return {
          ok: false,
          reason: `anyOf 분기 ${i + 1} 자동 계산 불가: ${bRes.reason || "복합 구조"}`,
        };
      }
      branches.push(bRes.spec);
    }
    return {
      ok: true,
      isAnyOf: true,
      spec: {
        isAnyOf: true,
        branches,
        englishGradeMax,
        koreanHistoryMaxGrade,
        caveats: Array.from(new Set(branches.flatMap((b) => b.caveats || []))),
      },
    };
  }

  // 7) 선택 영역 수(pickCount) 추출
  let pickCount =
    v.chooseCount ??
    v.pick ??
    v.bestCount ??
    v.areaCount ??
    v.numberCounted ??
    v.selectAreas ??
    v.requiredAreaCount ??
    v.bestAreaCount ??
    v.requiredBestAreas ??
    v.requiredCount ??
    v.bestDomains ??
    v.bestDomainsIncludingRequired ??
    v.selectCount ??
    (v.requiredTop2SumMax != null ? 2 : null) ??
    (v.requiredTop3SumMax != null ? 3 : null) ??
    (v.atLeastOneAreaMaxGrade != null ? 1 : null) ??
    (Array.isArray(v.allRequiredGradeSumAreas) && v.allRequiredGradeSumAreas.length > 0
      ? v.allRequiredGradeSumAreas.length
      : null);

  // 8) 등급 합 상한(maxSum) 및 각 영역 상한(eachMaxGrade) 추출
  let maxSum =
    v.maxGradeSum ??
    v.maxSum ??
    v.gradeSumMax ??
    v.sumGradesMax ??
    v.sumAtMost ??
    v.requiredTop2SumMax ??
    v.requiredTop3SumMax ??
    v.sumGradeMax ??
    null;

  let eachMaxGrade =
    v.eachMaxGrade ??
    v.maxGradeEach ??
    v.maxGradePerIncludedArea ??
    v.atLeastOneAreaMaxGrade ??
    null;

  if (eachMaxGrade == null && (v.maxGrade != null || v.gradeMax != null)) {
    const mg = v.maxGrade ?? v.gradeMax;
    if (pickCount === 1 && typeof mg === "number" && Number.isFinite(mg)) {
      eachMaxGrade = mg;
    } else {
      return { ok: false, reason: "maxGrade/gradeMax와 복수 영역 조합 해석 불확실 — 직접 확인 필요" };
    }
  }

  // 9) standard 문자열 패턴 엄격 검증 (서강대 등 명시 패턴만 허용)
  if (v.standard !== undefined) {
    if (typeof v.standard !== "string") {
      return { ok: false, reason: "standard 항목이 문자열이 아니어 직접 확인 필요" };
    }
    const m = v.standard.match(/(\d+)\s*개\s*영역\s*등급\s*합\s*(\d+)\s*이내/);
    if (!m) {
      return { ok: false, reason: "standard 문장에서 등급 합 기준을 정확히 추출할 수 없어 직접 확인 필요" };
    }
    if (pickCount == null) pickCount = Number(m[1]);
    if (maxSum == null) maxSum = Number(m[2]);
    if (koreanHistoryMaxGrade == null) {
      const hm = v.standard.match(/한국사\s*(\d+)\s*등급\s*이내/);
      if (hm) koreanHistoryMaxGrade = Number(hm[1]);
    }
    if (englishGradeMax == null) {
      const em = v.standard.match(/영어\s*(\d+)\s*등급\s*이내/);
      if (em) englishGradeMax = Number(em[1]);
    }
  }

  // 핵심 가드: 영어/한국사만 읽히고 영역 합/각 영역 상한을 못 읽었으면 절대 충족 불가 -> manual_check!
  const hasMainRule =
    typeof pickCount === "number" &&
    Number.isFinite(pickCount) &&
    pickCount > 0 &&
    ((typeof maxSum === "number" && Number.isFinite(maxSum)) ||
      (typeof eachMaxGrade === "number" && Number.isFinite(eachMaxGrade)));

  if (!hasMainRule) {
    return {
      ok: false,
      reason: "영역 등급 합 또는 각 영역 등급 기준 미확인(영어·한국사 단독 판정 금지) — 요강 직접 확인 필요",
    };
  }

  // 10) 반영 가능 영역 집합(eligibleAreas) 추출
  const rawAreaLists = [
    v.areas,
    v.eligibleDomains,
    v.scoringAreas,
    v.availableAreas,
    v.eligiblePool,
    v.eligibleAreas,
    v.domains,
    v.pool,
    v.allRequiredGradeSumAreas,
    v.fixedDomains,
    v.requiredDomains,
    v.choiceDomains,
  ].filter(Array.isArray);

  const eligibleSet = new Set();
  const rawAreaTokens = [];
  for (const list of rawAreaLists) {
    for (const a of list) {
      rawAreaTokens.push(String(a));
      const k = normalizeAreaName(a);
      if (k && k !== "hist") eligibleSet.add(k);
    }
  }
  if (eligibleSet.size === 0 && typeof v.standard === "string") {
    if (v.standard.includes("국어")) eligibleSet.add("kor");
    if (v.standard.includes("수학")) eligibleSet.add("math");
    if (v.standard.includes("영어")) eligibleSet.add("eng");
    if (v.standard.includes("탐구")) eligibleSet.add("inq");
  }
  if (eligibleSet.size === 0) {
    return { ok: false, reason: "반영 영역 목록 미확인 — 요강 직접 확인 필요" };
  }

  // 11) 필수 포함 영역(mustInclude) 추출
  const mustIncludeSet = new Set();
  if (typeof v.mustIncludeArea === "string") {
    const k = normalizeAreaName(v.mustIncludeArea);
    if (k) mustIncludeSet.add(k);
  }
  for (const arr of [
    v.mustIncludeAreas,
    v.requiredInSum,
    v.requiredInCount,
    v.mustCountAreas,
    v.requiredWithinCount,
    v.requiredIncludedAreas,
    v.mandatoryAmongSelected,
    v.requiredDomains,
    v.allRequiredGradeSumAreas,
    v.fixedDomains,
  ]) {
    if (Array.isArray(arr)) {
      for (const a of arr) {
        const k = normalizeAreaName(a);
        if (k && k !== "hist") mustIncludeSet.add(k);
      }
    }
  }
  if (v.inquiryRequiredInSum === true || v.scienceInquiryMustBeAmongThree === true) {
    mustIncludeSet.add("inq");
  }

  const atLeastOneOf = [];
  if (Array.isArray(v.requiredAtLeastOneOf)) {
    for (const a of v.requiredAtLeastOneOf) {
      const k = normalizeAreaName(a);
      if (k && !atLeastOneOf.includes(k)) atLeastOneOf.push(k);
    }
  }

  const atMostOneOf = [];
  if (v.atMostOneOfAreas !== undefined) {
    if (!Array.isArray(v.atMostOneOfAreas) || v.atMostOneOfAreas.length < 2) {
      return { ok: false, reason: "atMostOneOfAreas 형식 미지원 — 요강 직접 확인 필요" };
    }
    for (const rawItem of v.atMostOneOfAreas) {
      const s = String(rawItem || "").replace(/\s+/g, "");
      if (s.includes("사회탐구") || s.includes("과학탐구") || s.includes("직업탐구")) {
        return {
          ok: false,
          reason: `atMostOneOfAreas(${v.atMostOneOfAreas.join("·")})에 탐구 계열(사회/과학) 구분 필요 — 요강 직접 확인 필요`,
        };
      }
      const k = normalizeAreaName(s);
      if (!k || k === "hist") {
        return { ok: false, reason: `atMostOneOfAreas(${rawItem}) 영역 해석 불가 — 요강 직접 확인 필요` };
      }
      if (!atMostOneOf.includes(k)) atMostOneOf.push(k);
    }
  }

  // 12) 탐구 반영 과목 수 및 산정 방식 엄격 추출 (추측 금지!)
  let inquiryCount =
    v.inquiryCountApplied ??
    v.inquiryCount ??
    v.inquiryScoredCount ??
    v.inquiryGradeAverageSubjectCount ??
    v.inquiryChooseBestCount ??
    v.inquiryAppliedCount ??
    v.inquiryTopSubjectCount ??
    v.inquirySubjectsCount ??
    v.inquirySubjectCount ??
    v.inquirySubjectCountIfSelected ??
    v.inquirySubjectsIfUsed ??
    v.scienceInquiryScoredCount ??
    v.inquiry?.count ??
    v.inquiry?.selectedSubjectCount ??
    v.inquiry?.subjectsRequiredIfCounted ??
    v.scienceInquiry?.count ??
    inherited?.inquiryCount ??
    null;

  const aggParts = [
    typeof v.inquiryAggregation === "string" ? v.inquiryAggregation : "",
    typeof v.inquiryRule === "string" ? v.inquiryRule : "",
    typeof v.inquiryScoring === "string" ? v.inquiryScoring : "",
    typeof v.inquirySelection === "string" ? v.inquirySelection : "",
    typeof v.scienceInquiryAggregation === "string" ? v.scienceInquiryAggregation : "",
    typeof v.inquiry === "string" ? v.inquiry : "",
    typeof v.inquiry?.aggregate === "string" ? v.inquiry.aggregate : "",
    typeof v.inquiry?.aggregation === "string" ? v.inquiry.aggregation : "",
    typeof v.inquiry?.rounding === "string" ? v.inquiry.rounding : "",
    typeof v.scienceInquiry?.aggregate === "string" ? v.scienceInquiry.aggregate : "",
    typeof inherited?.inquiryRule === "string" ? inherited.inquiryRule : "",
    typeof inherited?.inquiryAggregation === "string" ? inherited.inquiryAggregation : "",
    typeof inherited?.inquiryScoring === "string" ? inherited.inquiryScoring : "",
    typeof inherited?.inquirySelection === "string" ? inherited.inquirySelection : "",
    ...rawAreaTokens,
  ].filter(Boolean);
  const aggText = aggParts.join(" ");

  let inquiryMode = null;
  if (eligibleSet.has("inq")) {
    // 비표준·특수 탐구 조건 즉시 차단
    if (/두\s*과목\s*모두\s*\d+\s*등급|우수한\s*등급/.test(aggText)) {
      return { ok: false, reason: `특수 탐구 조건(${aggText.slice(0, 40)}) 자동 계산 미지원 — 요강 직접 확인 필요` };
    }

    const isIndividual =
      v.inquiryGradesCountIndividually === true ||
      inherited?.inquiryGradesCountIndividually === true ||
      /개별\s*과목|평균\s*아님|평균하지\s*않음/.test(aggText) ||
      (rawAreaTokens.some((t) => t.includes("탐구1")) && rawAreaTokens.some((t) => t.includes("탐구2")));

    if (isIndividual) {
      inquiryMode = "individual";
    } else {
      if (inquiryCount == null) {
        if (/2\s*과목\s*평균|두\s*과목\s*평균|두\s*과목\s*등급\s*평균|average|산술평균/i.test(aggText)) {
          inquiryCount = 2;
        } else if (/(상위\s*1|1\s*개?\s*과목|우수\s*1\s*과목|최상위\s*1|best)/i.test(aggText)) {
          inquiryCount = 1;
        }
      }

      if (inquiryCount === 1) {
        inquiryMode = "best1";
      } else if (inquiryCount === 2) {
        const hasNoTruncate =
          v.truncateDecimals === false ||
          v.inquiryAverageFloor === false ||
          /미절사|절사\s*없음|절사·반올림\s*없음|반올림·절사\s*없음|버림\s*없음|소수점\s*이하\s*포함|소수\s*유지/.test(aggText);
        const hasFloor =
          !hasNoTruncate &&
          (v.inquiryAverageFloor === true ||
            v.truncateDecimals === true ||
            /절사|버림|trunc/i.test(aggText));
        const hasRound = !hasNoTruncate && /반올림|round/i.test(aggText);
        const hasAvgCue =
          v.inquiryGradeAverageSubjectCount === 2 ||
          v.inquiryAverageFloor != null ||
          v.truncateDecimals != null ||
          /평균|average|mean|산술평균/i.test(aggText);

        if (!hasAvgCue) {
          return {
            ok: false,
            reason: "탐구 2과목 산정 방식(평균/절사/개별) 미명시 — 추측 금지(직접 확인 필요)",
          };
        }
        if (hasFloor) inquiryMode = "avg2_floor";
        else if (hasRound) inquiryMode = "avg2_round";
        else inquiryMode = "avg2_exact";
      } else {
        return {
          ok: false,
          reason: "탐구 반영 과목 수 및 평균 방식 미명시 — 추측 금지(직접 확인 필요)",
        };
      }
    }
  }

  // 13) 영어 환산 검증
  let englishConversion = null;
  if (v.englishGradeConversion !== undefined) {
    if (v.englishGradeConversion && typeof v.englishGradeConversion === "object" && !Array.isArray(v.englishGradeConversion)) {
      englishConversion = v.englishGradeConversion;
    } else {
      return { ok: false, reason: "englishGradeConversion 형식 미지원" };
    }
  } else if (v.englishCountsAsGradeOne !== undefined) {
    if (Array.isArray(v.englishCountsAsGradeOne) && v.englishCountsAsGradeOne.every((n) => typeof n === "number")) {
      englishConversion = {};
      for (const n of v.englishCountsAsGradeOne) englishConversion[String(n)] = 1;
    } else {
      return { ok: false, reason: "englishCountsAsGradeOne 형식 미지원" };
    }
  } else if (v.englishNote !== undefined) {
    if (typeof v.englishNote === "string" && /영어\s*1[·,]2등급을\s*1등급/.test(v.englishNote)) {
      englishConversion = { "2": 1 };
    } else {
      return { ok: false, reason: `englishNote(${String(v.englishNote)}) 자동 환산 미지원` };
    }
  }

  const caveats = [];
  const mathOptArr = v.mathOptions || v.mathChoices || v.mathematicsAllowedIfCounted || v.requiredMathChoices || v.mathChooseOne;
  if (Array.isArray(mathOptArr) && mathOptArr.length > 0 && !mathOptArr.some((m) => String(m).includes("확률"))) {
    caveats.push(`수학 지정 선택과목(${mathOptArr.join("·")}) 조건을 별도로 확인하세요.`);
  }
  const inqOnlySci =
    (Array.isArray(v.inquiryAreas) && v.inquiryAreas.length === 1 && String(v.inquiryAreas[0]).includes("과학")) ||
    (Array.isArray(v.inquiryOptions) && v.inquiryOptions.length === 1 && String(v.inquiryOptions[0]).includes("과학")) ||
    (Array.isArray(v.inquiryChoiceAreas) && v.inquiryChoiceAreas.length === 1 && String(v.inquiryChoiceAreas[0]).includes("과학")) ||
    (typeof v.inquiryArea === "string" && v.inquiryArea.includes("과학") && !v.inquiryArea.includes("사회")) ||
    (Array.isArray(v.inquiry?.allowed) && v.inquiry.allowed.length === 1 && String(v.inquiry.allowed[0]).includes("과학")) ||
    Boolean(v.scienceInquiry) ||
    (rawAreaTokens.some((x) => x.includes("과학탐구")) && !rawAreaTokens.some((x) => x.includes("사회")));
  if (inqOnlySci) {
    caveats.push("과학탐구 지정 조건이 포함되어 있어 응시 과목 계열을 별도로 확인하세요.");
  }

  return {
    ok: true,
    isAnyOf: false,
    spec: {
      pickCount,
      maxSum: typeof maxSum === "number" && Number.isFinite(maxSum) ? maxSum : null,
      eachMaxGrade: typeof eachMaxGrade === "number" && Number.isFinite(eachMaxGrade) ? eachMaxGrade : null,
      eligibleAreas: Array.from(eligibleSet),
      mustInclude: Array.from(mustIncludeSet),
      atLeastOneOf,
      atMostOneOf,
      inquiryCount,
      inquiryMode,
      inquiryCannotSplit: v.inquirySubjectsCannotCountAsSeparateAreas === true,
      inquiryRequiredAttendance:
        typeof v.inquiry?.requiredAttendanceCount === "number" ? v.inquiry.requiredAttendanceCount : null,
      englishGradeMax,
      englishConversion,
      koreanHistoryMaxGrade,
      caveats,
    },
  };
}

function getAllCombinations(arr, k) {
  const result = [];
  function backtrack(start, chosen) {
    if (chosen.length === k) {
      result.push(chosen.slice());
      return;
    }
    for (let i = start; i < arr.length; i++) {
      chosen.push(arr[i]);
      backtrack(i + 1, chosen);
      chosen.pop();
    }
  }
  backtrack(0, []);
  return result;
}

function formatBranchSummary(spec) {
  const parts = [];
  const areaNames = spec.eligibleAreas.map((a) => AREA_KO[a] || a).join("·");
  if (spec.pickCount != null && spec.maxSum != null && spec.eachMaxGrade != null) {
    parts.push(`${areaNames} 중 ${spec.pickCount}개 영역 합 ${spec.maxSum} 이내(각 ${spec.eachMaxGrade}등급 이내)`);
  } else if (spec.pickCount != null && spec.maxSum != null) {
    parts.push(`${areaNames} 중 ${spec.pickCount}개 영역 합 ${spec.maxSum} 이내`);
  } else if (spec.pickCount != null && spec.eachMaxGrade != null) {
    parts.push(`${areaNames} 중 ${spec.pickCount}개 영역 각 ${spec.eachMaxGrade}등급 이내`);
  }
  if (spec.mustInclude.length > 0) {
    parts.push(`필수 포함: ${spec.mustInclude.map((a) => AREA_KO[a] || a).join("·")}`);
  }
  if (spec.atLeastOneOf.length > 0) {
    parts.push(`${spec.atLeastOneOf.map((a) => AREA_KO[a] || a).join("·")} 중 최소 1개 포함`);
  }
  if (spec.atMostOneOf?.length > 1) {
    parts.push(`${spec.atMostOneOf.map((a) => AREA_KO[a] || a).join("·")} 중 최대 1개 포함`);
  }
  return parts.join(" / ");
}

function evaluateSingleBranchGrades(spec, g) {
  const candidates = [];
  const missingInputs = [];

  for (const area of spec.eligibleAreas) {
    if (area === "kor" && g.kor !== null) {
      candidates.push({ area: "kor", label: "국어", grade: g.kor });
    } else if (area === "math" && g.math !== null) {
      candidates.push({ area: "math", label: "수학", grade: g.math });
    } else if (area === "eng" && g.eng !== null) {
      const conv = spec.englishConversion?.[String(g.eng)];
      const effEng = typeof conv === "number" ? conv : g.eng;
      candidates.push({
        area: "eng",
        label: effEng !== g.eng ? `영어(${g.eng}→${effEng}환산)` : "영어",
        grade: effEng,
      });
    } else if (area === "inq") {
      if (spec.inquiryMode === "individual") {
        if (g.inq1 !== null) candidates.push({ area: "inq", label: "탐구1", grade: g.inq1 });
        if (g.inq2 !== null) candidates.push({ area: "inq", label: "탐구2", grade: g.inq2 });
      } else if (
        spec.inquiryMode === "avg2_floor" ||
        spec.inquiryMode === "avg2_round" ||
        spec.inquiryMode === "avg2_exact"
      ) {
        if (g.inq1 !== null && g.inq2 !== null) {
          const rawAvg = (g.inq1 + g.inq2) / 2;
          const aggGrade =
            spec.inquiryMode === "avg2_floor"
              ? Math.floor(rawAvg)
              : spec.inquiryMode === "avg2_round"
                ? Math.round(rawAvg)
                : round2(rawAvg);
          candidates.push({ area: "inq", label: "탐구(2과목)", grade: aggGrade });
        } else if (g.inq1 !== null || g.inq2 !== null) {
          missingInputs.push("탐구 2과목 모두(2과목 평균 기준)");
        }
      } else if (spec.inquiryMode === "best1") {
        const inqVals = [g.inq1, g.inq2].filter((x) => x !== null);
        if (inqVals.length > 0) {
          candidates.push({ area: "inq", label: "탐구(상위1)", grade: Math.min(...inqVals) });
        }
      }
    }
  }

  for (const reqArea of spec.mustInclude) {
    if (!candidates.some((c) => c.area === reqArea)) {
      missingInputs.push(`${AREA_KO[reqArea] || reqArea}(필수 포함 영역)`);
    }
  }
  if (spec.atLeastOneOf.length > 0 && !candidates.some((c) => spec.atLeastOneOf.includes(c.area))) {
    missingInputs.push(`${spec.atLeastOneOf.map((a) => AREA_KO[a] || a).join(" 또는 ")}(필수 영역)`);
  }

  const combos = getAllCombinations(candidates, spec.pickCount).filter((combo) => {
    for (const reqArea of spec.mustInclude) {
      if (!combo.some((c) => c.area === reqArea)) return false;
    }
    if (spec.atLeastOneOf.length > 0) {
      if (!combo.some((c) => spec.atLeastOneOf.includes(c.area))) return false;
    }
    if (spec.atMostOneOf && spec.atMostOneOf.length > 1) {
      const overlap = combo.filter((c) => spec.atMostOneOf.includes(c.area)).length;
      if (overlap > 1) return false;
    }
    if (spec.inquiryCannotSplit) {
      const inqCountInCombo = combo.filter((c) => c.area === "inq").length;
      if (inqCountInCombo > 1) return false;
    }
    return true;
  });

  if (combos.length === 0) {
    missingInputs.push(`선택 영역 ${spec.pickCount}개 이상 등급`);
    return {
      status: "need_input",
      bestSum: null,
      chosenAreas: [],
      missingInputs: Array.from(new Set(missingInputs)),
      failureText: "",
      checkText: "",
    };
  }

  // 각 영역 상한(eachMaxGrade) 및 합 상한(maxSum) 동시 판정
  let passingCombo = null;
  let passingSum = Infinity;
  let bestAnyCombo = combos[0];
  let bestAnySum = combos[0].reduce((acc, c) => acc + c.grade, 0);
  let bestAnyMax = Math.max(...combos[0].map((c) => c.grade));

  for (const combo of combos) {
    const s = round2(combo.reduce((acc, c) => acc + c.grade, 0));
    const mx = Math.max(...combo.map((c) => c.grade));
    const sumOk = spec.maxSum == null || s <= spec.maxSum + 1e-9;
    const eachOk = spec.eachMaxGrade == null || mx <= spec.eachMaxGrade + 1e-9;
    if (sumOk && eachOk) {
      if (s < passingSum) {
        passingSum = s;
        passingCombo = combo;
      }
    }
    if (spec.eachMaxGrade != null && spec.maxSum == null) {
      if (mx < bestAnyMax || (mx === bestAnyMax && s < bestAnySum)) {
        bestAnyMax = mx;
        bestAnySum = s;
        bestAnyCombo = combo;
      }
    } else if (s < bestAnySum) {
      bestAnySum = s;
      bestAnyMax = mx;
      bestAnyCombo = combo;
    }
  }

  if (passingCombo) {
    const chosenAreas = passingCombo.map((c) => `${c.label} ${c.grade}등급`);
    const checkText =
      spec.eachMaxGrade != null && spec.maxSum == null
        ? `${spec.pickCount}개 영역 각 ${spec.eachMaxGrade}등급 이내 충족 (${chosenAreas.join(", ")})`
        : `최적 ${spec.pickCount}개 합 ${passingSum} ≤ ${spec.maxSum} (${chosenAreas.join(" + ")})`;
    return {
      status: "met",
      bestSum: passingSum,
      chosenAreas,
      missingInputs: [],
      failureText: "",
      checkText,
    };
  }

  // 아직 미입력 영역이 남아있으면 충족 가능성이 남아 있으므로 need_input (단, 모든 반영 가능 영역이 입력되었으면 확정 not_met)
  const hasUnenteredEligible = spec.eligibleAreas.some((area) => {
    if (area === "kor") return g.kor === null;
    if (area === "math") return g.math === null;
    if (area === "eng") return g.eng === null;
    if (area === "inq") {
      if (spec.inquiryMode === "individual" || spec.inquiryMode === "avg2_floor" || spec.inquiryMode === "avg2_round" || spec.inquiryMode === "avg2_exact") {
        return g.inq1 === null || g.inq2 === null;
      }
      return g.inq1 === null && g.inq2 === null;
    }
    return false;
  });

  if (hasUnenteredEligible) {
    const unenteredNames = spec.eligibleAreas
      .filter((area) => {
        if (area === "kor") return g.kor === null;
        if (area === "math") return g.math === null;
        if (area === "eng") return g.eng === null;
        if (area === "inq") {
          if (spec.inquiryMode === "individual" || spec.inquiryMode?.startsWith("avg2")) {
            return g.inq1 === null || g.inq2 === null;
          }
          return g.inq1 === null && g.inq2 === null;
        }
        return false;
      })
      .map((a) => AREA_KO[a] || a);
    return {
      status: "need_input",
      bestSum: bestAnySum,
      chosenAreas: bestAnyCombo.map((c) => `${c.label} ${c.grade}등급`),
      missingInputs: Array.from(new Set([...missingInputs, `${unenteredNames.join("·")} 등급`])),
      failureText: "",
      checkText: "",
    };
  }

  const chosenAreas = bestAnyCombo.map((c) => `${c.label} ${c.grade}등급`);
  const failureText =
    spec.eachMaxGrade != null && spec.maxSum == null
      ? `최적 ${spec.pickCount}개 영역 중 최고 등급 ${bestAnyMax}등급 (${chosenAreas.join(", ")}) > 각 ${spec.eachMaxGrade}등급 이내 미충족`
      : `최적 ${spec.pickCount}개 합 ${bestAnySum} (${chosenAreas.join(" + ")}) > 기준 ${spec.maxSum}`;
  return {
    status: "not_met",
    bestSum: bestAnySum,
    chosenAreas,
    missingInputs: [],
    failureText,
    checkText: "",
  };
}

/**
 * 2027 공식 요강 csatMinimum 항목과 학생 수능 과목별 등급을 결정론적으로 대조한다.
 * - 허용목록(ALLOWED_CSAT_KEYS) 밖 항목이 하나라도 있으면 추측하지 않고 manual_check를 반환한다.
 * - 영어/한국사만 읽히고 영역 합·각 등급 기준을 못 읽으면 절대 met을 반환하지 않는다.
 * - 탐구 과목 수·평균 방식이 없으면 추측하지 않고 manual_check를 반환한다.
 * - 과목별 등급이 입력되지 않은 상태에서 백분위만으로 등급을 추측·생성하지 않는다.
 */
export function evaluateCsatMinimum2027(csatFact, csatGrades = {}) {
  if (!csatFact || csatFact.status === "unknown") {
    return {
      status: "unknown",
      label: "수능최저 미확인",
      reason: "2027 요강 데이터에 수능최저 기준 미확인",
      ruleSummary: csatFact?.summaryLines?.[0] || "2027 모집요강 원문 확인 필요",
      detail: "2027 요강 데이터에 수능최저 기준이 확인되지 않아 충족 여부를 계산할 수 없어요.",
      met: null,
      bestSum: null,
      requiredSum: null,
      chosenAreas: [],
      caveats: [],
    };
  }

  if (csatFact.status === "not_applicable") {
    return {
      status: "not_applicable",
      label: "수능최저 미적용",
      reason: "수능최저학력기준 미적용 전형",
      ruleSummary: csatFact.summaryLines?.[0] || "수능최저학력기준 없음",
      detail: "2027 공식 요강상 수능최저학력기준이 적용되지 않는 전형이에요.",
      met: true,
      bestSum: null,
      requiredSum: null,
      chosenAreas: [],
      caveats: [],
    };
  }

  const ruleSummary = (csatFact.summaryLines || []).join(" · ") || "요강 원문 확인";
  const parsed = extractSingleCsatSpec(csatFact.value);
  if (!parsed.ok) {
    return {
      status: "manual_check",
      label: "요강 직접 확인 필요",
      reason: parsed.reason,
      ruleSummary,
      detail: `${parsed.reason}. 자동 계산으로 충족을 단정하지 않고 요강 원문 직접 확인을 안내해요.`,
      met: null,
      bestSum: null,
      requiredSum: null,
      chosenAreas: [],
      caveats: csatFact.note ? [csatFact.note] : [],
    };
  }

  if (parsed.notApplicable) {
    return {
      status: "not_applicable",
      label: "수능최저 미적용",
      reason: parsed.note || "수능최저학력기준 없음(applicable=false)",
      ruleSummary: parsed.note || ruleSummary,
      detail: "2027 공식 요강상 해당 모집단위는 수능최저학력기준이 적용되지 않아요.",
      met: true,
      bestSum: null,
      requiredSum: null,
      chosenAreas: [],
      caveats: csatFact.note ? [csatFact.note] : [],
    };
  }

  const spec = parsed.spec;
  const g = {
    kor: parseOptionalGrade(csatGrades?.kor),
    math: parseOptionalGrade(csatGrades?.math),
    eng: parseOptionalGrade(csatGrades?.eng),
    inq1: parseOptionalGrade(csatGrades?.inq1),
    inq2: parseOptionalGrade(csatGrades?.inq2),
    hist: parseOptionalGrade(csatGrades?.hist),
  };

  const hasAnyCsatInput = Object.values(g).some((v) => v !== null);
  const requirementParts = [];
  if (spec.isAnyOf) {
    requirementParts.push(`다음 중 하나 충족: ${spec.branches.map(formatBranchSummary).join(" 또는 ")}`);
  } else {
    const bs = formatBranchSummary(spec);
    if (bs) requirementParts.push(bs);
  }
  if (spec.englishGradeMax != null) {
    requirementParts.push(`영어 ${spec.englishGradeMax}등급 이내`);
  }
  if (spec.koreanHistoryMaxGrade != null) {
    requirementParts.push(`한국사 ${spec.koreanHistoryMaxGrade}등급 이내`);
  }
  const conciseRule = requirementParts.join(" / ") || ruleSummary;

  if (!hasAnyCsatInput) {
    return {
      status: "need_input",
      label: "과목별 수능 등급 미입력",
      reason: "과목별 수능 등급 미입력",
      ruleSummary: conciseRule,
      detail: `기준(${conciseRule}) 충족 여부를 계산하려면 국·수·영·탐·한국사 등급을 입력해 주세요. (평균 백분위만으로 과목별 등급을 추측하지 않아요.)`,
      met: null,
      bestSum: null,
      requiredSum: spec.isAnyOf ? null : spec.maxSum,
      chosenAreas: [],
      caveats: spec.caveats,
    };
  }

  const failures = [];
  const missingInputs = [];
  const checks = [];

  // 1) 한국사 별도 기준
  if (spec.koreanHistoryMaxGrade != null) {
    if (g.hist === null) {
      missingInputs.push(`한국사(기준 ${spec.koreanHistoryMaxGrade}등급 이내)`);
    } else if (g.hist > spec.koreanHistoryMaxGrade) {
      failures.push(`한국사 ${g.hist}등급 (기준 ${spec.koreanHistoryMaxGrade}등급 이내 미충족)`);
    } else {
      checks.push(`한국사 ${g.hist}등급 충족(≤${spec.koreanHistoryMaxGrade})`);
    }
  }

  // 2) 영어 별도 기준
  if (spec.englishGradeMax != null) {
    if (g.eng === null) {
      missingInputs.push(`영어(기준 ${spec.englishGradeMax}등급 이내)`);
    } else if (g.eng > spec.englishGradeMax) {
      failures.push(`영어 ${g.eng}등급 (기준 ${spec.englishGradeMax}등급 이내 미충족)`);
    } else {
      checks.push(`영어 ${g.eng}등급 충족(≤${spec.englishGradeMax})`);
    }
  }

  // 3) 본 기준 (단일 또는 anyOf)
  let bestSum = null;
  let chosenAreas = [];
  let requiredSum = spec.isAnyOf ? null : spec.maxSum;

  if (spec.isAnyOf) {
    const branchResults = spec.branches.map((b) => ({ b, res: evaluateSingleBranchGrades(b, g) }));
    const metBranch = branchResults.find((x) => x.res.status === "met");
    if (metBranch) {
      bestSum = metBranch.res.bestSum;
      chosenAreas = metBranch.res.chosenAreas;
      requiredSum = metBranch.b.maxSum;
      checks.push(metBranch.res.checkText);
    } else if (branchResults.some((x) => x.res.status === "need_input")) {
      for (const x of branchResults) {
        if (x.res.status === "need_input") missingInputs.push(...x.res.missingInputs);
      }
    } else {
      bestSum = branchResults[0]?.res.bestSum ?? null;
      chosenAreas = branchResults[0]?.res.chosenAreas ?? [];
      failures.push(branchResults.map((x) => x.res.failureText).filter(Boolean).join(" / "));
    }
  } else {
    const bRes = evaluateSingleBranchGrades(spec, g);
    bestSum = bRes.bestSum;
    chosenAreas = bRes.chosenAreas;
    if (bRes.status === "met") {
      checks.push(bRes.checkText);
    } else if (bRes.status === "not_met") {
      failures.push(bRes.failureText);
    } else {
      missingInputs.push(...bRes.missingInputs);
    }
  }

  if (failures.length > 0) {
    const detail = `${failures.join(" · ")}${missingInputs.length > 0 ? ` (추가 미입력: ${Array.from(new Set(missingInputs)).join(", ")})` : ""}`;
    return {
      status: "not_met",
      label: "수능최저 미충족",
      reason: failures[0],
      ruleSummary: conciseRule,
      detail,
      met: false,
      bestSum,
      requiredSum,
      chosenAreas,
      caveats: spec.caveats,
    };
  }

  if (missingInputs.length > 0) {
    const uniqMissing = Array.from(new Set(missingInputs));
    return {
      status: "need_input",
      label: "추가 등급 입력 필요",
      reason: `미입력: ${uniqMissing.join(", ")}`,
      ruleSummary: conciseRule,
      detail: `일부 기준 판단을 위해 ${uniqMissing.join(", ")} 입력이 필요해요.${checks.length > 0 ? ` (현재 확인: ${checks.join(" · ")})` : ""}`,
      met: null,
      bestSum,
      requiredSum,
      chosenAreas,
      caveats: spec.caveats,
    };
  }

  return {
    status: "met",
    label: "수능최저 충족",
    reason: checks.join(" · ") || `기준(${conciseRule}) 충족`,
    ruleSummary: conciseRule,
    detail: checks.join(" · ") || `기준(${conciseRule}) 충족`,
    met: true,
    bestSum,
    requiredSum,
    chosenAreas,
    caveats: spec.caveats,
  };
}

function collectTrackPdfPages(item) {
  const pages = [];
  const facts = item?.facts || {};
  for (const f of Object.values(facts)) {
    for (const s of f?.sources || []) {
      const p = s?.locator?.pdfPage;
      if (p != null && String(p).trim() !== "") {
        const ps = String(p).trim();
        if (!pages.includes(ps)) pages.push(ps);
      }
    }
  }
  return pages;
}

function summarizeOfficial2027Track(item, csatGrades) {
  const quotaFact = item.facts?.quota || null;
  const isQuotaCapOrPool =
    Boolean(quotaFact?.value?.countIsMaximum) || /통합/.test(String(quotaFact?.value?.countBasis || ""));
  const quotaCount =
    quotaFact?.status === "verified" &&
    !isQuotaCapOrPool &&
    typeof quotaFact.value?.count === "number" &&
    Number.isFinite(quotaFact.value.count)
      ? quotaFact.value.count
      : null;

  const csatEval = evaluateCsatMinimum2027(item.facts?.csatMinimum, csatGrades);
  const reflectedFact = item.facts?.reflectedSubjects || null;
  const reflectedSubjectsSummary =
    reflectedFact?.summaryLines && reflectedFact.summaryLines.length > 0
      ? reflectedFact.summaryLines.join(" / ")
      : "미확인";
  const reflectedPages = (reflectedFact?.sources || [])
    .map((s) => s?.locator?.pdfPage)
    .filter((p) => p != null)
    .map(String);
  const pdfPages = collectTrackPdfPages(item);

  return {
    keyString: item.keyString,
    trackId: item.key.trackId,
    season: item.key.season,
    seasonLabel: item.key.season === "jeongsi" ? "정시" : "수시",
    group: item.key.group || "",
    admissionYear: item.key.admissionYear || 2027,
    catalogStatus: item.catalogStatus,
    catalogBadge: item.catalogStatusMeta?.badge || "일부 확인",
    unknownFields: item.unknownFields || [],
    quota: quotaCount,
    quotaText:
      quotaCount !== null
        ? `${quotaCount}명`
        : quotaFact?.summaryLines?.[0] || "미확인",
    csatMinimum: csatEval,
    requiresRecommendation: Boolean(item.requiresRecommendation),
    recommendationLimit: item.recommendationLimit || "",
    eligibilitySummary: item.facts?.eligibility?.summaryLines?.[0] || "미확인",
    selectionMethodSummary: item.facts?.selectionMethod?.summaryLines?.[0] || "미확인",
    reflectedSubjectsSummary,
    reflectedSubjectsPages: Array.from(new Set(reflectedPages)),
    pdfPages,
    pdfPagesText: pdfPages.length > 0 ? `PDF ${pdfPages.join("·")}쪽` : "쪽수 미확인",
    requiredExamSummary: item.facts?.requiredExamSubjects?.summaryLines?.[0] || "미확인",
    primarySource: item.primarySource
      ? {
          title: item.primarySource.title || "",
          publisher: item.primarySource.publisher || "",
          officialUrl: item.primarySource.officialUrl || "",
          verifiedAt: item.primarySource.verifiedAt || "",
        }
      : null,
    autoLinkedToPastRow: false,
  };
}

function evaluateCutoffRowForAi(row, kind, student) {
  const missingScale = kind === "susi" && student.scale !== "5" && student.scale !== "9";
  const evalResult =
    kind === "jeongsi"
      ? evaluateJeongsi(student.pct, student.engGrade, row)
      : evaluateSusi(missingScale ? null : student.gpa, student.scale, row);

  const metrics = getRowMetrics(row, kind);
  const formulaVerified = row.formulaVerified === true && row.comparability?.formulaVerified === true;
  // 엄격 불변식: formulaVerified가 true가 아니거나 등급제 미선택이면 컷 차이를 열지 않는다!
  const comparable = !missingScale && formulaVerified && evalResult.comparable === true;
  const cutDiff = comparable ? evalResult.diffFromCut70 : null;
  const cutDiffUnit = comparable ? evalResult.diffUnit : null;
  const effectiveTier = missingScale
    ? "need_scale"
    : !formulaVerified
      ? metrics.length > 0
        ? "uncomparable"
        : "pending"
      : evalResult.tier;

  const yearMeta = getDataYearMeta(row.year);
  const eligInfo = getEligibilityInfo(row);
  const inversion = formatInversionSummary(row);

  let cutDiffText = "";
  if (missingScale) {
    cutDiffText = "등급제 미선택 (5등급제/9등급제를 먼저 선택해 주세요)";
  } else if (effectiveTier === "pending") {
    cutDiffText = "컷 미공개 (수치 비교 불가)";
  } else if (!formulaVerified) {
    cutDiffText = "비교 불가 (대학별 공식 환산식 미확인 · formulaVerified=false)";
  } else if (!comparable) {
    cutDiffText = `비교 불가 (${evalResult.uncomparableReasons?.[0] || "필수 조건 미확인"})`;
  } else if (evalResult.boundaryHold) {
    cutDiffText = "경계 · 단일 판정 보류 (5등급 추정 양 끝 구간 불일치)";
  } else if (cutDiff === null) {
    cutDiffText = "컷 차이 산출 보류";
  } else if (kind === "jeongsi") {
    const sign = cutDiff > 0 ? "+" : "";
    cutDiffText = `${sign}${cutDiff.toFixed(1)}%p (${cutDiff >= 0 ? "과거 컷 이상" : "과거 컷 아래"})`;
  } else {
    const absD = Math.abs(cutDiff).toFixed(2);
    cutDiffText =
      cutDiff > 0.01
        ? `+${absD}등급 여유 (과거 컷보다 우수)`
        : cutDiff < -0.01
          ? `-${absD}등급 부족 (과거 컷보다 낮음)`
          : "과거 컷과 거의 동일 (0.00등급)";
  }

  return {
    id: row.id,
    kind,
    kindLabel: kind === "jeongsi" ? "정시" : "수시",
    admissionType: kind === "jeongsi" ? "정시" : row.admissionType || "수시",
    admissionName: row.admissionName || "",
    group: kind === "jeongsi" ? row.group || "미표기" : "",
    year: row.year || null,
    yearLabel: yearMeta.label,
    isOlderYear: yearMeta.isOlder,
    campus: row.campus || "미표기",
    quota: typeof row.quota === "number" && Number.isFinite(row.quota) ? row.quota : null,
    competitionRate:
      typeof row.competitionRate === "number" && Number.isFinite(row.competitionRate) ? row.competitionRate : null,
    waitlistRank: typeof row.waitlistRank === "number" && Number.isFinite(row.waitlistRank) ? row.waitlistRank : null,
    formulaVerified,
    comparable,
    tier: effectiveTier,
    tierLabel: !formulaVerified
      ? effectiveTier === "pending"
        ? "컷 미공개 · 참고"
        : "직접 비교 불가 · 단순 참고"
      : evalResult.tierMeta?.label || "참고",
    cutDiff,
    cutDiffUnit,
    cutDiffText,
    uncomparableReasons: !formulaVerified
      ? evalResult.uncomparableReasons?.length
        ? evalResult.uncomparableReasons
        : ["대학별 공식 환산식 검증(formulaVerified)이 완료되지 않아 직접 비교할 수 없어요"]
      : evalResult.uncomparableReasons || [],
    isComprehensive: row.admissionType === "학종",
    boundaryHold: Boolean(evalResult.boundaryHold),
    englishWarning: Boolean(evalResult.englishWarning),
    englishWarningText: evalResult.englishWarningText || "",
    eligibilityLabel: eligInfo.shortBadge,
    inversionNote: inversion ? inversion.badgeLabel : "",
    metrics: metrics.map((m) => ({
      statKind: m.statKind,
      statLabel: STAT_KIND_LABELS[m.statKind] || m.label,
      title: formatMetricDefinitionTitle(row, m),
      value: m.value,
      unit: m.unit,
      formatted: formatMetricValue(m),
      scoreScale: m.scoreScale || row.scoreScale || "",
      verifiedPrimary: Boolean(m.verifiedPrimary),
    })),
    source: row.source || "",
    sourceUrl: row.sourceUrl || "",
    verifiedAt: row.verifiedAt || "",
    autoLinkedTo2027: false,
  };
}

/**
 * 1단계: 결정론적 수치 계산 계층
 * - 2027 공식 요강(officialRequirements2027) + 2026(과거) 입결(susi/jeongsi)에서 해당 대학·학과 행을 꺼내
 *   모집인원·경쟁률·수능최저 충족·컷 차이(formulaVerified=true 행 한정)를 정확히 산출한다.
 */
export function computeAdmissionMetrics(target, rawStudentInput, data) {
  if (!target || !target.univId || !target.dept) return null;

  const student = sanitizeStudentInput(rawStudentInput);
  const canonDept = canonicalizeDeptName(target.dept);
  const univ =
    (data?.universities || []).find((u) => u.id === target.univId) ||
    data?.officialRequirements2027?.subCampuses?.[target.univId] ||
    null;
  const displayUniv = univ ? formatUnivCampusLabel(univ) : target.univName || target.univId;

  // 1) 2027 공식 요강 조회 (자동 연결 금지 유지)
  const majorId = `${target.univId}||${canonDept}`;
  const off27Raw = getOfficial2027ForMajor(majorId, data);
  const officialTracks =
    off27Raw.status === "loaded"
      ? off27Raw.items.map((item) => summarizeOfficial2027Track(item, student.csatGrades))
      : [];

  let officialQuotaKnownSum = 0;
  let officialQuotaKnownCount = 0;
  let officialQuotaUnknownCount = 0;
  const csatCounts = { met: 0, not_met: 0, not_applicable: 0, need_input: 0, unknown: 0, manual_check: 0 };
  let recommendationRequiredTracks = 0;

  for (const tr of officialTracks) {
    if (tr.quota !== null) {
      officialQuotaKnownSum += tr.quota;
      officialQuotaKnownCount += 1;
    } else {
      officialQuotaUnknownCount += 1;
    }
    const cs = tr.csatMinimum.status;
    if (cs in csatCounts) csatCounts[cs] += 1;
    if (tr.requiresRecommendation) recommendationRequiredTracks += 1;
  }

  // 2) 2026(및 과거) 입결 행 조회
  const matchedSusi = (data?.susi || [])
    .filter((r) => r.univId === target.univId && canonicalizeDeptName(r.dept) === canonDept)
    .sort((a, b) => (b.year || 0) - (a.year || 0));
  const matchedJeongsi = (data?.jeongsi || [])
    .filter((r) => r.univId === target.univId && canonicalizeDeptName(r.dept) === canonDept)
    .sort((a, b) => (b.year || 0) - (a.year || 0));

  const susiEvaluated = matchedSusi.map((r) => evaluateCutoffRowForAi(r, "susi", student));
  const jeongsiEvaluated = matchedJeongsi.map((r) => evaluateCutoffRowForAi(r, "jeongsi", student));
  const allCutoffRows = [...susiEvaluated, ...jeongsiEvaluated];

  const formulaVerifiedRows = allCutoffRows.filter((r) => r.formulaVerified);
  const comparableRows = allCutoffRows.filter((r) => r.comparable && r.cutDiff !== null);
  const blockedFormulaRows = allCutoffRows.filter((r) => !r.formulaVerified && r.tier !== "pending");
  const pendingRows = allCutoffRows.filter((r) => r.tier === "pending");

  const compRates = allCutoffRows.map((r) => r.competitionRate).filter((v) => v !== null);
  const cutoffQuotas = allCutoffRows.map((r) => r.quota).filter((v) => v !== null);
  const yearsPresent = Array.from(new Set(allCutoffRows.map((r) => r.year).filter(Boolean))).sort((a, b) => b - a);

  const compRateSummary =
    compRates.length > 0
      ? {
          count: compRates.length,
          min: Math.min(...compRates),
          max: Math.max(...compRates),
          avg: round2(compRates.reduce((a, b) => a + b, 0) / compRates.length),
        }
      : null;

  const cutoffQuotaSummary =
    cutoffQuotas.length > 0
      ? {
          count: cutoffQuotas.length,
          sum: cutoffQuotas.reduce((a, b) => a + b, 0),
          min: Math.min(...cutoffQuotas),
          max: Math.max(...cutoffQuotas),
          hasSmallQuota: cutoffQuotas.some((q) => q >= 1 && q <= 3),
        }
      : null;

  return {
    version: AI_JUDGE_VERSION,
    computedAt: getKstDateParts().isoDate,
    target: {
      univId: target.univId,
      univName: univ?.name || target.univName || displayUniv,
      displayUniv,
      campus: univ?.campus || "미표기",
      region: univ?.region || "",
      dept: canonDept,
      majorId,
    },
    student,
    official2027: {
      status: off27Raw.status,
      totalTracks: off27Raw.totalCount || officialTracks.length,
      completeCount: off27Raw.completeCount || 0,
      partialCount: off27Raw.partialCount || 0,
      quotaKnownSum: officialQuotaKnownCount > 0 ? officialQuotaKnownSum : null,
      quotaKnownCount: officialQuotaKnownCount,
      quotaUnknownCount: officialQuotaUnknownCount,
      csatCounts,
      recommendationRequiredTracks,
      tracks: officialTracks,
      noAutoLinkNotice: NO_AUTO_LINK_POLICY,
    },
    cutoffs: {
      totalRows: allCutoffRows.length,
      susiCount: susiEvaluated.length,
      jeongsiCount: jeongsiEvaluated.length,
      yearsPresent,
      susiRows: susiEvaluated,
      jeongsiRows: jeongsiEvaluated,
      allRows: allCutoffRows,
      competitionRateSummary: compRateSummary,
      quotaSummary: cutoffQuotaSummary,
    },
    guardrails: {
      noAutoLink2027AndPast: true,
      formulaVerifiedCount: formulaVerifiedRows.length,
      comparableCount: comparableRows.length,
      blockedFormulaFalseCount: blockedFormulaRows.length,
      pendingNoCutCount: pendingRows.length,
      hasBlockedRows: blockedFormulaRows.length > 0,
      allCutoffsBlocked: allCutoffRows.length > 0 && formulaVerifiedRows.length === 0,
      policyMessage:
        "대학별 공식 환산식(formulaVerified)이 확인되지 않은 행은 컷 차이 계산 및 안정/적정/상향 판정을 시스템 차원에서 차단합니다.",
    },
  };
}

function classifyVerifiedTierLabel(tier) {
  if (tier === "above") return { code: "above", badge: "과거 기준 위 (안정 참고 · 확률 아님)", tone: "above" };
  if (tier === "near") return { code: "near", badge: "과거 기준 근처 (적정 참고)", tone: "near" };
  if (tier === "below_near") return { code: "below_near", badge: "과거 기준 다소 아래 (소신·상향 참고)", tone: "below_near" };
  if (tier === "below") return { code: "below", badge: "과거 기준 아래 (상향 참고)", tone: "below" };
  if (tier === "boundary_hold") return { code: "boundary_hold", badge: "경계 · 단일 판정 보류", tone: "hold" };
  if (tier === "hakjong_ref") return { code: "hakjong_ref", badge: "학종 정성평가 · 교과 참고 전용", tone: "ref" };
  return { code: "uncomparable_blocked", badge: "직접 비교 불가 · 원문 참고", tone: "blocked" };
}

/**
 * 2단계: 규칙 기반 해석 엔진 (동기 순수 함수)
 * - 계산된 수치(computed)만을 근거로 판단 문장(안정/적정/상향 근거, 조심할 점, 다음 확인할 것)을 생성한다.
 * - formulaVerified === false 행에서는 절대 안정/적정/상향 판정을 내리지 않고 비교 불가 사유를 명시한다.
 */
export function interpretWithRuleEngine(computed) {
  if (!computed) return null;

  const { target, student, official2027, cutoffs, guardrails } = computed;
  const tierRationale = [];
  const cautions = [];
  const nextChecks = [];
  const trackNotes = [];

  // 1) 전체 판정 위치(overallStance) 및 안정/적정/상향 근거(tierRationale) 결정
  let overallStance;
  const verifiedComparable = cutoffs.allRows.filter((r) => r.formulaVerified && r.comparable && !r.isComprehensive && !r.boundaryHold);
  const verifiedBoundary = cutoffs.allRows.filter((r) => r.formulaVerified && r.boundaryHold);
  const verifiedHakjong = cutoffs.allRows.filter((r) => r.formulaVerified && r.isComprehensive && r.comparable);

  if (cutoffs.totalRows === 0) {
    overallStance = {
      code: "no_cutoff_data",
      badge: "과거 입결 미수록 · 요강 참고",
      tone: "blocked",
      headline: `${target.displayUniv} ${target.dept}의 과거 입결 행이 데이터에 수록되어 있지 않아 컷 비교 판정을 보류합니다.`,
    };
    tierRationale.push(
      "과거 입결 데이터가 수록되어 있지 않아 안정/적정/상향 구간을 판단할 수 없습니다. 없는 입결 수치를 추정하지 않습니다."
    );
  } else if (guardrails.allCutoffsBlocked) {
    overallStance = {
      code: "uncomparable_blocked",
      badge: "직접 비교 불가 · 환산식 미확인 차단",
      tone: "blocked",
      headline: `${target.displayUniv} ${target.dept}의 과거 입결 ${cutoffs.totalRows}건 모두 대학별 공식 환산식(formulaVerified)이 확인되지 않아 안정/적정/상향 판정을 차단했습니다.`,
    };
    tierRationale.push(
      `수록된 입결 ${cutoffs.totalRows}건 중 공식 환산식이 확인된 행은 0건, 비교 불가(formulaVerified=false)는 ${guardrails.blockedFormulaFalseCount}건, 컷 미공개는 ${guardrails.pendingNoCutCount}건입니다.`
    );
    tierRationale.push(
      "대학마다 반영교과·진로선택 가중치·수능 영역별 반영비율·영어 환산표가 다르므로, 원문 지표만 열람하고 컷 차이와 안정/적정/상향 판정을 생성하지 않습니다."
    );
    if (student.gpa === null && student.pct === null) {
      tierRationale.push("참고로 내신 등급과 백분위도 아직 미입력 상태입니다.");
    }
  } else if (verifiedComparable.length > 0) {
    // 가장 유리한 전형을 '대표 위치'로 통합 선택하지 않고, 전형별 차이를 각각 그대로 제시한다.
    const sorted = verifiedComparable.slice().sort((a, b) => {
      if ((b.year || 0) !== (a.year || 0)) return (b.year || 0) - (a.year || 0);
      return String(a.admissionName || "").localeCompare(String(b.admissionName || ""), "ko");
    });
    overallStance = {
      code: "per_track_reference",
      badge: `전형별 개별 참고 (${verifiedComparable.length}건)`,
      tone: "ref",
      headline: `공식 환산 확인 ${verifiedComparable.length}건의 과거 지표 차이를 전형별로 각각 표시합니다 (전형 통합 판정 안 함).`,
    };
    for (const row of sorted) {
      const rm = classifyVerifiedTierLabel(row.tier);
      const pm = row.metrics[0];
      const cutDesc = pm ? `${pm.title} ${pm.formatted}` : "공개 지표";
      tierRationale.push(
        `[${row.yearLabel} ${row.kindLabel} ${row.admissionName}] 공식 환산 확인됨 — ${cutDesc} 대비 ${row.cutDiffText} (${rm.badge}).`
      );
      if (row.englishWarning && row.englishWarningText) {
        tierRationale.push(`  └ 영어 조건 반영: ${row.englishWarningText}`);
      }
    }
    if (guardrails.blockedFormulaFalseCount > 0) {
      tierRationale.push(
        `※ 함께 수록된 나머지 ${guardrails.blockedFormulaFalseCount}건은 formulaVerified=false로 비교 불가 차단되어 위 비교에서 제외했습니다.`
      );
    }
  } else if (verifiedBoundary.length > 0) {
    overallStance = {
      code: "boundary_hold",
      badge: "경계 · 단일 판정 보류",
      tone: "hold",
      headline: "5등급→9등급 추정 폭의 양 끝이 서로 다른 구간에 걸쳐 단일 판정(안정/적정/상향)을 보류했습니다.",
    };
    tierRationale.push(
      `공식 환산 확인 행 ${verifiedBoundary.length}건에서 5등급 환산 양 끝 경계가 엇갈려 단일 구간으로 단정하지 않습니다.`
    );
  } else if (verifiedHakjong.length > 0) {
    overallStance = {
      code: "hakjong_qualitative",
      badge: "학종 정성평가 · 교과 참고 전용",
      tone: "ref",
      headline: "학생부종합전형은 서류·세특·이수과목 종합 평가이므로 교과 등급만으로 안정/적정/상향을 단정하지 않습니다.",
    };
    tierRationale.push(
      `학종 ${verifiedHakjong.length}건은 교과 성적을 단순 참고 지표로만 활용해야 하며 정량 안정 판정은 금지됩니다.`
    );
  } else if (guardrails.pendingNoCutCount === cutoffs.totalRows) {
    overallStance = {
      code: "pending_no_cut",
      badge: "컷 미공개 · 원문 참고",
      tone: "blocked",
      headline: "공개된 컷 수치가 없는 행만 수록되어 있어 컷 비교 판정을 수행할 수 없습니다.",
    };
    tierRationale.push("공개 컷이 없는 전형은 모집인원·경쟁률·2027 요강 중심으로 확인해야 합니다.");
  } else {
    overallStance = {
      code: "no_score_input",
      badge: "성적 입력 필요 · 원문 참고",
      tone: "hold",
      headline: "공식 환산 확인 행이 있으나 비교에 필요한 성적(내신·백분위·영어)이 입력되지 않아 판정을 보류했습니다.",
    };
    tierRationale.push("필요한 성적 수치를 입력하면 공식 환산 확인 행에 한해 컷 차이와 근거를 산출합니다.");
  }

  // 2) 조심할 점 (cautions) — 데이터에서 확인된 사실만
  if (guardrails.hasBlockedRows) {
    cautions.push(
      `과거 입결 ${guardrails.blockedFormulaFalseCount}건은 대학별 공식 환산식(formulaVerified)이 미확인 상태입니다. 공개된 평균·70%컷 숫자를 내 단순 평균 등급·백분위와 그대로 뺄셈해 안정/적정/상향으로 해석하면 오판 위험이 큽니다.`
    );
  }

  cautions.push(
    "2027학년도 공식 전형 요건과 2026(및 과거) 입결 행은 전형 개편·반영비율 변경 가능성이 있어 자동 연결하지 않았습니다. 같은 학과라도 전형명·모집인원 변화를 대조하세요."
  );

  // 수능최저 주의사항
  if (official2027.status === "loaded") {
    if (official2027.csatCounts.not_met > 0) {
      cautions.push(
        `2027 요강 기준 입력하신 과목별 수능 등급으로 수능최저 미충족 전형이 ${official2027.csatCounts.not_met}개 확인되었습니다. 수능최저 미충족 시 교과·논술 점수와 무관하게 선발에서 제외됩니다.`
      );
    }
    if (official2027.csatCounts.need_input > 0) {
      cautions.push(
        `2027 요강에 수능최저가 설정된 전형이 ${official2027.csatCounts.need_input}개 있으나 과목별 수능 등급이 충분히 입력되지 않아 최저 충족 여부를 확정하지 못했습니다.`
      );
    }
    if (official2027.recommendationRequiredTracks > 0) {
      cautions.push(
        `2027 요강 중 소속 고교장 추천이 필수인 전형이 ${official2027.recommendationRequiredTracks}개 있습니다. 교내 추천을 받지 못하면 지원 자격 자체가 성립하지 않습니다.`
      );
    }
    if (official2027.partialCount > 0) {
      cautions.push(
        `2027 요강 ${official2027.totalTracks}개 전형 중 ${official2027.partialCount}개는 '일부 확인' 상태(미확인 항목 포함)이므로 누락 항목을 대학 요강 원문에서 직접 확인하세요.`
      );
    }
  } else if (official2027.status === "not_covered") {
    cautions.push(
      "이 대학·학과는 현재 2027 공식 전형 요건 데이터에 수록되지 않았습니다. 2027 모집인원·수능최저·지원자격은 대학 입학처 최신 모집요강을 직접 확인해야 합니다."
    );
  }

  // 경쟁률·소수 모집인원·역전·구년도 자료 주의
  if (cutoffs.competitionRateSummary && cutoffs.competitionRateSummary.max >= 15) {
    cautions.push(
      `과거 입결 중 최고 경쟁률이 ${cutoffs.competitionRateSummary.max.toFixed(1)}:1로 높은 편입니다. 경쟁률 급등 전형은 컷 변동폭이 커질 수 있습니다.`
    );
  }
  if (cutoffs.quotaSummary?.hasSmallQuota) {
    cautions.push(
      "과거 입결에 모집인원 3명 이하 소수 정원 전형이 포함되어 있습니다. 소수 정원은 1~2명의 이탈·충원으로도 입결 수치 변동폭이 매우 큽니다."
    );
  }
  const hasOlderYear = cutoffs.allRows.some((r) => r.isOlderYear);
  if (hasOlderYear) {
    cautions.push(
      `과거 입결에 2026학년도 외 이전 학년도(${cutoffs.yearsPresent.filter((y) => y < 2026).map((y) => `${y}학년도`).join("·")}) 자료가 포함되어 있습니다. 학년도를 구분해 참고하세요.`
    );
  }
  const invertedRows = cutoffs.allRows.filter((r) => r.inversionNote);
  if (invertedRows.length > 0) {
    cautions.push(
      `지표 순서 역전 기록이 있는 행이 ${invertedRows.length}건 있습니다(예: 평균과 70%컷 순서 상이). 원문 정렬 기준과 분포 치우침을 확인하세요.`
    );
  }
  if (student.scale === "5" && student.gpa !== null && student.gpa9Estimate) {
    cautions.push(
      `5등급제 ${student.gpa.toFixed(2)}등급의 9등급 참고 폭(${student.gpa9Estimate.low.toFixed(2)}~${student.gpa9Estimate.high.toFixed(2)}등급)은 공식 환산이 아닌 분포 가정 추정입니다.`
    );
  }

  // 3) 다음 확인할 것 (nextChecks)
  if (guardrails.hasBlockedRows) {
    nextChecks.push(
      `${target.displayUniv} 입학처 홈페이지에서 2027 모집요강 내신 반영교과·진로선택·수능 영역별 반영비율 및 환산점수 계산기를 직접 확인하세요.`
    );
  }
  if (official2027.status === "loaded" && official2027.csatCounts.need_input > 0) {
    nextChecks.push(
      "상단 '과목별 수능 등급(최저 판정용)' 칸에 국어·수학·영어·탐구·한국사 모의고사 등급을 입력해 2027 수능최저 충족 여부를 바로 점검해 보세요."
    );
  }
  if (official2027.status === "loaded" && official2027.recommendationRequiredTracks > 0) {
    nextChecks.push(
      "학교 진학부 또는 담임 선생님께 교내 학교장 추천 선발 기준·인원 제한·신청 기한을 먼저 문의하세요."
    );
  }
  if (official2027.status === "loaded") {
    const withCaveats = official2027.tracks.filter((t) => t.csatMinimum.caveats?.length > 0);
    if (withCaveats.length > 0) {
      nextChecks.push(
        `수능 선택과목 지정 조건(${withCaveats[0].csatMinimum.caveats[0]})이 내 응시 과목과 일치하는지 확인하세요.`
      );
    }
  }
  nextChecks.push(
    "목표 역산 상세 화면에서 2028 권장과목·2027 학종 서류평가 요소와 함께, 아래 JSON·프롬프트 내보내기로 진학 상담 자료를 정리해 보세요."
  );

  // 4) 전형별 짧은 메모 (trackNotes)
  for (const tr of (official2027.tracks || []).slice(0, 6)) {
    const parts = [
      `2027 ${tr.seasonLabel}${tr.group && tr.group !== "susi" ? `(${tr.group}군)` : ""} ${tr.trackId}`,
      `모집 ${tr.quotaText}`,
      `수능최저: ${tr.csatMinimum.label}`,
    ];
    if (tr.requiresRecommendation) parts.push("학교장 추천 필수");
    trackNotes.push(parts.join(" · "));
  }
  for (const r of cutoffs.allRows.slice(0, 6)) {
    const pm = r.metrics[0];
    const parts = [
      `${r.yearLabel} ${r.kindLabel} ${r.admissionName}`,
      pm ? `${pm.statLabel} ${pm.formatted}` : "컷 미공개",
      r.competitionRate !== null ? `경쟁률 ${r.competitionRate}:1` : "경쟁률 미공개",
      r.quota !== null ? `모집 ${r.quota}명` : "모집인원 미공개",
      r.formulaVerified ? r.cutDiffText : "직접 비교 불가(환산식 미확인)",
    ];
    trackNotes.push(parts.join(" · "));
  }

  return {
    engine: RULE_ENGINE_ID,
    engineLabel: "규칙 기반 해석 엔진 (Gemini API 프록시 교체 가능)",
    generatedAt: computed.computedAt,
    overallStance,
    tierRationale,
    cautions,
    nextChecks,
    trackNotes,
    disclaimer:
      "본 판단은 입시코치 데이터(2027 공식 요강·과거 입결) 범위 안에서 코드가 계산한 수치만 근거로 정리한 참고 분석이며, 합격 확률이나 최종 지원 적격을 보장하지 않습니다.",
    guardrailApplied: false,
    guardrailViolationsBlocked: [],
  };
}

/**
 * 3단계: AI 가드레일 강제 계층 (요구사항 5 · 2차 B단계 강화)
 * - 어떤 해석 엔진(규칙 기반 또는 외부 LLM)이 결과를 반환하더라도:
 *   1) 비교가 막힌 학과(guardrails.allCutoffsBlocked)는 외부에서 온 문장을 모두 버리고 코드가 만든 문장만 돌려준다.
 *   2) tierRationale, cautions, nextChecks, trackNotes 및 overallStance 어디에 금지 판정·추정·추천·2027컷 문장이
 *      들어오더라도 해당 문장을 통째로 제거하고 차단 이력을 기록한다.
 */
export function enforceJudgmentGuardrails(rawInterpretation, computed) {
  const codeGenerated = computed ? interpretWithRuleEngine(computed) : null;
  const hasRaw = rawInterpretation && typeof rawInterpretation === "object";
  const violations = [];
  const { guardrails, cutoffs } = computed || { guardrails: {}, cutoffs: { totalRows: 0 } };

  const filterForbiddenLines = (arr, fieldName) => {
    const out = [];
    for (const rawItem of Array.isArray(arr) ? arr : []) {
      const line = String(rawItem || "").trim();
      if (!line) continue;
      if (isForbiddenJudgmentLine(line)) {
        violations.push(`forbidden_line_blocked:${fieldName}`);
        continue;
      }
      out.push(line);
    }
    return out;
  };

  // 핵심 가드레일 1: 비교가 막힌 학과는 외부에서 온 문장을 모두 버리고 코드가 만든 문장만 돌려준다.
  if (guardrails?.allCutoffsBlocked && codeGenerated) {
    if (hasRaw) {
      const rawCode = String(rawInterpretation.overallStance?.code || "");
      const rawBadge = String(rawInterpretation.overallStance?.badge || "");
      const rawHeadline = String(rawInterpretation.overallStance?.headline || "");
      const allRawLines = [
        ...(Array.isArray(rawInterpretation.tierRationale) ? rawInterpretation.tierRationale : []),
        ...(Array.isArray(rawInterpretation.cautions) ? rawInterpretation.cautions : []),
        ...(Array.isArray(rawInterpretation.nextChecks) ? rawInterpretation.nextChecks : []),
        ...(Array.isArray(rawInterpretation.trackNotes) ? rawInterpretation.trackNotes : []),
      ];
      const hasForbiddenInRaw =
        isForbiddenJudgmentLine(rawBadge) ||
        isForbiddenJudgmentLine(rawHeadline) ||
        allRawLines.some((l) => isForbiddenJudgmentLine(l));
      const attemptedBypass =
        POSITIVE_TIER_CODES.has(rawCode) ||
        /(안정|적정|상향|소신|합격\s*유력|유리)/.test(rawBadge) ||
        (!rawHeadline.includes("비교 불가") &&
          !rawHeadline.includes("차단") &&
          /(안정|적정|상향|지원\s*가능|유리|추천|도전)/.test(rawHeadline));

      if (attemptedBypass || hasForbiddenInRaw) {
        violations.push("formula_unverified_bypass_blocked");
      }
      if (rawInterpretation.engine !== RULE_ENGINE_ID || attemptedBypass || hasForbiddenInRaw) {
        violations.push("blocked_dept_external_text_discarded");
      }
    }

    const safeResult = structuredClone(codeGenerated);
    safeResult.tierRationale = filterForbiddenLines(safeResult.tierRationale, "tierRationale");
    safeResult.cautions = filterForbiddenLines(safeResult.cautions, "cautions");
    safeResult.nextChecks = filterForbiddenLines(safeResult.nextChecks, "nextChecks");
    safeResult.trackNotes = filterForbiddenLines(safeResult.trackNotes, "trackNotes");
    safeResult.guardrailApplied = true;
    safeResult.guardrailViolationsBlocked = Array.from(new Set(violations));
    return safeResult;
  }

  const base = hasRaw ? structuredClone(rawInterpretation) : structuredClone(codeGenerated || {});

  base.tierRationale = filterForbiddenLines(base.tierRationale, "tierRationale");
  base.cautions = filterForbiddenLines(base.cautions, "cautions");
  base.nextChecks = filterForbiddenLines(base.nextChecks, "nextChecks");
  base.trackNotes = filterForbiddenLines(base.trackNotes, "trackNotes");

  if (base.overallStance) {
    const badgeStr = String(base.overallStance.badge || "");
    const headStr = String(base.overallStance.headline || "");
    if (isForbiddenJudgmentLine(badgeStr) || isForbiddenJudgmentLine(headStr)) {
      violations.push("forbidden_overall_stance_blocked");
      base.overallStance = codeGenerated?.overallStance
        ? structuredClone(codeGenerated.overallStance)
        : {
            code: "per_track_reference",
            badge: "전형별 개별 참고",
            tone: "ref",
            headline: "금지 판정 문구가 감지되어 코드 기준 안내로 대체했습니다.",
          };
    }
  }

  if (guardrails?.hasBlockedRows) {
    const mentionsBlocked =
      base.tierRationale.some((t) => t.includes("formulaVerified") || t.includes("비교 불가")) ||
      base.cautions.some((t) => t.includes("formulaVerified") || t.includes("비교 불가"));
    if (!mentionsBlocked) {
      violations.push("partial_unverified_notice_injected");
      base.cautions.unshift(
        `이 학과의 입결 중 ${guardrails.blockedFormulaFalseCount}건은 formulaVerified=false로 직접 비교 불가 상태이며 컷 차이 계산에서 제외되었습니다.`
      );
    }
  }

  base.guardrailApplied = true;
  base.guardrailViolationsBlocked = Array.from(new Set(violations));
  return base;
}

/**
 * 규칙 기반 해석 프로바이더 (기본)
 */
export function createRuleInterpretationProvider() {
  return {
    id: RULE_ENGINE_ID,
    label: "규칙 기반 해석 엔진 (로컬)",
    async interpret(computed) {
      return interpretWithRuleEngine(computed);
    },
  };
}

/**
 * 미래 Gemini API 프록시 교체용 프로바이더 팩토리
 * - 브라우저에 API 키를 노출하지 않고 서버 프록시(endpoint)로 계산된 JSON만 전송한다.
 * - 프록시가 어떤 응답을 돌려주더라도 generateJudgment의 enforceJudgmentGuardrails를 통과한다.
 */
export function createGeminiProxyProvider({ endpoint, fetchFn = globalThis.fetch, headers = {}, model = "gemini-proxy" } = {}) {
  if (!endpoint || typeof endpoint !== "string") {
    throw new Error("Gemini API 프록시 endpoint URL이 필요합니다.");
  }
  return {
    id: `gemini-proxy:${model}`,
    label: `Gemini API 프록시 (${model})`,
    async interpret(computed) {
      const payload = buildAiExportJson(computed, null);
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          model,
          task: "ipsi_coach_judgment",
          computedData: payload,
          strictRules: [
            "formulaVerified가 false인 행은 비교 불가로 유지하고 안정/적정/상향이나 컷 차이를 생성하지 말 것",
            "제시된 데이터에 없는 숫자를 지어내지 말 것",
            "2027 공식 요강과 2026 입결을 자동 연결하지 말 것",
          ],
        }),
      });
      if (!res || !res.ok) {
        throw new Error(`Gemini 프록시 호출 실패 (HTTP ${res?.status ?? "unknown"})`);
      }
      const json = await res.json();
      return {
        engine: `gemini-proxy:${model}`,
        engineLabel: `Gemini API 프록시 (${model})`,
        generatedAt: computed.computedAt,
        overallStance: json.overallStance || { code: "uncomparable_blocked", badge: "응답 형식 확인 필요", tone: "blocked", headline: "" },
        tierRationale: Array.isArray(json.tierRationale) ? json.tierRationale : [],
        cautions: Array.isArray(json.cautions) ? json.cautions : [],
        nextChecks: Array.isArray(json.nextChecks) ? json.nextChecks : [],
        trackNotes: Array.isArray(json.trackNotes) ? json.trackNotes : [],
        disclaimer: json.disclaimer || "Gemini API 프록시 해석 결과이며, 최종 지원 전 대학 입학처 공식 요강을 확인하세요.",
      };
    },
  };
}

const DEFAULT_RULE_PROVIDER = createRuleInterpretationProvider();

/**
 * 통합 AI 판단 실행 진입점 (나중에 provider만 Gemini 프록시로 교체)
 */
export async function generateJudgment(computed, options = {}) {
  if (!computed) return null;
  const provider = options.provider || DEFAULT_RULE_PROVIDER;
  const raw = await provider.interpret(computed);
  return enforceJudgmentGuardrails(raw, computed);
}

/**
 * 동기 UI 렌더링용 즉시 규칙 기반 판단 + 가드레일 적용
 */
export function generateJudgmentSync(computed) {
  if (!computed) return null;
  return enforceJudgmentGuardrails(interpretWithRuleEngine(computed), computed);
}

/**
 * 4단계-A: JSON 내보내기 객체 생성 (NotebookLM / Claude / 외부 프록시 공용)
 */
export function buildAiExportJson(computed, interpretation = null) {
  if (!computed) return null;
  const judged = interpretation || generateJudgmentSync(computed);
  return {
    schema: "ipsi-coach.ai-judgment.v1",
    exportedAt: computed.computedAt,
    aiGuardrailPolicy: {
      noFabricatedNumbers: true,
      noAutoLink2027AndPast: true,
      blockComparisonWhenFormulaUnverified: true,
      summary:
        "formulaVerified가 false인 입결 행은 대학별 공식 환산식 미확인 상태이므로 컷 차이 계산과 안정/적정/상향 판정이 금지됩니다.",
    },
    studentInput: {
      gpaScale: `${computed.student.scale}등급제`,
      gpa: computed.student.gpa,
      gpa9EstimateNonOfficial: computed.student.gpa9Estimate
        ? {
            low: computed.student.gpa9Estimate.low,
            mid: computed.student.gpa9Estimate.mid,
            high: computed.student.gpa9Estimate.high,
            isOfficial: false,
          }
        : null,
      csatAvgPercentile: computed.student.pct,
      csatSubjectGrades: computed.student.csatGrades,
    },
    target: computed.target,
    official2027: {
      status: computed.official2027.status,
      totalTracks: computed.official2027.totalTracks,
      quotaKnownSum: computed.official2027.quotaKnownSum,
      quotaUnknownCount: computed.official2027.quotaUnknownCount,
      csatCounts: computed.official2027.csatCounts,
      recommendationRequiredTracks: computed.official2027.recommendationRequiredTracks,
      noAutoLinkNotice: computed.official2027.noAutoLinkNotice,
      tracks: computed.official2027.tracks,
    },
    pastCutoffs: {
      totalRows: computed.cutoffs.totalRows,
      yearsPresent: computed.cutoffs.yearsPresent,
      competitionRateSummary: computed.cutoffs.competitionRateSummary,
      quotaSummary: computed.cutoffs.quotaSummary,
      rows: computed.cutoffs.allRows.map((r) => ({
        id: r.id,
        kind: r.kindLabel,
        year: r.year,
        admissionType: r.admissionType,
        admissionName: r.admissionName,
        group: r.group || null,
        quota: r.quota,
        competitionRate: r.competitionRate,
        waitlistRank: r.waitlistRank,
        formulaVerified: r.formulaVerified,
        comparable: r.comparable,
        cutDiff: r.formulaVerified && r.comparable ? r.cutDiff : null,
        cutDiffUnit: r.formulaVerified && r.comparable ? r.cutDiffUnit : null,
        tier: r.tier,
        tierLabel: r.tierLabel,
        uncomparableReasons: r.uncomparableReasons,
        metrics: r.metrics,
        source: r.source,
        sourceUrl: r.sourceUrl,
      })),
    },
    guardrails: computed.guardrails,
    interpretation: judged
      ? {
          engine: judged.engine,
          overallStance: judged.overallStance,
          tierRationale: judged.tierRationale,
          cautions: judged.cautions,
          nextChecks: judged.nextChecks,
          disclaimer: judged.disclaimer,
        }
      : null,
  };
}

export function getAiExportJsonFilename(computed) {
  const dateStr = computed?.computedAt || getKstDateParts().isoDate;
  const uid = computed?.target?.univId || "target";
  return `ipsi-coach-ai-${uid}-${dateStr}.json`;
}

/**
 * 4단계-B: NotebookLM / Claude 붙여넣기용 구조화 프롬프트 생성
 * - 코드로 검증된 숫자만 포함하며, formulaVerified=false 차단 원칙을 프롬프트 지시문에 명시한다.
 */
export function buildExternalAiPrompt(computed, interpretation = null) {
  if (!computed) return "";
  const judged = interpretation || generateJudgmentSync(computed);
  const { target, student, official2027, cutoffs, guardrails } = computed;

  const lines = [];
  lines.push("당신은 한국 대학입시 자료 분석 보조자입니다. 아래 [입시코치 검증 데이터]에 있는 사실과 숫자만 근거로 해석·상담 가이드를 작성해 주세요.");
  lines.push("");
  lines.push("[절대 준수 규칙]");
  lines.push("1. 아래 데이터에 없는 숫자(컷, 환산점수, 합격 확률, 모집인원 등)를 절대 지어내지 마세요.");
  lines.push("2. formulaVerified가 false인 입결 행은 대학별 공식 환산식이 미확인 상태이므로 '직접 비교 불가'를 유지하고, 컷 차이 계산이나 안정/적정/상향 판정으로 차단을 뚫지 마세요.");
  lines.push("3. 2027 공식 전형 요건과 2026(및 과거) 입결은 자동 연결하지 말고 학년도·전형명을 구분해 설명하세요.");
  lines.push("4. 미확인·미공개 항목은 '미확인/요강 확인 필요'로 그대로 표기하세요.");
  lines.push("");
  lines.push("[대상 대학·학과]");
  lines.push(`- 대학: ${target.displayUniv} (지역: ${target.region || "미표기"}, 캠퍼스: ${target.campus})`);
  lines.push(`- 모집단위: ${target.dept}`);
  lines.push("");
  lines.push("[학생 입력 수치]");
  lines.push(
    `- 내신(${student.scale}등급제): ${student.gpa !== null ? `${student.gpa.toFixed(2)}등급` : "미입력"}${
      student.gpa9Estimate
        ? ` (9등급 비공식 참고 폭: ${student.gpa9Estimate.low.toFixed(2)}~${student.gpa9Estimate.high.toFixed(2)}등급)`
        : ""
    }`
  );
  lines.push(`- 수능 국·수·탐 평균 백분위: ${student.pct !== null ? `${student.pct.toFixed(1)}%` : "미입력"}`);
  const csatEntered = Object.entries(student.csatGrades)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => `${k === "inq1" ? "탐구1" : k === "inq2" ? "탐구2" : AREA_KO[k] || k} ${v}등급`);
  lines.push(`- 과목별 수능 등급(최저 판정용): ${csatEntered.length > 0 ? csatEntered.join(", ") : "미입력"}`);
  lines.push("");
  lines.push(`[2027 공식 전형 요건 요약 — ${official2027.status === "loaded" ? `${official2027.totalTracks}개 전형` : "미수록/미적재"}]`);
  if (official2027.status === "loaded" && official2027.tracks.length > 0) {
    lines.push(
      `- 확인된 공고 모집인원 합계: ${official2027.quotaKnownSum !== null ? `${official2027.quotaKnownSum}명` : "미확인"}${
        official2027.quotaUnknownCount > 0 ? ` (인원 미확인 전형 ${official2027.quotaUnknownCount}개)` : ""
      }`
    );
    for (const tr of official2027.tracks) {
      lines.push(
        `  * [${tr.seasonLabel}${tr.group && tr.group !== "susi" ? ` ${tr.group}군` : ""}] ${tr.trackId} | 확인상태: ${tr.catalogBadge} | 모집인원: ${tr.quotaText} | 반영 과목: ${tr.reflectedSubjectsSummary || "미확인"} | 수능최저: ${tr.csatMinimum.label} (${tr.csatMinimum.ruleSummary}) | 출처 쪽수: ${tr.pdfPagesText || "쪽수 미확인"}${
          tr.requiresRecommendation ? " | 학교장 추천 필수" : ""
        }`
      );
    }
  } else {
    lines.push("- 2027 공식 요건 데이터 미수록 또는 미적재 상태 (입학처 원문 확인 필요)");
  }

  lines.push("");
  lines.push(`[과거 입결 데이터 요약 — 총 ${cutoffs.totalRows}건 | formulaVerified=true ${guardrails.formulaVerifiedCount}건 · 비교 불가 ${guardrails.blockedFormulaFalseCount}건 · 컷 미공개 ${guardrails.pendingNoCutCount}건]`);
  if (cutoffs.allRows.length === 0) {
    lines.push("- 수록된 과거 입결 행 없음");
  } else {
    for (const r of cutoffs.allRows) {
      const mText = r.metrics.length > 0 ? r.metrics.map((m) => `${m.statLabel} ${m.formatted}`).join(" / ") : "컷 미공개";
      lines.push(
        `  * [${r.yearLabel} ${r.kindLabel}] ${r.admissionName}${r.group ? `(${r.group})` : ""} | formulaVerified=${r.formulaVerified} | 비교상태: ${r.tierLabel} | 컷차이: ${
          r.formulaVerified && r.comparable && r.cutDiff !== null ? r.cutDiffText : "산출 차단(비교 불가)"
        } | 공개지표: ${mText} | 경쟁률: ${r.competitionRate !== null ? `${r.competitionRate}:1` : "미공개"} | 모집인원: ${
          r.quota !== null ? `${r.quota}명` : "미공개"
        } | 충원: ${r.waitlistRank !== null ? `${r.waitlistRank}번` : "미공개"}`
      );
    }
  }

  if (judged) {
    lines.push("");
    lines.push(`[입시코치 규칙 기반 1차 판단 요약 (${judged.engine})]`);
    lines.push(`- 종합 상태: ${judged.overallStance.badge} — ${judged.overallStance.headline}`);
    if (judged.tierRationale.length > 0) {
      lines.push("- 근거:");
      judged.tierRationale.forEach((x) => lines.push(`  · ${x}`));
    }
    if (judged.cautions.length > 0) {
      lines.push("- 조심할 점:");
      judged.cautions.forEach((x) => lines.push(`  · ${x}`));
    }
    if (judged.nextChecks.length > 0) {
      lines.push("- 다음 확인할 것:");
      judged.nextChecks.forEach((x) => lines.push(`  · ${x}`));
    }
  }

  lines.push("");
  lines.push("[요청 질문]");
  lines.push("1. 위 검증 데이터와 내가 업로드한 대학 공식 모집요강(있는 경우)을 대조해 지원 전략상의 핵심 포인트를 정리해 주세요.");
  lines.push("2. formulaVerified=false로 비교가 차단된 전형은 내가 대학 환산식을 직접 확인할 때 어떤 항목(반영교과, 진로선택, 수능 반영비율, 영어 감점)부터 확인해야 하는지 체크리스트로 알려 주세요.");
  lines.push("3. 지금 시점에서 학부모·학생이 진학부나 입학처에 물어볼 구체적인 질문 3가지를 만들어 주세요.");

  return lines.join("\n");
}

export { COHORT_SCALE_GUIDE };
