/**
 * 9등급제 ↔ 5등급제 석차 백분위 기반 양방향 환산 순수 모듈
 * 출처: 교육부 2028 대입제도 개편 확정안 (신뢰등급 A)
 * - 5등급제 누적 비율: 10% / 34% / 66% / 90% / 100%
 * - 9등급제 누적 비율: 4% / 11% / 23% / 40% / 60% / 77% / 89% / 96% / 100%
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
 * 상위 누적 백분위(0~100%, 낮을수록 우수) -> 정수 등급(1~9 또는 1~5)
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
 * 단일 과목 석차 + 수강자 수 -> 상위 백분위, 5등급, 9등급
 * 경계 판정은 반올림 전 정확한 (rank / totalStudents) * 100 비율로 수행한다.
 */
export function rankToGrades(rank, totalStudents) {
  const r = Number(rank);
  const n = Number(totalStudents);
  if (
    !Number.isFinite(r) ||
    !Number.isFinite(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(n) ||
    n <= 0 ||
    r <= 0 ||
    r > n
  ) {
    return null;
  }
  const rawTopPct = (r / n) * 100;
  return {
    rank: r,
    totalStudents: n,
    topPct: round2(rawTopPct),
    grade5: percentileToDiscreteGrade(rawTopPct, GRADE_5_BANDS),
    grade9: percentileToDiscreteGrade(rawTopPct, GRADE_9_BANDS),
  };
}

/**
 * 연속 보간 앵커: 교육부 확정 누적 비율의 각 정수 등급 중앙값 및 반등급 경계값 (100% 대칭)
 * - 5등급제: 1등급 중앙 5% / 경계 10% / 2등급 중앙 22% / 경계 34% / 3등급 중앙 50% ...
 * - 9등급제: 1등급 중앙 2% / 경계 4% / 2등급 중앙 7.5% / 경계 11% / 3등급 중앙 17% ...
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

/**
 * 연속·대칭 오차 폭 함수 (기울기 |ds/dp| < 0.15 << 1 → low/mid/high 전 구간 단조 증가 보장)
 */
function smoothSpread5(pctMid) {
  return 3.0 + 4.5 * Math.sin((Math.PI * pctMid) / 100);
}

function smoothSpread9(pctMid) {
  return 2.0 + 3.5 * Math.sin((Math.PI * pctMid) / 100);
}

/**
 * 5등급제 평균 내신(1.00~5.00) -> 추정 석차 백분위 구간 & 9등급제 추정 구간
 * 단일값 단정 금지: 반드시 low(유리) / mid(중앙) / high(보수) 구간을 함께 반환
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
    pctLow: round1(pctLow),
    pctMid: round1(pctMid),
    pctHigh: round1(pctHigh),
    low: round2(Math.min(g9Low, g9Mid)),
    mid: round2(g9Mid),
    high: round2(Math.max(g9High, g9Mid)),
    discreteBand5: GRADE_5_BANDS[clamp(Math.round(g5) - 1, 0, 4)],
    note: "5등급제는 한 등급 폭이 넓어(2등급 24%p) 과목별 석차에 따라 9등급 기준 ±0.5~1.0등급 차이가 날 수 있어요.",
  };
}

/**
 * 9등급제 평균 내신(1.00~9.00) -> 추정 석차 백분위 구간 & 5등급제 추정 구간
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
    pctLow: round1(pctLow),
    pctMid: round1(pctMid),
    pctHigh: round1(pctHigh),
    low: round2(Math.min(g5Low, g5Mid)),
    mid: round2(g5Mid),
    high: round2(Math.max(g5High, g5Mid)),
    discreteBand9: GRADE_9_BANDS[clamp(Math.round(g9) - 1, 0, 8)],
    note: "과거 9등급 입결을 5등급으로 바꾼 추정 구간이에요. 대학마다 반영 과목이 달라 ±0.2~0.4등급 차이가 날 수 있어요.",
  };
}
