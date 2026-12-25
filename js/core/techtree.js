/**
 * 테크트리 (Tech-Tree) 성적 상향 시뮬레이션 및 전형별 생기부 가이드 순수 로직 모듈
 * - 수시: 현재 내신에서 국어·수학·영어 등급을 올릴 때 지원 가능 대학 라인 단계 노드
 * - 정시: 국어 몇 문제, 수학 몇 문제 더 맞히면 어디까지 지원 가능한지 단계 노드 (문제당 백분위 환산은 추정 명시)
 * - 생기부: 전형별(교과·학종·논술·정시) 쉬운 말 가이드
 * - 원칙: 대학·학과 수와 대표 대학은 100% 실제 susi-cutoffs.json / jeongsi-cutoffs.json 계산, 지어낸 숫자 금지
 */

import { evaluateSusi, evaluateJeongsi } from "./evaluator.js";

// 지방 거점국립대 목록 (라인 그룹화용)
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

export const SUSI_UPGRADE_DISCLAIMER =
  "과목당 등급 상향에 따른 평균 내신 변화는 일반고 주요 교과 이수단위(국·수·영 각 약 20% 비중)를 가정한 추정치예요. 학교별 과목 단위수에 따라 실제 평균은 달라질 수 있어요.";

export const JEONGSI_QUESTION_DISCLAIMER =
  "문제당 백분위 환산은 추정치예요. 실제 수능에서는 시험 난이도·문항 배점(2/3/4점)·선택과목·표준점수 분포에 따라 1문제당 백분위 상승폭이 달라질 수 있으니 목표 감을 잡는 참고용으로만 봐 주세요.";

/**
 * 생기부 전형별 쉬운 말 가이드 (유치원생·학부모도 바로 이해하는 문장)
 */
export const SAENGGIBU_GUIDES = {
  교과: {
    id: "교과",
    title: "학생부교과 전형",
    importance: "보통 (출결·기본 충실)",
    badgeTone: "safe",
    oneLiner: "내신 등급이 제일 중요해요! 생기부는 출결(무단결석 없기)과 기본만 지켜도 괜찮아요.",
    mustDo: [
      "지각·조퇴·결석(미인정)이 생기지 않게 출결을 깨끗하게 지켜요.",
      "수행평가와 지필고사 점수를 끝까지 챙겨서 내신 등급을 지키는 게 최우선이에요.",
      "일부 상위 대학(경희대·건국대·동국대·부산대 등)은 교과에도 '이수과목·교과 정성평가'를 조금 넣으니 목표 학과 권장과목만 확인해 두세요.",
    ],
    efficiencyTip: "내신 0.1등급을 올리는 게 생기부 문장 10줄보다 훨씬 효과가 커요. 내신 공부 시간을 먼저 지키세요.",
  },
  학종: {
    id: "학종",
    title: "학생부종합 전형 (학종)",
    importance: "매우 중요 (핵심 평가)",
    badgeTone: "appropriate",
    oneLiner: "생기부가 제일 중요해요! '무슨 과목을 들었는지'와 '수업에서 뭘 탐구했는지'를 봐요.",
    mustDo: [
      "이수과목 챙기기: 목표 학과와 연결된 핵심·권장과목(특히 이과는 물·화·생 위계와 미적분Ⅱ·기하)을 빼먹지 않고 들어요.",
      "세특(수업 기록) 연결하기: 수업 발표나 탐구 보고서 주제를 희망 진로·학과와 자연스럽게 이어서 기록되게 해요.",
      "진로 흐름 유지하기: 1학년 → 2학년 → 3학년으로 갈수록 관심 분야가 한 단계 깊어지는 흐름이 보이면 좋아요.",
    ],
    efficiencyTip: "세특·수행평가에 밤새워 내신이 떨어지면 오히려 손해예요. 내신을 지키면서 수업 활동만 효율적으로 챙기세요.",
  },
  논술: {
    id: "논술",
    title: "논술 전형",
    importance: "낮음 (시험·수능최저 핵심)",
    badgeTone: "bold",
    oneLiner: "생기부 비중이 거의 없거나 아주 작아요. 대학 논술 시험과 수능최저가 핵심이에요.",
    mustDo: [
      "목표 대학의 최근 3년 논술 기출문제를 직접 풀어보며 출제 스타일을 익혀요.",
      "논술 전형은 '수능최저학력기준'을 통과해야 합격 확률이 확 올라가요. 수능 핵심 과목 등급을 맞춰 두세요.",
      "생기부는 기본 출결과 학교생활 성실도만 유지하면 충분해요.",
    ],
    efficiencyTip: "정시(수능)를 메인으로 준비한다면, 논술을 보험 카드로 함께 준비하는 전략이 많이 쓰여요.",
  },
  정시: {
    id: "정시",
    title: "정시 (수능) 전형",
    importance: "낮음 (일부 대학 교과평가만 확인)",
    badgeTone: "pending",
    oneLiner: "대부분 수능 점수 100%로 뽑아요. 단, 서울대·고려대 등 일부 대학만 교과평가를 함께 봐요.",
    mustDo: [
      "대부분 대학은 생기부를 안 보거나 반영하지 않아요. 국어·수학·영어·탐구 수능 점수 올리기에 집중해요.",
      "서울대·고려대 등 일부 상위 대학을 노린다면, 정시 요강에 '교과이수/교과평가' 반영이 있는지 한 번만 확인해 두세요.",
      "2028 수능(현 고1·고2)은 대부분 상위권 정시에서 통합사회·통합과학을 모두 반영하니 탐구 계획을 미리 잡으세요.",
    ],
    efficiencyTip: "정시로 방향을 정했다면 내신·세특에 너무 많은 힘을 쏟지 말고 수능 기출·모의고사 실전 연습에 집중하세요.",
  },
};

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

/**
 * 수시 내신 상향 추정 계산
 * - 국어·수학·영어 각 +1등급(+2등급) 시 전체 평균 내신 개선폭 추정
 * - 9등급제: 1과목 +1등급당 약 -0.20등급 (국·수·영 각 20% 비중 가정)
 * - 5등급제: 1과목 +1등급당 약 -0.11등급 (5등급 스케일 비례 조정)
 */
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
    disclaimer: SUSI_UPGRADE_DISCLAIMER,
  };
}

/**
 * 정시 수능 문제 수 추가 정답에 따른 국·수·탐 평균 백분위 상승 추정
 * - 1문제씩 누적 적용하여 상위 구간(85%+, 95%+)에서 상승폭이 자연스럽게 완만해지도록 모델링
 * - 추정치임을 항상 반환 메타에 명시
 */
export function estimateJeongsiGainFromQuestions(currentPct, extraKor = 0, extraMath = 0) {
  const numPct = Number(currentPct);
  const basePct = Number.isFinite(numPct) ? Math.min(100, Math.max(0, numPct)) : 75.0;
  const korQ = Math.max(0, Math.min(6, Math.round(Number(extraKor || 0))));
  const mathQ = Math.max(0, Math.min(6, Math.round(Number(extraMath || 0))));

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
    pct = Math.min(99.5, pct + delta);
  }

  for (let i = 0; i < korQ; i++) addStep("kor");
  for (let i = 0; i < mathQ; i++) addStep("math");

  const upgradedPct = round1(pct);
  const gainPct = round1(upgradedPct - basePct);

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

/**
 * 목표 백분위까지 필요한 대략적 추가 정답 문항 수 역추정 (목표 역산 카드용)
 */
export function estimateQuestionsNeededForPctGap(currentPct, targetPct) {
  const cur = Math.min(100, Math.max(0, Number(currentPct) || 0));
  const tgt = Math.min(99.5, Math.max(0, Number(targetPct) || 0));
  if (cur >= tgt - 0.05) {
    return { extraKor: 0, extraMath: 0, totalQuestions: 0, isEstimate: true };
  }
  let kor = 0;
  let math = 0;
  let sim = cur;
  for (let i = 0; i < 16 && sim < tgt - 0.05; i++) {
    if (i % 2 === 0) math++;
    else kor++;
    sim = estimateJeongsiGainFromQuestions(cur, kor, math).upgradedPct;
  }
  return {
    extraKor: kor,
    extraMath: math,
    totalQuestions: kor + math,
    estimatedPct: sim,
    isEstimate: true,
  };
}

/**
 * 대학·학과 1행을 실제 대학 라인 카테고리로 분류
 */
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

function summarizeReachableRows(reachableItems, newlyUnlockedItems, kind) {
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
    // 가장 경쟁력 높은(수시: 낮은 등급, 정시: 높은 백분위) 대표 학과 기억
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

  // 새로 열린 대표 학과 3개 (가장 상위권 컷 우선)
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

  // 도달 가능한 최고 라인 요약 라벨
  const highestLineLabel = lines.length > 0 ? lines[0].label : "아직 적정권 미도달 (소신·상향권 확인)";

  return {
    totalReachable: reachableItems.length,
    newlyUnlockedCount: newlyUnlockedItems.length,
    highestLineLabel,
    lines,
    newHighlights,
  };
}

/**
 * 수시 테크트리 계산:
 * - 현재 내신 -> 국·수·영 등급 상향 단계 노드 5개 + 사용자 커스텀(국/수/영 개별 버튼) 시뮬레이션
 */
export function buildSusiTechTree(state, susiRows) {
  const { gpa, scale, track } = state;
  const customUpgrades = state.techtree?.susiUpgrades || { kor: 0, math: 0, eng: 0 };
  const trackRows = (susiRows || []).filter((r) => r.track === "공통" || r.track === track);

  function evalReachableAtGpa(targetGpa) {
    const items = [];
    for (const row of trackRows) {
      const ev = evaluateSusi(targetGpa, scale, row);
      if (ev.tier === "safe" || ev.tier === "appropriate") {
        items.push({ row, eval: ev });
      }
    }
    return items;
  }

  const baseReachable = evalReachableAtGpa(gpa);
  const baseIdSet = new Set(baseReachable.map((x) => x.row.id));

  // 사용자 커스텀 국·수·영 상향 시뮬레이션
  const customEst = estimateUpgradedGpa(gpa, scale, customUpgrades);
  const customReachable = evalReachableAtGpa(customEst.upgradedGpa);
  const customNew = customReachable.filter((x) => !baseIdSet.has(x.row.id));
  const customSummary = summarizeReachableRows(customReachable, customNew, "susi");

  // 5단계 테크트리 노드
  const nodeSpecs = [
    { id: "n0", step: 0, title: "지금 내 위치", sub: "현재 내신 기준", upgrades: { kor: 0, math: 0, eng: 0 } },
    { id: "n1", step: 1, title: "1단계 · 주요 1과목 +1등급", sub: "예: 수학 +1등급 상향", upgrades: { kor: 0, math: 1, eng: 0 } },
    { id: "n2", step: 2, title: "2단계 · 주요 2과목 +1등급", sub: "예: 국어·수학 각 +1등급", upgrades: { kor: 1, math: 1, eng: 0 } },
    { id: "n3", step: 3, title: "3단계 · 국·수·영 모두 +1등급", sub: "국어·수학·영어 전원 상향", upgrades: { kor: 1, math: 1, eng: 1 } },
    { id: "n4", step: 4, title: "4단계 · 국·수·영 크게 도약 (+2등급)", sub: "최상위 라인 도전 목표", upgrades: { kor: 2, math: 2, eng: 2 } },
  ];

  let prevIds = new Set();
  const nodes = nodeSpecs.map((spec, idx) => {
    const est = estimateUpgradedGpa(gpa, scale, spec.upgrades);
    const reachable = evalReachableAtGpa(est.upgradedGpa);
    const newlyUnlocked = idx === 0 ? [] : reachable.filter((x) => !prevIds.has(x.row.id));
    const summary = summarizeReachableRows(reachable, newlyUnlocked, "susi");
    prevIds = new Set(reachable.map((x) => x.row.id));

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
    customEst,
    customSummary,
    nodes,
    disclaimer: SUSI_UPGRADE_DISCLAIMER,
  };
}

/**
 * 정시 테크트리 계산:
 * - 현재 백분위 -> 국어·수학 추가 정답 문항 수 단계 노드 5개 + 사용자 커스텀(국어/수학 문제 수) 시뮬레이션
 */
export function buildJeongsiTechTree(state, jeongsiRows) {
  const { pct, engGrade, track } = state;
  const extraKor = state.techtree?.extraKor || 0;
  const extraMath = state.techtree?.extraMath || 0;
  const trackRows = (jeongsiRows || []).filter((r) => r.track === "공통" || r.track === track);

  function evalReachableAtPct(targetPct) {
    const items = [];
    for (const row of trackRows) {
      const ev = evaluateJeongsi(targetPct, engGrade, row);
      if (ev.tier === "safe" || ev.tier === "appropriate") {
        items.push({ row, eval: ev });
      }
    }
    return items;
  }

  const baseReachable = evalReachableAtPct(pct);
  const baseIdSet = new Set(baseReachable.map((x) => x.row.id));

  const customEst = estimateJeongsiGainFromQuestions(pct, extraKor, extraMath);
  const customReachable = evalReachableAtPct(customEst.upgradedPct);
  const customNew = customReachable.filter((x) => !baseIdSet.has(x.row.id));
  const customSummary = summarizeReachableRows(customReachable, customNew, "jeongsi");

  const nodeSpecs = [
    { id: "j0", step: 0, title: "지금 내 위치", sub: "현재 수능·모고 백분위", kor: 0, math: 0 },
    { id: "j1", step: 1, title: "1단계 · 국어 +1, 수학 +1문제", sub: "총 2문제 더 맞히기 (추정)", kor: 1, math: 1 },
    { id: "j2", step: 2, title: "2단계 · 국어 +2, 수학 +2문제", sub: "총 4문제 더 맞히기 (추정)", kor: 2, math: 2 },
    { id: "j3", step: 3, title: "3단계 · 국어 +3, 수학 +3문제", sub: "총 6문제 더 맞히기 (추정)", kor: 3, math: 3 },
    { id: "j4", step: 4, title: "4단계 · 국어 +4, 수학 +4문제", sub: "총 8문제 더 맞히기 (추정)", kor: 4, math: 4 },
  ];

  let prevIds = new Set();
  const nodes = nodeSpecs.map((spec, idx) => {
    const est = estimateJeongsiGainFromQuestions(pct, spec.kor, spec.math);
    const reachable = evalReachableAtPct(est.upgradedPct);
    const newlyUnlocked = idx === 0 ? [] : reachable.filter((x) => !prevIds.has(x.row.id));
    const summary = summarizeReachableRows(reachable, newlyUnlocked, "jeongsi");
    prevIds = new Set(reachable.map((x) => x.row.id));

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
    customEst,
    customSummary,
    nodes,
    disclaimer: JEONGSI_QUESTION_DISCLAIMER,
  };
}
