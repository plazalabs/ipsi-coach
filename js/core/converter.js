/**
 * 교육부 2026 고등학교 학교생활기록부 기재요령 공식 석차등급 산출(9등급제 · 5등급제 분리)
 * 및 분포 가정 기반 5↔9 평균 등급 추정 순수 모듈 (P0-03)
 *
 * [모드 분리 원칙 — P0-03]
 * 1) 공식 석차등급 계산 (단일 과목 석차 · 동석차 · 수강자 수):
 *    - 9등급제 (2015 개정 교육과정 · 2024년 이전 고교 입학생 / ~2027학년도 대입):
 *      출처: 교육부 「2026 고등학교 학교생활기록부 기재요령」 인쇄 136~137쪽
 *      누적비율: 4 / 11 / 23 / 40 / 60 / 77 / 89 / 96 / 100%
 *    - 5등급제 (2022 개정 교육과정 · 2025년 이후 고교 입학생 / 2028학년도 대입~):
 *      출처: 교육부 「2026 고등학교 학교생활기록부 기재요령」 인쇄 104~106쪽
 *      누적비율: 10 / 34 / 66 / 90 / 100%
 *    - 공통 산출 규칙:
 *      (a) 동점이 없거나 동점 그룹이 등급 경계에 걸치지 않는 경우:
 *          각 등급 누적 인원 = round(수강자수 × 누적비율) (소수 첫째 자리 반올림)로 판정.
 *          예: 9등급제 178명·20등 -> 178×11%=19.58 반올림 20명 -> 2등급, 21등 -> 3등급.
 *      (b) 동점 그룹이 등급 경계에 걸친 경우에만:
 *          중간석차 = 석차 + (동석차 인원수 - 1) / 2
 *          중간석차백분율 = (중간석차 / 수강자수) × 100
 *          반올림 인원이 아니라 중간석차백분율을 해당 체제의 누적비율과 직접 비교한다!
 *          (부동소수점 오차 제거를 위해 정수 부등식 (2*r + tieCount - 1) * 100 <= 2 * n * cumPct 사용)
 *          예1: 9등급제 96명·공동 1등 7명 -> 중간석차 4등 -> 4/96=4.166...% (>4%) -> 2등급!
 *          예2: 9등급제 130명·공동 2등 6명 -> 중간석차 4.5등 -> 4.5/130=3.461...% (<=4%) -> 1등급!
 *          예3: 5등급제 96명·공동 1등 19명 -> 중간석차 10등 -> 10/96=10.416...% (>10%) -> 2등급!
 *    - 엄격 입력 계약: 공란·소수(예: 1.5)·0·음수·불가능한 동점 범위(r + tie - 1 > n)에서는
 *      절대 parseInt 절삭이나 이전 정상값 재사용을 하지 않고 산출을 중단하며 오류를 반환한다.
 *
 * 2) 분포 가정에 따른 평균 등급 추정 (5↔9):
 *    - 공식 환산 아님 (앱 추정 모델 app-dist-v1).
 *    - 평균 내신은 개인의 과목별 실제 석차·이수단위 분포를 복원할 수 없으며 통계적 확률구간이 아님.
 */

export const GRADE_9_BANDS = Object.freeze([
  Object.freeze({ grade: 1, start: 0, end: 4, width: 4 }),
  Object.freeze({ grade: 2, start: 4, end: 11, width: 7 }),
  Object.freeze({ grade: 3, start: 11, end: 23, width: 12 }),
  Object.freeze({ grade: 4, start: 23, end: 40, width: 17 }),
  Object.freeze({ grade: 5, start: 40, end: 60, width: 20 }),
  Object.freeze({ grade: 6, start: 60, end: 77, width: 17 }),
  Object.freeze({ grade: 7, start: 77, end: 89, width: 12 }),
  Object.freeze({ grade: 8, start: 89, end: 96, width: 7 }),
  Object.freeze({ grade: 9, start: 96, end: 100, width: 4 }),
]);

export const GRADE_5_BANDS = Object.freeze([
  Object.freeze({ grade: 1, start: 0, end: 10, width: 10 }),
  Object.freeze({ grade: 2, start: 10, end: 34, width: 24 }),
  Object.freeze({ grade: 3, start: 34, end: 66, width: 32 }),
  Object.freeze({ grade: 4, start: 66, end: 90, width: 24 }),
  Object.freeze({ grade: 5, start: 90, end: 100, width: 10 }),
]);

export const MOE_RANK_SPECS = Object.freeze({
  "9": Object.freeze({
    system: "9",
    title: "9등급제 공식 석차등급",
    cohort: "2024년 이전 고교 입학생 (~2027학년도 대입 · 2015 개정 교육과정)",
    regulationVersion: "교육부 2026 고등학교 학교생활기록부 기재요령 (인쇄 136~137쪽)",
    sourceUrl: "https://star.moe.go.kr/afile/fileDownload/HtLmn",
    bands: GRADE_9_BANDS,
  }),
  "5": Object.freeze({
    system: "5",
    title: "5등급제 공식 석차등급",
    cohort: "2025년 이후 고교 입학생 (2028학년도 대입~ · 2022 개정 교육과정)",
    regulationVersion: "교육부 2026 고등학교 학교생활기록부 기재요령 (인쇄 104~106쪽)",
    sourceUrl: "https://star.moe.go.kr/afile/fileDownload/HtLmn",
    bands: GRADE_5_BANDS,
  }),
});

export const COHORT_SCALE_GUIDE =
  "2025년 이후 고교 입학생(2028학년도 대입~ · 2022 개정): 5등급제 · 2024년 이전 고교 입학생(~2027학년도 대입 · 2015 개정): 9등급제";

export const ESTIMATE_MODEL_INFO = Object.freeze({
  version: "app-dist-v1",
  isOfficial: false,
  officialNotice: "공식 환산 아님",
  isProbabilityInterval: false,
  description: "분포 가정에 따른 평균 등급 추정 모델(연속 구간 선형 보간 + 대칭 사인 오차폭)",
  limitations:
    "평균 내신은 과목별 실제 석차·이수단위 분포를 복원할 수 없으며, 제시된 범위는 통계적 신뢰·확률구간이 아닌 단순 참고 폭이에요.",
});

const EPS = 1e-9;

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round2(val) {
  return Math.round(val * 100) / 100;
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

/**
 * 표준 반올림(0.5 이상 올림) — 부동소수점 오차 보정 포함
 */
function roundHalfUp(val) {
  return Math.floor(val + 0.5 + 1e-12);
}

/**
 * 상위 누적 백분위(0~100%, 낮을수록 우수) -> 단순 비율 기준 정수 등급(1~9 또는 1~5)
 */
export function percentileToDiscreteGrade(topPct, bands) {
  const num = Number(topPct);
  if (!Number.isFinite(num) || !Array.isArray(bands) || bands.length === 0) {
    return null;
  }
  const p = clamp(num, 0, 100);
  for (const band of bands) {
    if (p <= band.end + EPS) return band.grade;
  }
  return bands[bands.length - 1].grade;
}

/**
 * 수강자 수 기준 등급 누적 인원표 산출 (소수 첫째 자리 반올림)
 */
export function getCumulativeHeadcounts(totalStudents, bands) {
  const n = Number(totalStudents);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0 || !Array.isArray(bands) || bands.length === 0) {
    return null;
  }
  const lastGrade = bands[bands.length - 1].grade;
  return bands.map((band) => ({
    grade: band.grade,
    cumPct: band.end,
    rawCount: round2((n * band.end) / 100),
    cumCount: band.grade === lastGrade ? n : roundHalfUp((n * band.end) / 100),
  }));
}

export function getGrade9CumulativeHeadcounts(totalStudents) {
  return getCumulativeHeadcounts(totalStudents, GRADE_9_BANDS);
}

export function getGrade5CumulativeHeadcounts(totalStudents) {
  return getCumulativeHeadcounts(totalStudents, GRADE_5_BANDS);
}

/**
 * 양의 정수 엄격 파서 — 소수("1.5"), 공란(""), 0, 음수, 공백 외 문자 모두 거부 (parseInt 절삭 금지)
 */
function parseStrictPositiveInt(raw) {
  if (raw === null || raw === undefined) return { ok: false, reason: "empty" };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false, reason: "not_number" };
    if (!Number.isInteger(raw)) return { ok: false, reason: "decimal" };
    if (raw <= 0) return { ok: false, reason: "non_positive" };
    return { ok: true, value: raw };
  }
  const str = String(raw).trim();
  if (str === "") return { ok: false, reason: "empty" };
  if (/^-?\d+\.\d+$/.test(str)) return { ok: false, reason: "decimal" };
  if (!/^[+-]?\d+$/.test(str)) return { ok: false, reason: "not_number" };
  const num = Number(str);
  if (!Number.isSafeInteger(num)) return { ok: false, reason: "not_number" };
  if (num <= 0) return { ok: false, reason: "non_positive" };
  return { ok: true, value: num };
}

/**
 * UI · 계산 모듈 공용 엄격 석차 입력 검증 계약 (P0-03)
 * - 공란, 소수(1.5), 0, 음수, 불가능한 동점 범위에서 산출 중단 및 필드별 오류 반환
 */
export function validateRankInputs(rankRaw, totalRaw, tieRaw = 1) {
  const errors = {};
  const rCheck = parseStrictPositiveInt(rankRaw);
  const tCheck = parseStrictPositiveInt(tieRaw === undefined || tieRaw === null ? 1 : tieRaw);
  const nCheck = parseStrictPositiveInt(totalRaw);

  if (!rCheck.ok) {
    errors.rank =
      rCheck.reason === "decimal"
        ? `석차(등수)는 소수점 없는 정수만 입력할 수 있어요 (입력값: ${String(rankRaw).trim()}).`
        : rCheck.reason === "empty"
          ? "내 석차(등수)를 입력해 주세요."
          : "내 석차(등수)는 1 이상의 정수여야 해요.";
  }

  if (!tCheck.ok) {
    errors.tieCount =
      tCheck.reason === "decimal"
        ? `동석차 인원수는 소수점 없는 정수만 입력할 수 있어요 (입력값: ${String(tieRaw).trim()}).`
        : tCheck.reason === "empty"
          ? "동석차 인원수를 입력해 주세요 (동점이 없으면 1)."
          : "동석차 인원수는 1 이상의 정수여야 해요.";
  }

  if (!nCheck.ok) {
    errors.total =
      nCheck.reason === "decimal"
        ? `수강자 수는 소수점 없는 정수만 입력할 수 있어요 (입력값: ${String(totalRaw).trim()}).`
        : nCheck.reason === "empty"
          ? "과목 수강자 수를 입력해 주세요."
          : "과목 수강자 수는 1 이상의 정수여야 해요.";
  }

  if (Object.keys(errors).length > 0) {
    const firstMsg = errors.rank || errors.tieCount || errors.total;
    return { valid: false, errors, message: firstMsg };
  }

  const r = rCheck.value;
  const tieCount = tCheck.value;
  const n = nCheck.value;

  if (r > n) {
    errors.rank = `석차(${r}등)가 수강자 수(${n}명)보다 클 수 없어요.`;
    return { valid: false, errors, message: errors.rank };
  }

  const endRank = r + tieCount - 1;
  if (endRank > n) {
    errors.tieCount = `동점 범위(${r}등부터 공동 ${tieCount}명 = ${endRank}등까지)가 수강자 수(${n}명)를 넘을 수 없어요.`;
    return { valid: false, errors, message: errors.tieCount };
  }

  return {
    valid: true,
    rank: r,
    tieCount,
    total: n,
    endRank,
    errors: {},
    message: null,
  };
}

/**
 * 5↔9 평균 내신 엄격 입력 검증 (공란·문자·범위 초과 시 조용한 보정/재사용 금지)
 */
export function validateAverageGradeInput(raw, scale) {
  const isScale5 = String(scale) === "5";
  const max = isScale5 ? 5.0 : 9.0;
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { valid: false, message: `${isScale5 ? "5" : "9"}등급제 평균 내신(1.00 ~ ${max.toFixed(2)})을 입력해 주세요.` };
  }
  const str = String(raw).trim();
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(str)) {
    return { valid: false, message: `숫자 형식이 올바르지 않아요 (입력값: ${str}).` };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 1.0 - EPS || num > max + EPS) {
    return {
      valid: false,
      message: `${isScale5 ? "5" : "9"}등급제 평균 내신은 1.00 ~ ${max.toFixed(2)} 범위로 입력해 주세요 (입력값: ${str}).`,
    };
  }
  return { valid: true, value: round2(num), message: null };
}

/**
 * 단일 체제(9등급제 또는 5등급제) 공식 석차등급 판정 엔진 (교육부 2026 기재요령)
 * - 경계 비걸침 / 무동점: 누적 인원 반올림표(cumCount) 기준
 * - 경계 걸친 동점 그룹: 중간석차백분율((r + (tie - 1)/2) / n × 100)을 누적비율(cumPct)과 정확 비교
 */
function computeOfficialGradeForSystem(r, tieCount, n, systemKey) {
  const spec = MOE_RANK_SPECS[systemKey];
  const bands = spec.bands;
  const headcounts = getCumulativeHeadcounts(n, bands);
  const endRank = r + tieCount - 1;
  const medianRank = tieCount > 1 ? round2(r + (tieCount - 1) / 2) : r;
  const medianPctExact = (medianRank / n) * 100;

  let startGrade = bands[bands.length - 1].grade;
  let endGrade = bands[bands.length - 1].grade;
  for (const row of headcounts) {
    if (r <= row.cumCount) {
      startGrade = row.grade;
      break;
    }
  }
  for (const row of headcounts) {
    if (endRank <= row.cumCount) {
      endGrade = row.grade;
      break;
    }
  }

  const tieCrossesBoundary = tieCount > 1 && startGrade !== endGrade;

  let grade = bands[bands.length - 1].grade;
  let matchedCutoff = headcounts[headcounts.length - 1];
  let method = "headcount_rounding";

  if (tieCrossesBoundary) {
    // 경계를 걸친 동점 그룹: 중간석차백분율을 누적 비율과 정확 정수 부등식으로 비교
    // (r + (tieCount - 1)/2) / n * 100 <= band.end  <=>  (2*r + tieCount - 1) * 100 <= 2 * n * band.end
    method = "median_rank_percentile";
    const lhs = (2 * r + tieCount - 1) * 100;
    for (let i = 0; i < bands.length; i++) {
      const rhs = 2 * n * bands[i].end;
      if (lhs <= rhs) {
        grade = bands[i].grade;
        matchedCutoff = headcounts[i];
        break;
      }
    }
  } else {
    grade = startGrade;
    matchedCutoff = headcounts.find((c) => c.grade === grade) || headcounts[headcounts.length - 1];
  }

  const ruleText = tieCrossesBoundary
    ? `${spec.regulationVersion} 적용(경계 동점 중간석차백분율 규칙): ${r}등 공동 ${tieCount}명(${r}~${endRank}등)이 ${startGrade}·${endGrade}등급 경계에 걸쳐 중간석차 ${medianRank}등 → 중간석차백분율 ${round2(medianPctExact).toFixed(2)}%를 누적비율 기준(${grade}등급 ~${matchedCutoff.cumPct}%)과 비교해 ${grade}등급 산출`
    : `${spec.regulationVersion} 적용(누적 인원 반올림 규칙): ${grade}등급 누적 ${matchedCutoff.cumPct}% × ${n}명 = ${matchedCutoff.rawCount} → 반올림 ${matchedCutoff.cumCount}명까지`;

  return {
    system: systemKey,
    grade,
    isOfficial: true,
    method,
    startGrade,
    endGrade,
    tieCrossesBoundary,
    medianRank,
    medianPct: round2(medianPctExact),
    matchedCutoff,
    cutoffHeadcounts: headcounts,
    ruleText,
    cohort: spec.cohort,
    regulationVersion: spec.regulationVersion,
    sourceUrl: spec.sourceUrl,
  };
}

/**
 * 단일 과목 석차·동석차 인원수·수강자수 기반 공식 석차등급 산출 (9등급제 & 5등급제 대상·고시 분리)
 *
 * @param {number|string} rank - 석차 (1 이상의 정수)
 * @param {number|string} totalStudents - 수강자 수 (1 이상의 정수)
 * @param {object} [options]
 * @param {number|string} [options.tieCount=1] - 동석차 인원수 (1 = 동점 없음)
 * @param {boolean} [options.unrecorded=false] - 석차등급 미기재 과목 여부 (진로선택·체육·예술·소인수 등)
 * @param {"9"|"5"} [options.gradeSystem="9"] - 주 표시 대상 체제 ("9" = 2015 개정 / "5" = 2022 개정)
 * @param {boolean} [options.returnInvalidObject=false] - true이면 오류 시 null 대신 상세 invalid 객체 반환
 */
export function rankToGrades(rank, totalStudents, options = {}) {
  const gradeSystem = options?.gradeSystem === "5" ? "5" : "9";

  if (options?.unrecorded === true) {
    const parsedN = parseStrictPositiveInt(totalStudents);
    return {
      status: "unrecorded",
      gradeSystem,
      rank: null,
      tieCount: null,
      totalStudents: parsedN.ok ? parsedN.value : null,
      medianRank: null,
      topPct: null,
      grade9: null,
      isOfficial9: true,
      grade9Rule: "석차등급 미기재 과목(진로선택·체육·예술·소인수 과목 등)은 석차등급을 산출하지 않습니다.",
      grade5: null,
      isOfficial5: true,
      grade5Official: true,
      grade5Rule: "석차등급 미기재 과목(사회·과학 융합선택 일부·체육·예술·소인수 등)은 석차등급을 산출하지 않습니다.",
      grade5Estimate: null,
      reason: "석차등급 미기재 과목은 석차·등급 계산 대상이 아닙니다.",
    };
  }

  const tieRaw = options?.tieCount === undefined ? 1 : options.tieCount;
  const check = validateRankInputs(rank, totalStudents, tieRaw);
  if (!check.valid) {
    if (options?.returnInvalidObject === true) {
      return {
        status: "invalid",
        gradeSystem,
        errors: check.errors,
        error: check.message,
        grade9: null,
        grade5: null,
      };
    }
    return null;
  }

  const { rank: r, tieCount, total: n, endRank } = check;
  const official9 = computeOfficialGradeForSystem(r, tieCount, n, "9");
  const official5 = computeOfficialGradeForSystem(r, tieCount, n, "5");
  const active = gradeSystem === "5" ? official5 : official9;

  const smallClassNote =
    n <= 13
      ? "수강자 수 13명 이하 과목은 학교·교육과정 규정에 따라 석차등급 미기재(·) 처리될 수 있어요."
      : "";

  return {
    status: "calculated",
    gradeSystem,
    rank: r,
    tieCount,
    endRank,
    totalStudents: n,
    medianRank: active.medianRank,
    tieCrossesBoundary: active.tieCrossesBoundary,
    tieCrossesBoundary9: official9.tieCrossesBoundary,
    tieCrossesBoundary5: official5.tieCrossesBoundary,
    topPct: active.medianPct,
    // 9등급제 공식 (교육부 2026 기재요령 인쇄 136~137쪽 · 2015 개정 · ~2027 대입)
    grade9: official9.grade,
    isOfficial9: true,
    grade9Method: official9.method,
    grade9Rule: official9.ruleText,
    grade9Cohort: official9.cohort,
    grade9Regulation: official9.regulationVersion,
    cutoffHeadcounts9: official9.cutoffHeadcounts,
    // 5등급제 공식 (교육부 2026 기재요령 인쇄 104~106쪽 · 2022 개정 · 2028 대입~)
    grade5: official5.grade,
    isOfficial5: true,
    grade5Official: true,
    grade5Method: official5.method,
    grade5Rule: official5.ruleText,
    grade5Cohort: official5.cohort,
    grade5Regulation: official5.regulationVersion,
    cutoffHeadcounts5: official5.cutoffHeadcounts,
    grade5Estimate: {
      grade: official5.grade,
      isOfficial: true,
      label: `${official5.grade}등급 (5등급제 공식 · 2022 개정 교육과정)`,
      policyNote: `${official5.regulationVersion} (${official5.cohort}) 기준 산출 결과예요.`,
    },
    official9,
    official5,
    activeOfficial: active,
    smallClassNote,
  };
}

/**
 * 연속 보간 앵커 (분포 가정 기반 평균 등급 추정 모델 app-dist-v1 — 공식 환산 아님)
 */
const ANCHORS_5 = [
  { g: 1.0, p: 5.0 },
  { g: 1.5, p: 10.0 },
  { g: 2.0, p: 22.0 },
  { g: 2.5, p: 34.0 },
  { g: 3.0, p: 50.0 },
  { g: 3.5, p: 66.0 },
  { g: 4.0, p: 78.0 },
  { g: 4.5, p: 90.0 },
  { g: 5.0, p: 95.0 },
];

const ANCHORS_9 = [
  { g: 1.0, p: 2.0 },
  { g: 1.5, p: 4.0 },
  { g: 2.0, p: 7.5 },
  { g: 2.5, p: 11.0 },
  { g: 3.0, p: 17.0 },
  { g: 3.5, p: 23.0 },
  { g: 4.0, p: 31.5 },
  { g: 4.5, p: 40.0 },
  { g: 5.0, p: 50.0 },
  { g: 5.5, p: 60.0 },
  { g: 6.0, p: 68.5 },
  { g: 6.5, p: 77.0 },
  { g: 7.0, p: 83.0 },
  { g: 7.5, p: 89.0 },
  { g: 8.0, p: 92.5 },
  { g: 8.5, p: 96.0 },
  { g: 9.0, p: 98.0 },
];

function interpolate(x, anchors, fromKey, toKey) {
  if (x <= anchors[0][fromKey]) return anchors[0][toKey];
  const last = anchors[anchors.length - 1];
  if (x >= last[fromKey]) return last[toKey];
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (x >= a[fromKey] && x <= b[fromKey]) {
      const ratio = (x - a[fromKey]) / (b[fromKey] - a[fromKey]);
      return a[toKey] + ratio * (b[toKey] - a[toKey]);
    }
  }
  return last[toKey];
}

function smoothSpread5(pctMid) {
  return 3.0 + 4.5 * Math.sin((Math.PI * pctMid) / 100);
}

function smoothSpread9(pctMid) {
  return 2.0 + 3.5 * Math.sin((Math.PI * pctMid) / 100);
}

/**
 * 5등급제 평균 내신(1.00~5.00) -> 분포 가정에 따른 9등급제 추정 범위 (공식 환산 아님)
 */
export function convert5To9Range(grade5) {
  const num = Number(grade5);
  const g5 = clamp(Number.isFinite(num) ? num : 3.0, 1.0, 5.0);
  const pctMid = interpolate(g5, ANCHORS_5, "g", "p");
  const spreadPct = smoothSpread5(pctMid);
  const pctLow = clamp(pctMid - spreadPct, 0.5, 99.0);
  const pctHigh = clamp(pctMid + spreadPct, 1.0, 99.5);

  const g9Low = clamp(interpolate(pctLow, ANCHORS_9, "p", "g"), 1.0, 9.0);
  const g9Mid = clamp(interpolate(pctMid, ANCHORS_9, "p", "g"), 1.0, 9.0);
  const g9High = clamp(interpolate(pctHigh, ANCHORS_9, "p", "g"), 1.0, 9.0);

  return {
    inputGrade5: round2(g5),
    inputScale: "5등급제",
    targetScale: "9등급제",
    isOfficial: false,
    officialNotice: ESTIMATE_MODEL_INFO.officialNotice,
    modelVersion: ESTIMATE_MODEL_INFO.version,
    isProbabilityInterval: false,
    pctLow: round1(pctLow),
    pctMid: round1(pctMid),
    pctHigh: round1(pctHigh),
    low: round2(Math.min(g9Low, g9Mid)),
    mid: round2(g9Mid),
    high: round2(Math.max(g9High, g9Mid)),
    discreteBand5: GRADE_5_BANDS[clamp(Math.round(g5) - 1, 0, 4)],
    limitations: ESTIMATE_MODEL_INFO.limitations,
    note: "공식 환산 아님(모델 app-dist-v1). 평균 내신은 과목별 실제 석차 분포를 복원하지 못하며 통계적 확률구간이 아닌 단순 참고 폭이에요.",
  };
}

/**
 * 9등급제 평균 내신(1.00~9.00) -> 분포 가정에 따른 5등급제 추정 범위 (공식 환산 아님)
 */
export function convert9To5Range(grade9) {
  const num = Number(grade9);
  const g9 = clamp(Number.isFinite(num) ? num : 5.0, 1.0, 9.0);
  const pctMid = interpolate(g9, ANCHORS_9, "g", "p");
  const spreadPct = smoothSpread9(pctMid);
  const pctLow = clamp(pctMid - spreadPct, 0.5, 99.0);
  const pctHigh = clamp(pctMid + spreadPct, 1.0, 99.5);

  const g5Low = clamp(interpolate(pctLow, ANCHORS_5, "p", "g"), 1.0, 5.0);
  const g5Mid = clamp(interpolate(pctMid, ANCHORS_5, "p", "g"), 1.0, 5.0);
  const g5High = clamp(interpolate(pctHigh, ANCHORS_5, "p", "g"), 1.0, 5.0);

  return {
    inputGrade9: round2(g9),
    inputScale: "9등급제",
    targetScale: "5등급제",
    isOfficial: false,
    officialNotice: ESTIMATE_MODEL_INFO.officialNotice,
    modelVersion: ESTIMATE_MODEL_INFO.version,
    isProbabilityInterval: false,
    pctLow: round1(pctLow),
    pctMid: round1(pctMid),
    pctHigh: round1(pctHigh),
    low: round2(Math.min(g5Low, g5Mid)),
    mid: round2(g5Mid),
    high: round2(Math.max(g5High, g5Mid)),
    discreteBand9: GRADE_9_BANDS[clamp(Math.round(g9) - 1, 0, 8)],
    limitations: ESTIMATE_MODEL_INFO.limitations,
    note: "공식 환산 아님(모델 app-dist-v1). 과거 9등급 입결을 5등급 위치로 가늠하는 참고 범위이며, 실제 대학 반영 과목·석차 분포를 복원하지 못해요.",
  };
}

/**
 * 등급제 전환 시 기존 숫자의 조용한 재사용을 방지하는 순수 헬퍼 (P0-03)
 */
export function switchGradeScale(state, nextScale) {
  const target = nextScale === "9" ? "9" : "5";
  const prev = state.scale === "9" ? "9" : "5";
  const gpaByScale = {
    "5": state.gpaByScale?.["5"] ?? (prev === "5" ? state.gpa : null),
    "9": state.gpaByScale?.["9"] ?? (prev === "9" ? state.gpa : null),
  };

  if (prev === target) {
    return { scale: target, gpa: state.gpa, gpaByScale, needsReinput: state.gpa == null };
  }

  gpaByScale[prev] = typeof state.gpa === "number" && Number.isFinite(state.gpa) ? state.gpa : null;
  const restored = typeof gpaByScale[target] === "number" && Number.isFinite(gpaByScale[target]) ? gpaByScale[target] : null;
  return {
    scale: target,
    gpa: restored,
    gpaByScale,
    needsReinput: restored === null,
  };
}
