/**
 * 9등급제 공식 석차등급 산출 및 분포 가정 기반 5↔9 평균 등급 추정 순수 모듈
 *
 * [모드 분리 원칙 — P0-03]
 * 1) 공식 석차등급 계산 (9등급제):
 *    - 출처: 교육부 학교생활기록부 9등급제 산출 기준 (누적비율 4/11/23/40/60/77/89/96/100%)
 *    - 무동점: 각 등급 누적 인원 = round(수강자수 × 누적비율)로 반올림해 비교 (예: 178명·20등 -> 19.58 반올림 20명 -> 2등급)
 *    - 동점 경계: 중간석차 = 석차 + (동석차 인원수 - 1) / 2 를 적용해 누적 인원과 비교
 *    - 5등급제: 누적비율(10/34/66/90/100%)은 교육부 2028 개편 확정이나, 세부 동점·반올림 기재요령은
 *      적용 학년 최신 고등학교 학생부 기재요령 확인 전까지 공식 확정 산출로 표기하지 않고 참고 추정으로 분리.
 * 2) 분포 가정에 따른 평균 등급 추정 (5↔9):
 *    - 공식 환산 아님 (앱 추정 모델 app-dist-v1).
 *    - 평균 내신은 개인의 과목별 실제 석차·이수단위 분포를 복원할 수 없으며 통계적 확률구간이 아님.
 */

export const GRADE_9_BANDS = [
  { grade: 1, start: 0, end: 4, width: 4 },
  { grade: 2, start: 4, end: 11, width: 7 },
  { grade: 3, start: 11, end: 23, width: 12 },
  { grade: 4, start: 23, end: 40, width: 17 },
  { grade: 5, start: 40, end: 60, width: 20 },
  { grade: 6, start: 60, end: 77, width: 17 },
  { grade: 7, start: 77, end: 89, width: 12 },
  { grade: 8, start: 89, end: 96, width: 7 },
  { grade: 9, start: 96, end: 100, width: 4 },
];

export const GRADE_5_BANDS = [
  { grade: 1, start: 0, end: 10, width: 10 },
  { grade: 2, start: 10, end: 34, width: 24 },
  { grade: 3, start: 34, end: 66, width: 32 },
  { grade: 4, start: 66, end: 90, width: 24 },
  { grade: 5, start: 90, end: 100, width: 10 },
];

export const COHORT_SCALE_GUIDE =
  "2025년 이후 고교 입학생(2028학년도 대입~): 5등급제 · 2024년 이전 고교 입학생(~2027학년도 대입): 9등급제";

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
 * 주의: 9등급제 단일 과목 공식 석차등급은 인원 반올림·중간석차가 필요하므로 rankToGrades()를 사용할 것.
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
 * 교육부 9등급제 수강자수별 등급 누적 인원표 산출
 * - 각 등급 누적 인원 = round(수강자수 × 누적비율) (소수 첫째 자리 반올림)
 */
export function getGrade9CumulativeHeadcounts(totalStudents) {
  const n = Number(totalStudents);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return null;
  return GRADE_9_BANDS.map((band) => ({
    grade: band.grade,
    cumPct: band.end,
    rawCount: round2((n * band.end) / 100),
    cumCount: band.grade === 9 ? n : roundHalfUp((n * band.end) / 100),
  }));
}

/**
 * 단일 과목 석차·동석차 인원수·수강자수 기반 공식 9등급 산출 (+ 5등급 비공식 참고 구간 분리)
 *
 * @param {number} rank - 석차 (1 이상의 정수)
 * @param {number} totalStudents - 수강자 수 (1 이상의 정수)
 * @param {object} [options]
 * @param {number} [options.tieCount=1] - 동석차 인원수 (1 = 동점 없음)
 * @param {boolean} [options.unrecorded=false] - 석차등급 미기재 과목 여부 (진로선택·체육·예술·소인수 등)
 */
export function rankToGrades(rank, totalStudents, options = {}) {
  if (options?.unrecorded === true) {
    return {
      status: "unrecorded",
      rank: null,
      tieCount: null,
      totalStudents: Number.isInteger(Number(totalStudents)) && Number(totalStudents) > 0 ? Number(totalStudents) : null,
      medianRank: null,
      topPct: null,
      grade9: null,
      isOfficial9: true,
      grade9Rule: "석차등급 미기재 과목(진로선택·체육·예술·소인수 과목 등)은 석차등급을 산출하지 않습니다.",
      grade5: null,
      grade5Official: false,
      grade5Estimate: null,
      reason: "석차등급 미기재 과목은 석차·등급 계산 대상이 아닙니다.",
    };
  }

  if (rank === null || rank === undefined || rank === "" || totalStudents === null || totalStudents === undefined || totalStudents === "") {
    return null;
  }

  const r = Number(rank);
  const n = Number(totalStudents);
  const rawTie = options?.tieCount === undefined || options?.tieCount === null || options?.tieCount === "" ? 1 : Number(options.tieCount);

  if (
    !Number.isFinite(r) ||
    !Number.isFinite(n) ||
    !Number.isFinite(rawTie) ||
    !Number.isInteger(r) ||
    !Number.isInteger(n) ||
    !Number.isInteger(rawTie) ||
    n <= 0 ||
    r <= 0 ||
    r > n ||
    rawTie <= 0 ||
    r + rawTie - 1 > n
  ) {
    return null;
  }

  const tieCount = rawTie;
  const endRank = r + tieCount - 1;
  const medianRank = tieCount > 1 ? round2(r + (tieCount - 1) / 2) : r;
  const headcounts9 = getGrade9CumulativeHeadcounts(n);

  // 동석차가 등급 경계에 걸쳤는지 판별
  let startGrade9 = 9;
  let endGrade9 = 9;
  for (const row of headcounts9) {
    if (r <= row.cumCount) {
      startGrade9 = row.grade;
      break;
    }
  }
  for (const row of headcounts9) {
    if (endRank <= row.cumCount) {
      endGrade9 = row.grade;
      break;
    }
  }
  const tieCrossesBoundary = tieCount > 1 && startGrade9 !== endGrade9;

  // 공식 9등급 판정: 누적 인원 반올림표 + 동점 시 중간석차 적용
  let grade9 = 9;
  let matchedCutoff9 = headcounts9[8];
  for (const row of headcounts9) {
    if (medianRank <= row.cumCount + EPS) {
      grade9 = row.grade;
      matchedCutoff9 = row;
      break;
    }
  }

  const rawTopPct = (medianRank / n) * 100;
  const refGrade5 = percentileToDiscreteGrade(rawTopPct, GRADE_5_BANDS);

  const smallClassNote =
    n <= 13
      ? "수강자 수 13명 이하 과목은 학교·교육과정 규정에 따라 석차등급 미기재(·) 처리될 수 있어요."
      : "";

  const grade9Rule = tieCrossesBoundary
    ? `교육부 9등급제 중간석차 규칙 적용: ${r}등 공동 ${tieCount}명(${r}~${endRank}등)이 경계에 걸쳐 중간석차 ${medianRank}등으로 판정 (${grade9}등급 누적 인원 기준 ${matchedCutoff9.cumCount}명)`
    : `교육부 9등급제 누적 인원 반올림 기준 적용 (${grade9}등급 누적 ${matchedCutoff9.cumPct}% × ${n}명 = ${matchedCutoff9.rawCount} → ${matchedCutoff9.cumCount}명까지)`;

  return {
    status: "calculated",
    rank: r,
    tieCount,
    endRank,
    totalStudents: n,
    medianRank,
    tieCrossesBoundary,
    topPct: round2(rawTopPct),
    grade9,
    isOfficial9: true,
    grade9Rule,
    cutoffHeadcounts9: headcounts9,
    smallClassNote,
    // 5등급제는 적용 학년 최신 고등학교 기재요령 세부 규정 미확인 상태이므로 공식 산출로 표기하지 않음
    grade5: refGrade5,
    grade5Official: false,
    grade5Estimate: {
      grade: refGrade5,
      isOfficial: false,
      label: `${refGrade5}등급 구간 (참고 추정 · 공식 산출 아님)`,
      policyNote:
        "5등급제는 누적비율(10/34/66/90/100%) 기반 단순 참고값이에요. 반올림·동석차 등 세부 산출 규정은 적용 학년의 최신 고등학교 학교생활기록부 기재요령을 확인해야 해요.",
    },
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
 * - 이전 체제의 입력값을 gpaByScale[prevScale]에 보존
 * - 새 체제에 저장된 기존 입력값이 있으면 복원, 없으면 null(재입력 요청) 반환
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
