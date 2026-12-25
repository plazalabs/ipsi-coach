/**
 * 전략 진단 순수 규칙 엔진 (회장님 자료 결정 4개 + 규칙 R1~R8 + 2028 탐구 전략 R7)
 * 출처: raw/입시총괄_인계통합정리_20261115.md
 * - 결정 4개·R1~R6·R8: 신뢰등급 C (대치권 설명회 경험 기준선, 미검증)
 * - 2028 탐구 표·R7: 신뢰등급 B (윤도영 설명회 책자 전사, 미검증)
 * 주의: 세특·수행평가(R8)는 절대 점수화하지 않고 운영 경고로만 출력한다.
 */

import { convert9To5Range } from "./converter.js";

/**
 * 윤도영 14개교 탐구 시드 전수 카운트 검증 (raw §6-2 counts_check 일치 검사)
 */
export function verifyInquiryCounts(inquiryData) {
  const list = inquiryData?.universities || [];
  const actual = {
    jeongsi_both: list.filter((u) => u.jeongsi_inquiry === "both").length,
    jeongsi_one: list.filter((u) => u.jeongsi_inquiry === "one").length,
    susi_both_possible: list.filter((u) => u.susi_min_inquiry === "both_possible").length,
    susi_one_only: list.filter((u) => u.susi_min_inquiry === "one_only").length,
    susi_none: list.filter((u) => u.susi_min_inquiry === "none").length,
  };
  const expected = inquiryData?.counts_check || {};
  const matches = Object.keys(actual).every((k) => actual[k] === expected[k]);
  return { matches, actual, expected, total: list.length };
}

/**
 * 전략 진단 체크리스트 평가
 * @param {object} profile
 *   - scale: '5' | '9'
 *   - gpa: number
 *   - gradeYear: '중3' | '고1' | '고2-1' | '고2-여름' | '고2-2' | '고3'
 *   - track: '문과' | '이과'
 *   - targetZone: '지방·전국' | '수도권·인서울'
 *   - mockBetterThanGpa: boolean (R2: 모의고사가 내신보다 잘 나옴)
 *   - jeongsiRoute: 'susi_only' | 'keep_open' | 'jeongsi_fixed' (정시 개방/확정 상태)
 *   - scienceTrackHierarchyOk: boolean (R6: 물화/화생/물화생 위계 준수)
 *   - careerElectivesCount: number (R6: 진로선택과목 수)
 *   - tookGeometryAndCalc2: boolean (R6: 기하·미적분II 수강/예정)
 *   - selectedSeoulInquiryUnivs: string[] (R7: 관심 있는 서울 14개교 목록)
 * @param {object} inquiryData - inquiry-2028.json
 */
export function evaluateStrategy(profile, inquiryData) {
  const scale = String(profile.scale || "5");
  const gpa = Number(profile.gpa || 2.5);
  const grade5Equiv = scale === "5" ? gpa : convert9To5Range(gpa).mid;
  const gradeYear = profile.gradeYear || "고2-2";
  const track = profile.track || "이과";
  const targetZone = profile.targetZone || "지방·전국";
  const mockBetter = Boolean(profile.mockBetterThanGpa);
  const jeongsiRoute = profile.jeongsiRoute || "keep_open";

  const results = [];

  // ------------------------------------------------------------------
  // 결정 1: 내신 1.5 임계선 & 모고 대조 (R1, R2)
  // ------------------------------------------------------------------
  let d1Status = "safe";
  let d1Headline = "수시 내신 경쟁력이 좋은 구간이에요";
  let d1Body = "";
  const d1Rules = [];

  if (grade5Equiv > 1.5) {
    d1Rules.push("R1");
    if (targetZone === "수도권·인서울") {
      d1Status = "bold";
      d1Headline = `5등급 환산 ${grade5Equiv.toFixed(2)}등급 — 인서울 수시 1.5 기준선 주의`;
      d1Body =
        "대치 설명회 기준선(C)상 5등급제 1.5를 넘으면 수도권 주요대 수시가 좁아져요. 단, 학교 수준과 대학군에 따라 다르므로 실제 입결을 꼭 함께 확인하세요.";
    } else {
      d1Status = "appropriate";
      d1Headline = `5등급 환산 ${grade5Equiv.toFixed(2)}등급 — 지방·거점국립대 수시 적극 검토`;
      d1Body =
        "수도권 최상위권 기준선(1.5)은 넘었지만, 지방 거점국립대·주요 지방대는 2~4등급대도 수시 교과·학종 기회가 아주 넓어요. 수시 가능 대학에서 지역별로 확인해 보세요.";
    }
  } else {
    d1Headline = `5등급 환산 ${grade5Equiv.toFixed(2)}등급 — 1.5 임계선 이내 (우수)`;
    d1Body = "내신이 아주 좋은 편이에요. 내신을 끝까지 지키는 전략이 가장 유리해요.";
  }

  if (mockBetter && grade5Equiv >= 1.3) {
    d1Rules.push("R2");
    d1Status = "bold";
    d1Headline += " · 정시 고려 신호 ON";
    d1Body += " 모의고사가 내신보다 잘 나오고 있어 정시(수능) 가능성도 함께 열어두는 것이 좋아요.";
  }

  results.push({
    id: "D1",
    title: "결정 1. 내신 1.5 기준선 & 모의고사 비교",
    status: d1Status,
    headline: d1Headline,
    body: d1Body,
    rules: d1Rules.length ? d1Rules : ["기준선 이내"],
    confidenceGrade: "C",
    badgeText: "C · 현장 기준선 (미검증)",
  });

  // ------------------------------------------------------------------
  // 결정 2: 정시 결정 시점 & 논술 병행 (R3, R4, R5)
  // ------------------------------------------------------------------
  let d2Status = "appropriate";
  let d2Headline = "";
  let d2Body = "";
  const d2Rules = [];

  if (gradeYear === "중3" || gradeYear === "고1") {
    d2Status = "safe";
    d2Headline = "지금은 내신에 집중할 시기예요";
    d2Body =
      "중3~고1은 아직 정시로 돌릴 때가 아니에요. 방학에는 내신 선행(수학 우선 → 국어 → 이과는 과탐)에 집중해 내신 등급을 지켜 두세요.";
  } else if (gradeYear === "고2-1") {
    d2Rules.push("R3");
    d2Status = "appropriate";
    d2Headline = "고2 중간고사 후 수시·정시 방향 검토 시작";
    d2Body =
      "고2 중간고사 성적과 모의고사 성적을 나란히 비교해, 정시로 갈 가능성이 있는지 슬슬 살피기 시작할 시점이에요.";
  } else if (gradeYear === "고2-여름") {
    d2Rules.push("R4");
    d2Status = "bold";
    d2Headline = "고2 여름방학 — 수시가 애매하면 수능 공부 병행 시작";
    d2Body =
      "고2 여름방학이 마지막 갈림길이에요. 수시(교과·학종) 합격선이 애매하다면 이번 방학부터 수능 공부를 함께 시작하세요.";
  } else if (gradeYear === "고2-2") {
    d2Rules.push("R3");
    d2Status = "bold";
    d2Headline = "고2 말 성적 확정 직후 — 수시/정시 방향 확정 필요";
    d2Body =
      "고2 기말 성적이 나오면 고3으로 미루지 말고 수시 중심인지 정시 중심인지 바로 결정하는 것이 좋아요.";
  } else {
    d2Status = "appropriate";
    d2Headline = "고3 실전 지원 단계 — 확정된 방향에 집중";
    d2Body = "이미 정해진 수시·정시 방향에 맞춰 실제 지원 가능 대학 6장(수시)·3장(정시)을 좁혀 나가세요.";
  }

  if (jeongsiRoute === "jeongsi_fixed") {
    d2Rules.push("R5");
    d2Headline += " + 논술 카드 병행 제안";
    d2Body +=
      " 정시로 확정했다면 수시 논술전형을 보험 카드로 함께 검토하세요. (※ 대학별 논술 실시·수능최저는 각 대학 요강 별도 확인)";
  }

  results.push({
    id: "D2",
    title: "결정 2. 수시·정시 결정 시점",
    status: d2Status,
    headline: d2Headline,
    body: d2Body,
    rules: d2Rules.length ? d2Rules : ["시기 안내"],
    confidenceGrade: "C",
    badgeText: "C · 현장 기준선 (미검증)",
  });

  // ------------------------------------------------------------------
  // 결정 3: 과목 위계 (이과 필수 선택 점검, R6)
  // ------------------------------------------------------------------
  let d3Status = "safe";
  let d3Headline = "";
  let d3Body = "";
  const d3Warnings = [];

  if (track === "이과") {
    if (!profile.tookGeometryAndCalc2) {
      d3Warnings.push("기하 또는 미적분Ⅱ 미수강(이과 전공 지원 시 거의 필수)");
    }
    if (Number(profile.careerElectivesCount ?? 3) < 3) {
      d3Warnings.push(`진로선택과목 ${profile.careerElectivesCount ?? 0}개 (최소 3개, 가능하면 4개 권장)`);
    }
    if (!profile.scienceTrackHierarchyOk) {
      d3Warnings.push("과학탐구 위계(물화 / 화생 / 물화생) 미충족 점검 필요");
    }

    if (d3Warnings.length > 0) {
      d3Status = "reach";
      d3Headline = `이과 필수 과목 점검 경고 (${d3Warnings.length}건)`;
      d3Body = d3Warnings.join(" · ") + ". 한 번 지나간 과목 선택은 되돌릴 수 없으니 수강신청 전 꼭 확인하세요.";
    } else {
      d3Status = "safe";
      d3Headline = "이과 과목 위계와 수학·진로선택을 잘 챙기고 있어요";
      d3Body = "물화/화생 위계, 진로선택 3개 이상, 기하·미적분Ⅱ 조건을 모두 충족했어요.";
    }
  } else {
    d3Status = "safe";
    d3Headline = "문과 계열 — 이과 과목 위계 경고 해당 없음";
    d3Body = "문과 희망 전공에 맞는 사회·경제·언어 선택과목과 내신 등급 관리에 집중하면 돼요.";
  }

  results.push({
    id: "D3",
    title: "결정 3. 이과 과목 위계 & 필수 선택",
    status: d3Status,
    headline: d3Headline,
    body: d3Body,
    rules: d3Warnings.length > 0 ? ["R6"] : ["충족"],
    confidenceGrade: "C",
    badgeText: "C · 현장 기준선 (미검증)",
  });

  // ------------------------------------------------------------------
  // 결정 4: 세특·수행 운영 원칙 (비점수화, R8)
  // ------------------------------------------------------------------
  results.push({
    id: "D4",
    title: "결정 4. 세특·수행평가 시간 절약 운영",
    status: "appropriate",
    headline: "세특·수행은 점수화하지 않고 시간 상한을 두고 효율적으로 챙겨요",
    body:
      "내신 점수가 가장 우선이에요. 세특과 수행평가는 과도한 시간을 쓰지 말고 학교 규정 안에서 효율적으로 준비하세요. 영어는 AI 지문 변형 내신에 대비해 단어장 1권(표제어·유의어·반의어)을 여러 번 반복하는 전략이 효과적이에요.",
    rules: ["R8"],
    confidenceGrade: "C",
    badgeText: "C · 현장 운영 가이드 (비점수화)",
  });

  // ------------------------------------------------------------------
  // 2028 탐구 전략 (R7 + 윤도영 14개교 시드, 신뢰등급 B · 미검증)
  // ------------------------------------------------------------------
  const univList = inquiryData?.universities || [];
  const selectedNames =
    Array.isArray(profile.selectedSeoulInquiryUnivs) && profile.selectedSeoulInquiryUnivs.length > 0
      ? profile.selectedSeoulInquiryUnivs
      : [];
  const targetUnivs =
    selectedNames.length > 0 ? univList.filter((u) => selectedNames.includes(u.name)) : univList;

  const bothInJeongsi = targetUnivs.filter((u) => {
    if (u.jeongsi_inquiry !== "both") return false;
    // 경희대 문과 제외 등 계열 예외 반영 (단, 전체 14개교 기본 비교 시에는 모두 포함)
    if (selectedNames.length > 0 && track === "문과" && u.jeongsi_note === "문과 제외") {
      return false;
    }
    return true;
  });
  const bothInSusiMin = targetUnivs.filter((u) => u.susi_min_inquiry === "both_possible");

  let r7Status = "appropriate";
  let r7Headline = "";
  let r7Body = "";

  if (jeongsiRoute !== "susi_only" && bothInJeongsi.length > 0) {
    r7Status = "reach";
    r7Headline = "정시 가능성이 열려 있어 통합과학(또는 통합사회) 포기가 불가능해요";
    r7Body = `서울 주요 14개교 중 12개교가 2028 정시에서 통사·통과를 모두 반영해요(예외: 건국대·한국외대, 성대·이대 다군, 경희대 문과). 정시를 완전히 닫기 전에는 두 과목을 모두 챙겨야 해요.`;
  } else if (jeongsiRoute !== "susi_only" && bothInJeongsi.length === 0) {
    r7Status = "appropriate";
    r7Headline = "선택한 대학은 2028 정시에서 탐구 1과목만 반영하는 예외 구간이에요";
    r7Body = `선택한 대학(${targetUnivs.map((u) => u.name).join("·")})은 책자 기준 2028 정시 탐구 1과목 반영(또는 문과 예외)에 해당해요. 다만 다른 정시 대학을 추가할 수 있으므로 2028 최종 모집요강 발표 전까지 신중히 결정하세요.`;
  } else {
    r7Status = "safe";
    r7Headline = "수시만 노릴 때는 탐구 1과목 집중 전략을 검토할 수 있어요";
    r7Body = `서울 주요 14개교 중 9개교는 수시 수능최저에 탐구 1과목만 반영 가능해요. 단, 2과목 모두 반영 가능한 대학(${bothInSusiMin.map((u) => u.name).join("·") || "연세·성균관·중앙·동국"})과 각 대학 2028 최종 요강을 꼭 확인하세요.`;
  }

  results.push({
    id: "R7",
    title: "2028 수능 탐구(통사·통과) 반영 전략",
    status: r7Status,
    headline: r7Headline,
    body: r7Body,
    rules: ["R7"],
    confidenceGrade: "B",
    badgeText: "B · 책자 전사 · 미검증 (2028 최종요강 확인 필수)",
  });

  return {
    grade5Equiv,
    decisions: results,
    inquiryCountCheck: verifyInquiryCounts(inquiryData),
  };
}
