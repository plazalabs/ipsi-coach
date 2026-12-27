/**
 * 전략 참고 진단 순수 규칙 엔진 (P1-04 / P2-08)
 * - 결정 4개·R1~R6·R8: 신뢰등급 C (설명회 경험 기준선, 미검증 — 공식 전형 판단 대체 불가)
 * - 2028 탐구 표·R7: 신뢰등급 B (윤도영 설명회 책자 전사, 미검증 — 2028 최종 모집요강 확인 필수)
 * - 각 항목마다 근거 등급(evidenceLevel)과 최신 공식 계획 확인 링크를 분리·명시
 */

import { convert9To5Range } from "./converter.js";

export const OFFICIAL_PLAN_LINKS = Object.freeze([
  {
    id: "adiga_plan",
    label: "대입정보포털 어디가 전형정보·시행계획",
    url: "https://www.adiga.kr/ucp/prc/uni/admssUnivView.do?menuId=PCPRCINF2000",
    evidenceLevel: "A",
  },
  {
    id: "adiga_criteria",
    label: "대입정보포털 어디가 평가기준·결과공개",
    url: "https://www.adiga.kr/uct/acd/ade/criteriaAndResultView.do?menuId=PCUCTACD2000",
    evidenceLevel: "A",
  },
  {
    id: "moe_2028",
    label: "교육부 2028 대입제도 개편 확정안",
    url: "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=97551&lev=0",
    evidenceLevel: "A",
  },
]);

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

export function evaluateStrategy(profile, inquiryData) {
  const scale = String(profile?.scale || "5");
  const hasGpa = typeof profile?.gpa === "number" && Number.isFinite(profile.gpa);
  const grade5Equiv = hasGpa ? (scale === "5" ? profile.gpa : convert9To5Range(profile.gpa).mid) : null;
  const gradeYear = typeof profile?.gradeYear === "string" ? profile.gradeYear.trim() : "";
  const track = profile?.track === "문과" || profile?.track === "이과" ? profile.track : "";
  const targetZone = profile?.targetZone || "지방·전국";
  const mockBetter = Boolean(profile?.mockBetterThanGpa);
  const jeongsiRoute = profile?.jeongsiRoute || "keep_open";

  const results = [];

  // 결정 1: 내신 1.5 기준선 & 모고 대조 (R1, R2 — C 미검증 · 내신 미입력 시 가상 내신 생성 금지!)
  let d1Status = "near";
  let d1Headline = "내신 미입력 — 성적 없이 공식 입결 원문 탐색 가능";
  let d1Body =
    "평균 내신이 입력되지 않아 설명회 1.5 경험 기준선 대조를 생략했어요. 성적을 입력하지 않아도 대학별 공식 입결 원문과 2027 지원 요건을 먼저 확인할 수 있어요.";
  const d1Rules = [];

  if (!hasGpa) {
    d1Rules.push("내신 미입력");
  } else if (grade5Equiv > 1.5) {
    d1Rules.push("R1");
    if (targetZone === "수도권·인서울") {
      d1Status = "below_near";
      d1Headline = `5등급 추정 ${grade5Equiv.toFixed(2)}등급 — 설명회 1.5 경험 기준선 초과 참고`;
      d1Body =
        "현장 설명회 경험 기준선(참고용)상 5등급 1.5를 넘으면 수도권 주요대 수시가 좁아질 수 있다는 참고 의견이에요. 공식 전형 기준이 아니므로 실제 대학별 입결 원문과 요강을 반드시 확인하세요.";
    } else {
      d1Status = "near";
      d1Headline = `5등급 추정 ${grade5Equiv.toFixed(2)}등급 — 지방·거점국립대 공식 입결 원문 탐색 권장`;
      d1Body =
        "수도권 최상위 설명회 기준선(1.5)과 별개로, 지방 거점국립대·주요 대학은 다양한 등급대의 공식 입결이 공개되어 있어요. 공식 입결 탐색 화면에서 대학별 원문 기준을 확인하세요.";
    }
  } else {
    d1Status = "above";
    d1Headline = `5등급 추정 ${grade5Equiv.toFixed(2)}등급 — 설명회 1.5 경험 기준선 이내`;
    d1Body = "설명회 경험 기준선(참고용) 이내 구간이에요. 다만 대학별 반영교과·수능최저 조건은 공식 모집요강으로 확인해야 해요.";
  }

  if (hasGpa && mockBetter && grade5Equiv >= 1.3) {
    d1Rules.push("R2");
    d1Status = "below_near";
    d1Headline += " · 모의고사 우위 시 정시 병행 검토";
    d1Body += " 모의고사가 내신보다 강점이라면 정시 전형 요강도 함께 살펴보는 것이 좋아요.";
  }

  results.push({
    id: "D1",
    title: "결정 1. 내신 1.5 기준선 & 모의고사 비교",
    status: d1Status,
    headline: d1Headline,
    body: d1Body,
    rules: d1Rules.length ? d1Rules : ["기준선 이내"],
    confidenceGrade: "C",
    evidenceLevel: "C",
    verified: false,
    replacesOfficialJudgment: false,
    badgeText: "현장 설명회 참고 기준선 (전형 판단 대체 불가)",
  });

  // 결정 2: 정시 결정 시점 & 논술 병행 (R3, R4, R5 — C 미검증 · 학년 미선택 시 임의 학년 가정 금지)
  let d2Status = "near";
  let d2Headline = "";
  let d2Body = "";
  const d2Rules = [];

  if (!gradeYear) {
    d2Status = "near";
    d2Headline = "학년 미선택 — 입시 달력과 대학별 2027 모집요강 일정 참고";
    d2Body =
      "현재 학년이 선택되지 않아 시기별 경험 기준선 판별을 생략했어요. 학생부 달력과 대학별 공식 모집요강에서 본인 학년에 맞는 일정을 확인하세요.";
  } else if (gradeYear === "중3" || gradeYear === "고1") {
    d2Status = "above";
    d2Headline = "기초 내신·교과 이수 관리 시기 참고";
    d2Body =
      "설명회 경험 기준선(C)상 고1 시기에는 내신과 선택과목 계획을 우선 챙기는 전략이 자주 제안돼요. 세부 일정은 소속 학교 학사일정을 확인하세요.";
  } else if (gradeYear === "고2-1") {
    d2Rules.push("R3");
    d2Status = "near";
    d2Headline = "고2 1학기 — 수시·정시 비중 비교 시작 참고";
    d2Body = "고2 내신과 모의고사 추이를 나란히 비교해 수시·정시 방향을 검토하기 시작하는 시기예요.";
  } else if (gradeYear === "고2-여름") {
    d2Rules.push("R4");
    d2Status = "below_near";
    d2Headline = "고2 여름방학 — 수능 학습 병행 여부 점검 참고";
    d2Body = "수시 교과·학종 진로가 불확실하다면 수능 준비 병행 여부를 점검해 보는 시기로 제안돼요.";
  } else if (gradeYear === "고2-2") {
    d2Rules.push("R3");
    d2Status = "below_near";
    d2Headline = "고2 2학기 말 — 수시·정시 중심 방향 정리 참고";
    d2Body = "고2 기말 성적 확인 후 고3 실전 준비 방향을 정리하는 시기로 제안돼요.";
  } else {
    d2Status = "near";
    d2Headline = "고3 실전 지원 단계 — 대학별 최종 모집요강 대조 필수";
    d2Body = "일반 4년제 수시 6회·정시 3회 기준(특별법 대학 등 예외 별도 확인)에 맞춰 최종 모집요강을 확인하세요.";
  }

  if (jeongsiRoute === "jeongsi_fixed") {
    d2Rules.push("R5");
    d2Headline += " + 논술 전형 병행 검토 참고";
    d2Body += " 정시 중심 계획 시 논술 전형을 보조 선택지로 검토할 수 있어요(대학별 논술 실시 여부·수능최저는 공식 요강 확인 필수).";
  }

  results.push({
    id: "D2",
    title: "결정 2. 수시·정시 결정 시점",
    status: d2Status,
    headline: d2Headline,
    body: d2Body,
    rules: d2Rules.length ? d2Rules : ["시기 참고"],
    confidenceGrade: "C",
    evidenceLevel: "C",
    verified: false,
    replacesOfficialJudgment: false,
    badgeText: "현장 설명회 참고 기준선 (전형 판단 대체 불가)",
  });

  // 결정 3: 이과 과목 위계 (R6 — C 미검증, 권장과목 A와 구분)
  let d3Status = "above";
  let d3Headline = "";
  let d3Body = "";
  const d3Warnings = [];

  if (track === "이과") {
    if (!profile.tookGeometryAndCalc2) {
      d3Warnings.push("기하 또는 미적분Ⅱ 미수강 (이공계 다수 대학 권장·참고 과목 확인 필요)");
    }
    if (Number(profile.careerElectivesCount ?? 3) < 3) {
      d3Warnings.push(`진로선택과목 ${profile.careerElectivesCount ?? 0}개 (현장 기준선 C 권장 3~4개 미만)`);
    }
    if (!profile.scienceTrackHierarchyOk) {
      d3Warnings.push("과학탐구 위계(물화 / 화생 / 물화생) 이수 흐름 점검 필요");
    }

    if (d3Warnings.length > 0) {
      d3Status = "below";
      d3Headline = `이과 과목 이수 점검 항목 (${d3Warnings.length}건 · 공식 필수 여부 요강 확인)`;
      d3Body =
        d3Warnings.join(" · ") +
        ". 대교협 2028 권장과목(공식 자료)은 '권장' 참고 자료이며, 필수 반영 여부는 대학별 최종 모집요강을 확인하세요.";
    } else {
      d3Status = "above";
      d3Headline = "이과 과목 위계·수학·진로선택 점검 항목 충족";
      d3Body = "물화/화생 위계, 진로선택 3개 이상, 기하·미적분Ⅱ 선택을 점검했어요. 목표 학과별 2028 권장과목도 함께 확인하세요.";
    }
  } else if (track === "문과") {
    d3Status = "above";
    d3Headline = "문과 계열 — 이과 과학 위계 점검 해당 없음";
    d3Body = "목표 학과의 2028 권장과목(공식 자료)과 대학별 전형 요강을 확인해 주세요.";
  } else {
    d3Status = "near";
    d3Headline = "계열 미선택 — 문과·이과를 선택하면 과목 위계 점검을 확인할 수 있어요";
    d3Body = "계열을 아직 고르지 않은 상태예요. 희망 학과의 2028 권장과목(공식 자료)과 대학별 전형 요강을 먼저 확인해 보세요.";
  }

  results.push({
    id: "D3",
    title: "결정 3. 이과 과목 위계 & 선택과목 점검",
    status: d3Status,
    headline: d3Headline,
    body: d3Body,
    rules: d3Warnings.length > 0 ? ["R6"] : ["점검 완료"],
    confidenceGrade: "C",
    evidenceLevel: "C",
    verified: false,
    replacesOfficialJudgment: false,
    badgeText: "현장 기준선 참고 (목표 대학 2028 권장과목과 구분)",
  });

  // 결정 4: 세특·수행 운영 원칙 (R8 — 비점수화, C 미검증)
  results.push({
    id: "D4",
    title: "결정 4. 세특·수행평가 시간 관리 운영",
    status: "near",
    headline: "세특·수행은 점수화하지 않고 시간 상한을 두고 균형 있게 운영해요",
    body: "내신과 수업 활동의 균형을 유지하세요. 세특·수행평가는 임의로 점수화하지 않으며, 대학별 서류평가 요소는 공식 학종 서류평가 자료를 확인하세요.",
    rules: ["R8"],
    confidenceGrade: "C",
    evidenceLevel: "C",
    verified: false,
    replacesOfficialJudgment: false,
    badgeText: "현장 운영 참고 (비점수화 · 참고용)",
  });

  // 2028 탐구 전략 (R7 — 책자 전사 B · 미검증)
  const univList = inquiryData?.universities || [];
  const selectedNames =
    Array.isArray(profile.selectedSeoulInquiryUnivs) && profile.selectedSeoulInquiryUnivs.length > 0
      ? profile.selectedSeoulInquiryUnivs
      : [];
  const targetUnivs =
    selectedNames.length > 0 ? univList.filter((u) => selectedNames.includes(u.name)) : univList;

  const bothInJeongsi = targetUnivs.filter((u) => {
    if (u.jeongsi_inquiry !== "both") return false;
    if (selectedNames.length > 0 && track === "문과" && u.jeongsi_note === "문과 제외") {
      return false;
    }
    return true;
  });
  const bothInSusiMin = targetUnivs.filter((u) => u.susi_min_inquiry === "both_possible");

  let r7Status = "near";
  let r7Headline = "";
  let r7Body = "";

  if (jeongsiRoute !== "susi_only" && bothInJeongsi.length > 0) {
    r7Status = "below";
    r7Headline = "설명회 책자 정리 기준: 정시 개방 시 통사·통과 2과목 모두 반영 대학 다수";
    r7Body =
      "설명회 책자 전사 기준 서울 14개교 중 12개교가 2028 정시에서 통사·통과 모두 반영으로 기재되어 있어요(예외: 건국대·한국외대, 성대·이대 다군, 경희대 문과). 2028 최종 모집요강으로 반드시 교차검증하세요.";
  } else if (jeongsiRoute !== "susi_only" && bothInJeongsi.length === 0) {
    r7Status = "near";
    r7Headline = "설명회 책자 정리 기준: 선택 대학은 정시 1과목 반영 예외 구간";
    r7Body = `선택한 대학(${targetUnivs.map((u) => u.name).join("·")})은 책자 전사 기준 2028 정시 탐구 1과목 반영(또는 문과 예외)으로 분류돼요. 최종 확정 전 2028 대학별 공식 모집요강을 확인하세요.`;
  } else {
    r7Status = "above";
    r7Headline = "설명회 책자 정리 기준: 수시 전용 시 탐구 1과목 최저 대학 다수";
    r7Body = `책자 전사 기준 서울 14개교 중 9개교는 수시 최저에 탐구 1과목 반영 가능으로 기재되어 있어요. 2과목 반영 가능 대학(${bothInSusiMin.map((u) => u.name).join("·") || "연세·성균관·중앙·동국"})과 2028 최종 모집요강을 꼭 확인하세요.`;
  }

  results.push({
    id: "R7",
    title: "2028 수능 탐구(통사·통과) 반영 참고표",
    status: r7Status,
    headline: r7Headline,
    body: r7Body,
    rules: ["R7"],
    confidenceGrade: "B",
    evidenceLevel: "B",
    verified: false,
    replacesOfficialJudgment: false,
    badgeText: "책자 정리 참고 (2028 최종 공식 모집요강 확인 필수)",
  });

  return {
    grade5Equiv,
    decisions: results,
    inquiryCountCheck: verifyInquiryCounts(inquiryData),
    officialPlanLinks: OFFICIAL_PLAN_LINKS,
  };
}
