/**
 * 전형별 생기부 가이드 및 정시 문항 시나리오 역추정 (bottomup.js 공용)
 */

export const QUESTION_SCENARIO_MODEL = Object.freeze({
  version: "jeongsi-q-scenario-v1",
  maxKor: 6,
  maxMath: 6,
  maxTotal: 12,
  isVerified: false,
  assumptions:
    "문제당 백분위 환산은 추정치예요. 국·수 각 최대 +6문항(총 12문항) 범위 내에서 백분위 구간별 고정 증가폭을 가정한 가상 참고 시나리오이며, 실제 수능 난이도·배점·표준점수·대학별 반영비율에 따라 달라지므로 지원 적격이나 합격 판단이 아니에요.",
});

export const SAENGGIBU_GUIDES = {
  교과: {
    id: "교과",
    title: "학생부교과 전형",
    importance: "보통 (출결·기본 충실)",
    badgeTone: "above",
    oneLiner: "교과 내신 성적이 핵심이에요. 단, 대학마다 반영 교과·진로선택 반영·수능최저가 다르므로 요강을 확인하세요.",
    mustDo: [
      "지각·조퇴·결석(미인정)이 생기지 않게 출결을 관리해요.",
      "수행평가와 지필고사 성적을 끝까지 챙겨 교과 등급을 유지해요.",
      "일부 대학은 교과전형에도 이수과목·교과 정성평가를 반영하므로 목표 대학 모집요강을 확인하세요.",
    ],
    efficiencyTip: "대학별 반영교과와 진로선택 반영 방식, 수능최저 충족 여부를 모집요강에서 먼저 확인하세요.",
  },
  학종: {
    id: "학종",
    title: "학생부종합 전형 (학종)",
    importance: "매우 중요 (핵심 평가)",
    badgeTone: "near",
    oneLiner: "생기부(이수과목·세특·진로 연계)와 성취도를 종합 평가해요. 공개된 내신 등급은 단순 참고 지표예요.",
    mustDo: [
      "목표 계열·학과와 연결된 권장과목(학교 개설 과목 범위 내)을 확인해 선택해요.",
      "수업 발표나 탐구 보고서를 희망 진로와 자연스럽게 연결해 세특에 남도록 준비해요.",
      "1학년 → 2학년 → 3학년으로 관심 주제가 심화되는 흐름을 유지해요.",
    ],
    efficiencyTip: "세특·수행평가에 과도한 시간을 쓰다 내신이 흔들리지 않도록 균형을 지키세요.",
  },
  논술: {
    id: "논술",
    title: "논술 전형",
    importance: "낮음 (시험·수능최저 핵심)",
    badgeTone: "below_near",
    oneLiner: "대학별 논술고사와 수능최저학력기준이 핵심이에요. 내신 컷은 참고용이에요.",
    mustDo: [
      "목표 대학 입학처에 공개된 최근 기출문제와 모의논술 해설을 확인해요.",
      "전형별 수능최저학력기준 충족 여부를 먼저 점검해요.",
      "기본 출결과 학교생활 성실도를 유지해요.",
    ],
    efficiencyTip: "대학별 출제 유형(인문·수리·약술형)이 완전히 다르므로 입학처 기출을 기준으로 준비하세요.",
  },
  정시: {
    id: "정시",
    title: "정시 (수능) 전형",
    importance: "낮음 (일부 대학 교과평가만 확인)",
    badgeTone: "pending",
    oneLiner: "수능 영역별 환산점수가 핵심이에요. 단, 서울대·고려대 등 일부 대학은 정시 교과평가를 함께 반영해요.",
    mustDo: [
      "목표 대학 모집요강에서 국·수·탐 반영비율, 탐구 과목 수, 영어 환산표, 가산점을 확인해요.",
      "정시 교과평가 반영 대학 지원 시 해당 대학의 교과이수 기준을 요강에서 확인해요.",
      "2028학년도 수능 대상자는 통합사회·통합과학 반영 계획을 대학별 최종 요강으로 확인하세요.",
    ],
    efficiencyTip: "단순 평균 백분위보다 대학별 환산점수 계산식과 필수 응시 조건을 우선 확인하세요.",
  },
};

export const SUSI_UPGRADE_DISCLAIMER =
  "과목당 등급 상향에 따른 평균 내신 변화는 일반고 주요 교과 이수단위(국·수·영 각 약 20% 비중)를 가정한 가상 참고 시나리오예요. 실제 대학별 반영교과와 환산공식에 따라 결과는 달라지며, 합격 판단이 아니에요.";

export const JEONGSI_QUESTION_DISCLAIMER = QUESTION_SCENARIO_MODEL.assumptions;

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

export function estimateUpgradedGpa(currentGpa, scale, upgrades = {}) {
  const numGpa = Number(currentGpa);
  const isScale5 = String(scale) === "5";
  const maxGpa = isScale5 ? 5.0 : 9.0;
  const clampedCur = Number.isFinite(numGpa) ? Math.min(maxGpa, Math.max(1.0, numGpa)) : isScale5 ? 2.5 : 4.11;

  const kor = Math.max(0, Math.min(2, Number(upgrades.kor || 0)));
  const math = Math.max(0, Math.min(2, Number(upgrades.math || 0)));
  const eng = Math.max(0, Math.min(2, Number(upgrades.eng || 0)));
  const totalSteps = kor + math + eng;

  const stepWeight = isScale5 ? 0.11 : 0.2;
  const rawDelta = round2(totalSteps * stepWeight);
  const upgradedGpa = round2(Math.max(1.0, clampedCur - rawDelta));
  const actualDelta = round2(clampedCur - upgradedGpa);

  return {
    scale: isScale5 ? "5" : "9",
    currentGpa: round2(clampedCur),
    upgradedGpa,
    delta: actualDelta,
    upgrades: { kor, math, eng },
    totalSteps,
    stepWeight,
    isEstimate: true,
    isUnverifiedScenario: true,
    disclaimer: SUSI_UPGRADE_DISCLAIMER,
  };
}

export function estimateJeongsiGainFromQuestions(currentPct, extraKor = 0, extraMath = 0) {
  const numPct = Number(currentPct);
  const basePct = Number.isFinite(numPct) ? Math.min(100, Math.max(0, numPct)) : 75.0;
  const korQ = Math.max(0, Math.min(QUESTION_SCENARIO_MODEL.maxKor, Math.round(Number(extraKor || 0))));
  const mathQ = Math.max(0, Math.min(QUESTION_SCENARIO_MODEL.maxMath, Math.round(Number(extraMath || 0))));
  const upperCap = Math.max(99.5, basePct);
  let pct = basePct;

  function addStep(subject) {
    let delta;
    if (pct < 50) delta = subject === "math" ? 1.1 : 0.8;
    else if (pct < 85) delta = subject === "math" ? 1.0 : 0.7;
    else if (pct < 95) delta = subject === "math" ? 0.8 : 0.5;
    else delta = subject === "math" ? 0.5 : 0.3;
    pct = Math.max(basePct, Math.min(upperCap, pct + delta));
  }

  for (let i = 0; i < korQ; i++) addStep("kor");
  for (let i = 0; i < mathQ; i++) addStep("math");

  const upgradedPct = Math.max(round1(basePct), round1(pct));
  const gainPct = Math.max(0, round1(upgradedPct - round1(basePct)));
  return {
    currentPct: round1(basePct),
    upgradedPct,
    gainPct,
    extraKor: korQ,
    extraMath: mathQ,
    totalQuestions: korQ + mathQ,
    isEstimate: true,
    disclaimer: JEONGSI_QUESTION_DISCLAIMER,
  };
}

export function estimateQuestionsNeededForPctGap(currentPct, targetPct) {
  const cur = Math.min(100, Math.max(0, Number(currentPct) || 0));
  const tgt = Math.min(100, Math.max(0, Number(targetPct) || 0));
  const pctGap = round1(Math.max(0, tgt - cur));

  if (cur >= tgt - 0.05) {
    return {
      status: "already_at_or_above",
      reachableInModel: true,
      pctGap: 0,
      extraKor: 0,
      extraMath: 0,
      totalQuestions: 0,
      estimatedPct: round1(cur),
      maxModelPct: estimateJeongsiGainFromQuestions(cur, QUESTION_SCENARIO_MODEL.maxKor, QUESTION_SCENARIO_MODEL.maxMath).upgradedPct,
      message: "목표 백분위와 같거나 높은 구간이에요(참고 시나리오).",
      modelVersion: QUESTION_SCENARIO_MODEL.version,
      isEstimate: true,
      isUnverifiedScenario: true,
    };
  }

  const maxEst = estimateJeongsiGainFromQuestions(cur, QUESTION_SCENARIO_MODEL.maxKor, QUESTION_SCENARIO_MODEL.maxMath);
  if (maxEst.upgradedPct < tgt - 0.05) {
    return {
      status: "unreachable_in_model",
      reachableInModel: false,
      pctGap,
      extraKor: null,
      extraMath: null,
      totalQuestions: null,
      estimatedPct: maxEst.upgradedPct,
      maxModelPct: maxEst.upgradedPct,
      message: `이 모델 범위(국·수 각 최대 +${QUESTION_SCENARIO_MODEL.maxKor}문항, 최대 추정 ${maxEst.upgradedPct.toFixed(1)}%)에서 목표 미도달`,
      modelVersion: QUESTION_SCENARIO_MODEL.version,
      isEstimate: true,
      isUnverifiedScenario: true,
    };
  }

  let kor = 0;
  let math = 0;
  let sim = cur;
  const maxSteps = QUESTION_SCENARIO_MODEL.maxKor + QUESTION_SCENARIO_MODEL.maxMath;
  for (let i = 0; i < maxSteps && sim < tgt - 0.05; i++) {
    if (i % 2 === 0 && math < QUESTION_SCENARIO_MODEL.maxMath) math++;
    else if (kor < QUESTION_SCENARIO_MODEL.maxKor) kor++;
    else if (math < QUESTION_SCENARIO_MODEL.maxMath) math++;
    else break;
    sim = estimateJeongsiGainFromQuestions(cur, kor, math).upgradedPct;
  }

  return {
    status: "reachable_in_model",
    reachableInModel: true,
    pctGap,
    extraKor: kor,
    extraMath: math,
    totalQuestions: kor + math,
    estimatedPct: sim,
    maxModelPct: maxEst.upgradedPct,
    message: `시나리오 추정: 국어 +${kor}문항 · 수학 +${math}문항 (총 ${kor + math}문항, 추정 ${sim.toFixed(1)}% · 합격 판단 아님)`,
    modelVersion: QUESTION_SCENARIO_MODEL.version,
    isEstimate: true,
    isUnverifiedScenario: true,
  };
}
