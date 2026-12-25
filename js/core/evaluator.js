/**
 * 수시·정시 합격선 판정 및 초성 검색 순수 모듈
 * 색깔 판정 4단계 (회장님 확정 사항):
 *   - safe (초록): 교과·정시 "안정" / 학종 "교과선 상위" (학종 '안정' 표현 엄격 금지)
 *   - appropriate (파랑): 교과·정시 "적정" / 학종 "교과선 적정"
 *   - bold (주황): 교과·정시 "소신" / 학종 "교과선 하단"
 *   - reach (빨강): 교과·정시 "상향" / 학종 "도전권"
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";

const EPS = 1e-9;

export const TIER_META = {
  safe: {
    key: "safe",
    label: "안정",
    symbol: "●",
    colorName: "초록",
    shortDesc: "합격 가능성이 높아요",
    order: 1,
  },
  appropriate: {
    key: "appropriate",
    label: "적정",
    symbol: "◆",
    colorName: "파랑",
    shortDesc: "충분히 노려볼 만해요",
    order: 2,
  },
  bold: {
    key: "bold",
    label: "소신",
    symbol: "▲",
    colorName: "주황",
    shortDesc: "조금 도전적인 구간이에요",
    order: 3,
  },
  reach: {
    key: "reach",
    label: "상향",
    symbol: "★",
    colorName: "빨강",
    shortDesc: "많이 도전적인 구간이에요",
    order: 4,
  },
  pending: {
    key: "pending",
    label: "데이터 준비 중",
    symbol: "–",
    colorName: "회색",
    shortDesc: "공식 입결을 확인해 주세요",
    order: 5,
  },
};

/**
 * 학생부종합전형(학종) 전용 판정 라벨 — '안정' 표현 엄격 금지 (계획서 v2 §4.1)
 */
export const HAKJONG_TIER_META = {
  safe: {
    key: "safe",
    label: "교과선 상위",
    symbol: "●",
    colorName: "초록",
    shortDesc: "내신은 여유지만 서류·위계 확인 필수",
    order: 1,
  },
  appropriate: {
    key: "appropriate",
    label: "교과선 적정",
    symbol: "◆",
    colorName: "파랑",
    shortDesc: "성취도·세특·과목 위계가 관건이에요",
    order: 2,
  },
  bold: {
    key: "bold",
    label: "교과선 하단",
    symbol: "▲",
    colorName: "주황",
    shortDesc: "소신 구간 · 서류·세특 강점이 필수예요",
    order: 3,
  },
  reach: {
    key: "reach",
    label: "도전권",
    symbol: "★",
    colorName: "빨강",
    shortDesc: "내신 차이가 커서 많이 도전적인 구간이에요",
    order: 4,
  },
  pending: TIER_META.pending,
};

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * 각 대학 원문 cutLabel을 해석해 카드에 정직한 지표 명칭을 돌려준다.
 * (평균을 50%컷으로, 최저·80%컷을 70%컷으로 과장 표기하지 않음)
 */
export function getCutMetricLabels(row, kind = "susi") {
  const raw = String(row?.cutLabel || "");
  if (kind === "jeongsi") {
    const isSingle = typeof row?.cut50 === "number" && typeof row?.cut70 === "number" && Math.abs(row.cut50 - row.cut70) < EPS;
    const label50 = raw.includes("50%") ? "50%컷 (중간)" : raw.includes("평균") ? "합격자 평균" : "기준선 (상단)";
    let label70 = "70%컷 (합격선)";
    if (raw.includes("최저")) label70 = "최저 (합격선)";
    else if (raw.includes("70%")) label70 = "70%컷 (합격선)";
    else if (raw.includes("평균") && isSingle) label70 = "평균 (단독공개)";
    return { label50, label70, shortCut70: label70.split(" ")[0] };
  }

  const isSingle = typeof row?.cut50 === "number" && typeof row?.cut70 === "number" && Math.abs(row.cut50 - row.cut70) < EPS;
  let label50 = "50%컷 (중간)";
  if (raw.includes("50%")) label50 = "50%컷 (중간)";
  else if (raw.includes("평균")) label50 = "합격자 평균";
  else if (isSingle) label50 = "단독 공개 기준";

  let label70 = "70%컷 (합격선)";
  if (raw.includes("80%")) label70 = "80%컷 (합격선)";
  else if (raw.includes("75%")) label70 = "75%컷 (합격선)";
  else if (raw.includes("최저")) label70 = "최저 (합격선)";
  else if (raw.includes("70%")) label70 = "70%컷 (합격선)";
  else if (raw.includes("평균") && isSingle) label70 = "평균등급 (참고선)";

  return { label50, label70, shortCut70: label70.split(" ")[0] };
}

/**
 * 수시 9등급 환산값 기준 4구간 분류
 * - cut70을 주 합격 기준으로 고정(cut50 > cut70 역전 시에도 diffFromCut70과 모순 방지)
 * - cut50 < cut70(정상 2개 컷): <= cut50 안정(학종: 교과선 상위), <= cut70 적정
 * - cut50 === cut70 또는 cut50 > cut70(단독 컷·평균 역전): cut70 - safeMargin을 상단 기준선으로 적용하여 적정 구간 소멸 및 과대 판정 방지
 */
function classifySusiBy9Grade(studentGrade9, cut50, cut70, isComprehensive) {
  const mainCut = cut70;
  const boldDelta = isComprehensive ? 0.5 : mainCut <= 1.5 + EPS ? 0.15 : 0.25;
  const safeMargin = mainCut <= 1.5 + EPS ? 0.15 : 0.25;

  let safeLine;
  if (typeof cut50 === "number" && Number.isFinite(cut50) && cut50 < mainCut - EPS) {
    safeLine = cut50;
  } else if (mainCut <= 1.0 + EPS) {
    // 1.00 단일 컷(예: 의예과 1.00)은 1.00 입력 시에도 과대 '안정' 판정 대신 '적정' 유지
    safeLine = 0.99;
  } else {
    safeLine = Math.max(1.0, round2(mainCut - safeMargin));
  }

  if (studentGrade9 <= safeLine + EPS) return "safe";
  if (studentGrade9 <= mainCut + EPS) return "appropriate";
  if (studentGrade9 <= round2(mainCut + boldDelta) + EPS) return "bold";
  return "reach";
}

/**
 * 수시 대학·학과 1건 판정
 * @param {number} studentGrade - 입력 내신 등급
 * @param {'5'|'9'} scale - 내신 체제 ('5' 또는 '9')
 * @param {object} row - susi-cutoffs.json의 1행
 */
export function evaluateSusi(studentGrade, scale, row) {
  const isComprehensive = row?.admissionType === "학종";
  const metaTable = isComprehensive ? HAKJONG_TIER_META : TIER_META;
  const numGrade = Number(studentGrade);

  if (!row || typeof row.cut70 !== "number" || !Number.isFinite(row.cut70) || !Number.isFinite(numGrade)) {
    return {
      tier: "pending",
      tierMeta: TIER_META.pending,
      diffFromCut70: null,
      diffText: "공식 입결 데이터 준비 중이에요",
      extraNote: "",
      isComprehensive,
      noSafeAllowed: isComprehensive,
      isBoundary: false,
      barPct: 50,
    };
  }

  const cut50 = typeof row.cut50 === "number" && Number.isFinite(row.cut50) ? row.cut50 : row.cut70;
  const cut70 = row.cut70;
  const isScale5 = String(scale) === "5";
  const clampedInput = isScale5
    ? Math.min(5.0, Math.max(1.0, numGrade))
    : Math.min(9.0, Math.max(1.0, numGrade));

  let compareGrade9 = clampedInput;
  let convertedStudent = null;
  let cut70In5 = null;
  let isBoundary = false;

  if (isScale5) {
    convertedStudent = convert5To9Range(clampedInput);
    compareGrade9 = convertedStudent.mid;
    cut70In5 = convert9To5Range(cut70);
  }

  const tier = classifySusiBy9Grade(compareGrade9, cut50, cut70, isComprehensive);

  if (convertedStudent) {
    const conservativeTier = classifySusiBy9Grade(convertedStudent.high, cut50, cut70, isComprehensive);
    if (metaTable[conservativeTier].order > metaTable[tier].order) {
      isBoundary = true;
    }
  }

  // 양수 = 학생이 합격선보다 좋음(등급 숫자가 작음), 음수 = 학생이 합격선보다 부족함
  const diffFromCut70 = round2(cut70 - compareGrade9);
  const absDiff = Math.abs(diffFromCut70).toFixed(2);
  const { shortCut70 } = getCutMetricLabels(row, "susi");
  let diffText = "";
  if (diffFromCut70 > 0.01) {
    diffText = `작년 기준선(${shortCut70} ${cut70.toFixed(2)})보다 ${absDiff}등급 좋아요`;
  } else if (diffFromCut70 < -0.01) {
    diffText = `작년 기준선(${shortCut70} ${cut70.toFixed(2)})보다 ${absDiff}등급 아쉬워요`;
  } else {
    diffText = `작년 기준선(${shortCut70} ${cut70.toFixed(2)})과 거의 같아요`;
  }

  // 위치 막대(0=많이 부족, 50=합격선, 100=아주 여유)
  const barPct = Math.max(5, Math.min(95, Math.round(50 + diffFromCut70 * 35)));

  const notes = [];
  if (isComprehensive) {
    notes.push("학종은 내신 점수만으로 '안정'을 단정할 수 없어요. 세특·과목 위계·성취도를 꼭 함께 보세요.");
  }
  if (isBoundary) {
    notes.push("5등급 환산 오차에 따라 한 단계 달라질 수 있는 경계 구간이에요.");
  }

  return {
    tier,
    tierMeta: metaTable[tier],
    compareGrade9: round2(compareGrade9),
    convertedStudent,
    cut70In5,
    diffFromCut70,
    diffText,
    extraNote: notes.join(" "),
    isComprehensive,
    noSafeAllowed: isComprehensive,
    isBoundary,
    barPct,
  };
}

/**
 * 정시 대학·학과 1건 판정 (국·수·탐 평균 백분위 기준, 높을수록 우수)
 * @param {number} studentPct - 학생 국수탐 평균 백분위 (0~100)
 * @param {number|null} studentEngGrade - 학생 영어 등급 (1~9)
 * @param {object} row - jeongsi-cutoffs.json의 1행
 */
export function evaluateJeongsi(studentPct, studentEngGrade, row) {
  const numPct = Number(studentPct);
  if (!row || typeof row.cut70 !== "number" || !Number.isFinite(row.cut70) || !Number.isFinite(numPct)) {
    return {
      tier: "pending",
      tierMeta: TIER_META.pending,
      diffFromCut70: null,
      diffText: "공식 입결 데이터 준비 중이에요",
      englishWarning: false,
      englishWarningText: "",
      barPct: 50,
    };
  }

  const pct = Math.min(100, Math.max(0, numPct));
  const cut70 = row.cut70;
  // 정상 50%컷(> cut70)이 있으면 50%컷을 그대로 안정 기준선으로 사용;
  // 단일 공개(cut50 === cut70) 또는 평균 역전(cut50 < cut70)이면 +2.0%p 기준선 적용
  let safeLine;
  if (typeof row.cut50 === "number" && Number.isFinite(row.cut50) && row.cut50 > cut70 + EPS) {
    safeLine = row.cut50;
  } else if (cut70 >= 100 - EPS) {
    safeLine = 100.01;
  } else {
    safeLine = Math.min(100.0, round2(cut70 + 2.0));
  }
  const boldDelta = cut70 >= 95 - EPS ? 1.5 : 2.5;

  let tier;
  if (pct >= safeLine - EPS) {
    tier = "safe";
  } else if (pct >= cut70 - EPS) {
    tier = "appropriate";
  } else if (pct >= round2(cut70 - boldDelta) - EPS) {
    tier = "bold";
  } else {
    tier = "reach";
  }

  const diffFromCut70 = round2(pct - cut70);
  const absDiff = Math.abs(diffFromCut70).toFixed(1);
  const { shortCut70 } = getCutMetricLabels(row, "jeongsi");
  let diffText = "";
  if (diffFromCut70 > 0.05) {
    diffText = `작년 기준선(${shortCut70} ${cut70.toFixed(1)}%)보다 ${absDiff}점 높아요`;
  } else if (diffFromCut70 < -0.05) {
    diffText = `작년 기준선(${shortCut70} ${cut70.toFixed(1)}%)보다 ${absDiff}점 부족해요`;
  } else {
    diffText = `작년 기준선(${shortCut70} ${cut70.toFixed(1)}%)과 거의 같아요`;
  }

  const eng = Number(studentEngGrade);
  let englishWarning = false;
  let englishWarningText = "";
  if (Number.isFinite(eng) && eng >= 1 && eng <= 9) {
    if (typeof row.engAvg === "number" && eng >= row.engAvg + 0.9 - EPS) {
      englishWarning = true;
      englishWarningText = `영어 감점 주의 — 합격자 평균 영어 ${row.engAvg}등급 (내 영어 ${eng}등급)`;
    } else if (eng >= 4) {
      englishWarning = true;
      englishWarningText = `영어 ${eng}등급 — 대학별 영어 감점표를 꼭 확인하세요`;
    } else if (typeof row.engAvg !== "number" && eng >= 3 && cut70 >= 85) {
      englishWarning = true;
      englishWarningText = `영어 ${eng}등급 — 상위권 정시는 영어 3등급 감점이 클 수 있으니 요강을 확인하세요`;
    }
  }

  const barPct = Math.max(5, Math.min(95, Math.round(50 + diffFromCut70 * 5)));

  return {
    tier,
    tierMeta: TIER_META[tier],
    diffFromCut70,
    diffText,
    englishWarning,
    englishWarningText,
    barPct,
  };
}

/**
 * 판정 결과 분포 카운트 집계
 */
export function summarizeTiers(evaluatedList) {
  const counts = { safe: 0, appropriate: 0, bold: 0, reach: 0, total: 0 };
  for (const item of evaluatedList) {
    const t = item.eval ? item.eval.tier : item.tier;
    if (t in counts) {
      counts[t] += 1;
      counts.total += 1;
    }
  }
  return counts;
}

/**
 * 한글 초성 추출 및 부분일치 검색
 */
const CHOSUNG = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
  "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];

export function extractChosung(str) {
  let out = "";
  for (const ch of String(str || "")) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSUNG[Math.floor((code - 0xac00) / 588)];
    } else {
      out += ch.toLowerCase();
    }
  }
  return out;
}

export function matchKoreanSearch(targetText, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const t = String(targetText || "").toLowerCase();
  if (t.includes(q)) return true;
  // 초성만으로 이루어진 검색어 지원
  if (/^[ㄱ-ㅎ\s]+$/.test(q)) {
    const cleanQ = q.replace(/\s+/g, "");
    const cleanCho = extractChosung(t).replace(/\s+/g, "");
    return cleanCho.includes(cleanQ);
  }
  return false;
}
