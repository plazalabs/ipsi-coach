/**
 * 테크트리 (Tech-Tree) 가상 시나리오 시뮬레이션 및 전형별 생기부 가이드 순수 로직 모듈 (P0-01 / P1-04)
 *
 * [안전 원칙]
 * 1. 문항 수 시나리오(estimateJeongsiGainFromQuestions)는 검증되지 않은 가정 모델이며,
 *    입력 전 구간(0~100%)에서 추가 정답으로 결과가 절대 하락하지 않는 단조성(gainPct >= 0)을 보장한다.
 * 2. 역추정(estimateQuestionsNeededForPctGap)은 모델 최대 범위(국·수 각 최대 +6문항, 총 12문항)를 넘기지 않으며,
 *    도달 불가 구간(예: 75% → 95%)은 '이 모델 범위에서 목표 미도달'을 명시적으로 반환한다.
 * 3. 대학별 환산기준이 확인되지 않은 행은 직접 비교 가능 대학 라인 수에 포함하지 않고
 *    '직접 비교 불가(환산기준 미확인)' 건수로 분리 집계한다.
 * 4. 시나리오 결과를 지원 적격 또는 합격 예측으로 출력하지 않는다.
 */

import { evaluateSusi, evaluateJeongsi } from "./evaluator.js";

const FLAGSHIP_NATIONAL_UNIVS = new Set([
  "강원대학교",
  "경북대학교",
  "경상국립대학교",
  "부산대학교",
  "전남대학교",
  "전북대학교",
  "제주대학교",
  "충남대학교",
  "충북대학교",
]);

const MEDICAL_RE = /(의예과|치의예과|한의예과|수의예과|수의학과|약학과|약학부|의학과)/;

export const QUESTION_SCENARIO_MODEL = Object.freeze({
  version: "jeongsi-q-scenario-v1",
  maxKor: 6,
  maxMath: 6,
  maxTotal: 12,
  isVerified: false,
  assumptions:
    "문제당 백분위 환산은 추정치예요. 국·수 각 최대 +6문항(총 12문항) 범위 내에서 백분위 구간별 고정 증가폭을 가정한 가상 참고 시나리오이며, 실제 수능 난이도·배점·표준점수·대학별 반영비율에 따라 달라지므로 지원 적격이나 합격 판단이 아니에요.",
});

export const SUSI_UPGRADE_DISCLAIMER =
  "과목당 등급 상향에 따른 평균 내신 변화는 일반고 주요 교과 이수단위(국·수·영 각 약 20% 비중)를 가정한 가상 참고 시나리오예요. 실제 대학별 반영교과와 환산공식에 따라 결과는 달라지며, 합격 판단이 아니에요.";

export const JEONGSI_QUESTION_DISCLAIMER = QUESTION_SCENARIO_MODEL.assumptions;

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
  const clampedCur = Number.isFinite(numGpa) ? Math.min(maxGpa, Math.max(1.0, numGpa)) : isScale5 ? 2.1 : 3.0;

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

/**
 * 정시 수능 추가 정답 문항 시나리오 (P1-04 수정: 전 구간 단조성 보장, 100에서 +1 시 음수 상승폭 0건!)
 */
export function estimateJeongsiGainFromQuestions(currentPct, extraKor = 0, extraMath = 0) {
  const numPct = Number(currentPct);
  const basePct = Number.isFinite(numPct) ? Math.min(100, Math.max(0, numPct)) : 75.0;
  const korQ = Math.max(0, Math.min(QUESTION_SCENARIO_MODEL.maxKor, Math.round(Number(extraKor || 0))));
  const mathQ = Math.max(0, Math.min(QUESTION_SCENARIO_MODEL.maxMath, Math.round(Number(extraMath || 0))));

  // 핵심 불변식: 이미 99.5% 이상인 경우에도 추가 정답으로 점수가 절대 내려가지 않도록 상한을 max(99.5, basePct)로 설정
  const upperCap = Math.max(99.5, basePct);
  let pct = basePct;

  function addStep(subject) {
    let delta;
    if (pct < 50) {
      delta = subject === "math" ? 1.1 : 0.8;
    } else if (pct < 85) {
      delta = subject === "math" ? 1.0 : 0.7;
    } else if (pct < 95) {
      delta = subject === "math" ? 0.8 : 0.5;
    } else {
      delta = subject === "math" ? 0.5 : 0.3;
    }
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
    modelVersion: QUESTION_SCENARIO_MODEL.version,
    modelMaxKor: QUESTION_SCENARIO_MODEL.maxKor,
    modelMaxMath: QUESTION_SCENARIO_MODEL.maxMath,
    isEstimate: true,
    isUnverifiedScenario: true,
    disclaimer: JEONGSI_QUESTION_DISCLAIMER,
  };
}

/**
 * 목표 백분위까지 차이 및 모델 범위 내 문항 시나리오 역추정 (P1-04 수정)
 * - 1순위: 사실 기반 목표 백분위 차이(pctGap, %p) 산출
 * - 2순위: 모델 유효 범위(국·수 각 최대 +6문항, 총 12문항) 내에서 도달 여부 확인
 * - 75 -> 95 등 모델 최대치로도 못 미치는 경우: reachableInModel: false + '이 모델 범위에서 목표 미도달' 반환
 */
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

  const maxEst = estimateJeongsiGainFromQuestions(
    cur,
    QUESTION_SCENARIO_MODEL.maxKor,
    QUESTION_SCENARIO_MODEL.maxMath
  );

  // 모델 최대 범위(6+6=12문항)에서 목표 미도달 검사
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

export function classifyUniversityLine(row) {
  if (MEDICAL_RE.test(row.dept || "")) {
    return { key: "medical", label: "의·치·한·약·수 (의약학계열)", order: 1 };
  }
  if (row.region === "서울" || row.region === "경기·인천") {
    return { key: "capital", label: "수도권 주요대 (서울·경기·인천)", order: 2 };
  }
  if (FLAGSHIP_NATIONAL_UNIVS.has(row.univName)) {
    return { key: "flagship", label: "지방 거점국립대", order: 3 };
  }
  return { key: "regional", label: "지방 주요대·국공립", order: 4 };
}

function summarizeReachableRows(reachableItems, newlyUnlockedItems, kind, excludedUncomparableCount) {
  const lineMap = new Map();
  for (const item of reachableItems) {
    const line = classifyUniversityLine(item.row);
    if (!lineMap.has(line.key)) {
      lineMap.set(line.key, {
        ...line,
        count: 0,
        newCount: 0,
        univs: new Map(),
      });
    }
    const entry = lineMap.get(line.key);
    entry.count += 1;
    const uName = item.row.univName;
    if (!entry.univs.has(uName)) {
      entry.univs.set(uName, {
        univName: uName,
        count: 0,
        bestCut: item.row.cut70,
        sampleDept: item.row.dept,
      });
    }
    const uStat = entry.univs.get(uName);
    uStat.count += 1;
    const isBetter = kind === "susi" ? item.row.cut70 < uStat.bestCut : item.row.cut70 > uStat.bestCut;
    if (isBetter) {
      uStat.bestCut = item.row.cut70;
      uStat.sampleDept = item.row.dept;
    }
  }

  for (const item of newlyUnlockedItems) {
    const line = classifyUniversityLine(item.row);
    const entry = lineMap.get(line.key);
    if (entry) entry.newCount += 1;
  }

  const lines = Array.from(lineMap.values())
    .sort((a, b) => a.order - b.order)
    .map((ln) => {
      const sortedUnivs = Array.from(ln.univs.values()).sort((a, b) =>
        kind === "susi" ? a.bestCut - b.bestCut : b.bestCut - a.bestCut
      );
      return {
        key: ln.key,
        label: ln.label,
        count: ln.count,
        newCount: ln.newCount,
        topUnivs: sortedUnivs.slice(0, 4),
      };
    });

  const sortedNew = newlyUnlockedItems
    .slice()
    .sort((a, b) => (kind === "susi" ? a.row.cut70 - b.row.cut70 : b.row.cut70 - a.row.cut70));

  const seenSample = new Set();
  const newHighlights = [];
  for (const item of sortedNew) {
    const k = `${item.row.univName}|${item.row.dept}`;
    if (seenSample.has(k)) continue;
    seenSample.add(k);
    newHighlights.push({
      univId: item.row.univId,
      univName: item.row.univName,
      dept: item.row.dept,
      admissionType: item.row.admissionType || "정시",
      cut70: item.row.cut70,
      tierLabel: item.eval.tierMeta.label,
    });
    if (newHighlights.length >= 4) break;
  }

  const highestLineLabel =
    lines.length > 0
      ? lines[0].label
      : excludedUncomparableCount > 0
        ? "직접 비교 가능 공식 확인 행 없음 (단순 참고 목록에서 원문 열람)"
        : "과거 기준 이상 구간 해당 없음";

  return {
    totalReachable: reachableItems.length,
    newlyUnlockedCount: newlyUnlockedItems.length,
    excludedUncomparableCount,
    highestLineLabel,
    lines,
    newHighlights,
  };
}

/**
 * 수시 테크트리 계산 (P0-01 정책 공통 적용: 환산기준 미확인 행은 비교 집계에서 제외)
 */
export function buildSusiTechTree(state, susiRows) {
  const { gpa, scale, track } = state;
  const customUpgrades = state.techtree?.susiUpgrades || { kor: 0, math: 0, eng: 0 };
  const trackRows = (susiRows || []).filter((r) => !track || r.track === "공통" || r.track === track);

  function evalReachableAtGpa(targetGpa) {
    const items = [];
    let uncomparableCount = 0;
    for (const row of trackRows) {
      const ev = evaluateSusi(targetGpa, scale, row);
      if (!ev.comparable) {
        uncomparableCount += 1;
        continue;
      }
      if (ev.tier === "above" || ev.tier === "near") {
        items.push({ row, eval: ev });
      }
    }
    return { items, uncomparableCount };
  }

  const baseEval = evalReachableAtGpa(gpa);
  const baseIdSet = new Set(baseEval.items.map((x) => x.row.id));

  const customEst = estimateUpgradedGpa(gpa, scale, customUpgrades);
  const customEval = evalReachableAtGpa(customEst.upgradedGpa);
  const customNew = customEval.items.filter((x) => !baseIdSet.has(x.row.id));
  const customSummary = summarizeReachableRows(customEval.items, customNew, "susi", customEval.uncomparableCount);

  const nodeSpecs = [
    { id: "n0", step: 0, title: "지금 입력 위치", sub: "현재 입력 내신 기준", upgrades: { kor: 0, math: 0, eng: 0 } },
    { id: "n1", step: 1, title: "1단계 · 주요 1과목 +1등급 가정", sub: "시나리오 가정: 수학 +1등급", upgrades: { kor: 0, math: 1, eng: 0 } },
    { id: "n2", step: 2, title: "2단계 · 주요 2과목 +1등급 가정", sub: "시나리오 가정: 국어·수학 각 +1등급", upgrades: { kor: 1, math: 1, eng: 0 } },
    { id: "n3", step: 3, title: "3단계 · 국·수·영 모두 +1등급 가정", sub: "시나리오 가정: 국·수·영 각 +1등급", upgrades: { kor: 1, math: 1, eng: 1 } },
    { id: "n4", step: 4, title: "4단계 · 국·수·영 +2등급 가정", sub: "시나리오 최대 가정 (+2등급)", upgrades: { kor: 2, math: 2, eng: 2 } },
  ];

  let prevIds = new Set();
  const nodes = nodeSpecs.map((spec, idx) => {
    const est = estimateUpgradedGpa(gpa, scale, spec.upgrades);
    const evRes = evalReachableAtGpa(est.upgradedGpa);
    const newlyUnlocked = idx === 0 ? [] : evRes.items.filter((x) => !prevIds.has(x.row.id));
    const summary = summarizeReachableRows(evRes.items, newlyUnlocked, "susi", evRes.uncomparableCount);
    prevIds = new Set(evRes.items.map((x) => x.row.id));

    return {
      ...spec,
      est,
      summary,
      isCurrent: idx === 0,
      isReachedByCustom: customEst.upgradedGpa <= est.upgradedGpa + 1e-6,
    };
  });

  return {
    track,
    scale,
    totalTrackDepts: trackRows.length,
    uncomparableExcludedCount: baseEval.uncomparableCount,
    customEst,
    customSummary,
    nodes,
    disclaimer: SUSI_UPGRADE_DISCLAIMER,
  };
}

/**
 * 정시 테크트리 계산 (P0-01 정책 공통 적용: 환산기준·영어조건 미확인 행은 비교 집계에서 제외)
 */
export function buildJeongsiTechTree(state, jeongsiRows) {
  const { pct, engGrade, track } = state;
  const extraKor = state.techtree?.extraKor || 0;
  const extraMath = state.techtree?.extraMath || 0;
  const trackRows = (jeongsiRows || []).filter((r) => !track || r.track === "공통" || r.track === track);

  function evalReachableAtPct(targetPct) {
    const items = [];
    let uncomparableCount = 0;
    for (const row of trackRows) {
      const ev = evaluateJeongsi(targetPct, engGrade, row);
      if (!ev.comparable) {
        uncomparableCount += 1;
        continue;
      }
      if (ev.tier === "above" || ev.tier === "near") {
        items.push({ row, eval: ev });
      }
    }
    return { items, uncomparableCount };
  }

  const baseEval = evalReachableAtPct(pct);
  const baseIdSet = new Set(baseEval.items.map((x) => x.row.id));

  const customEst = estimateJeongsiGainFromQuestions(pct, extraKor, extraMath);
  const customEval = evalReachableAtPct(customEst.upgradedPct);
  const customNew = customEval.items.filter((x) => !baseIdSet.has(x.row.id));
  const customSummary = summarizeReachableRows(customEval.items, customNew, "jeongsi", customEval.uncomparableCount);

  const nodeSpecs = [
    { id: "j0", step: 0, title: "지금 입력 위치", sub: "현재 입력 수능·모고 백분위", kor: 0, math: 0 },
    { id: "j1", step: 1, title: "1단계 · 국어 +1, 수학 +1문항 가정", sub: "시나리오 가정: 총 2문항 추가", kor: 1, math: 1 },
    { id: "j2", step: 2, title: "2단계 · 국어 +2, 수학 +2문항 가정", sub: "시나리오 가정: 총 4문항 추가", kor: 2, math: 2 },
    { id: "j3", step: 3, title: "3단계 · 국어 +3, 수학 +3문항 가정", sub: "시나리오 가정: 총 6문항 추가", kor: 3, math: 3 },
    { id: "j4", step: 4, title: "4단계 · 국어 +4, 수학 +4문항 가정", sub: "시나리오 가정: 총 8문항 추가 (모델 한계: 각 6문항)", kor: 4, math: 4 },
  ];

  let prevIds = new Set();
  const nodes = nodeSpecs.map((spec, idx) => {
    const est = estimateJeongsiGainFromQuestions(pct, spec.kor, spec.math);
    const evRes = evalReachableAtPct(est.upgradedPct);
    const newlyUnlocked = idx === 0 ? [] : evRes.items.filter((x) => !prevIds.has(x.row.id));
    const summary = summarizeReachableRows(evRes.items, newlyUnlocked, "jeongsi", evRes.uncomparableCount);
    prevIds = new Set(evRes.items.map((x) => x.row.id));

    return {
      ...spec,
      est,
      summary,
      isCurrent: idx === 0,
      isReachedByCustom: customEst.upgradedPct >= est.upgradedPct - 0.05,
    };
  });

  return {
    track,
    engGrade,
    totalTrackDepts: trackRows.length,
    uncomparableExcludedCount: baseEval.uncomparableCount,
    customEst,
    customSummary,
    nodes,
    disclaimer: JEONGSI_QUESTION_DISCLAIMER,
  };
}
