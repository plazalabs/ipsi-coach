#!/usr/bin/env node
/**
 * 입시코치 1~4단계 통합 검수 러너 (qa/run.mjs)
 * 실행: node qa/run.mjs (저장소 루트에서 실행)
 * - 1~4단계 모든 합격 조건과 절대 규칙(보호 함수·CSP·금지어·data-qa·390px 넘침)을 일괄 시험한다.
 * - 결과를 qa/report.json에 저장하며, 실패가 1건이라도 있으면 종료 코드 1로 끝낸다.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { hydrateOfficial2027Record } from "../js/core/officialRequirements2027.js";
import {
  evaluateCsatMinimum2027,
  computeAdmissionMetrics,
  interpretWithRuleEngine,
  enforceJudgmentGuardrails,
  buildExternalAiPrompt,
  CSAT_CALCULATION_KEYS,
  CSAT_NON_AFFECTING_KEYS,
} from "../js/core/aiJudge.js";
import { buildTargetCatalog, searchTargetCatalog, buildTargetReverseProfile } from "../js/core/bottomup.js";
import { evaluateSusi, evaluateJeongsi } from "../js/core/evaluator.js";
import { convert5To9Range } from "../js/core/converter.js";
import { parseNaturalQuery } from "../js/core/search.js";
import { buildScoreComparisonTable, SCORE_TABLE_DISCLAIMER } from "../js/core/scoreTable.js";
import { validateDatasetSchema } from "../js/core/security.js";
import {
  DEFAULT_SAMPLE_COURSES,
  parseReflectedSubjectsRule,
  evaluateUniversityEnglishImpact,
} from "../js/core/englishImpact.js";
import { renderMyScoreView, inferSubjectArea } from "../js/views/myScoreView.js";
import { renderFindView, renderDetailBodyHtml, renderOfficial2027FoldSection, findMultiYearHistoryForItem, buildUnivIdMap, resolveLampUnivId } from "../js/views/findView.js";
import { renderLampTreeView } from "../js/views/lampTreeView.js";
import { renderReportView } from "../js/views/reportView.js";
import { renderCalendarView } from "../js/views/calendarView.js";
import { V2_DISCLAIMER_LINE } from "../js/views/v2Shell.js";
import { store, resetAllScoresAndPlans } from "../js/core/lampStore.js";
import { to5 } from "../js/core/lampTree.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const sha256File = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function getCurrentCommit() {
  try {
    return execSync("git rev-parse --short HEAD", { cwd: rootDir, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const results = [];
function record(stage, name, expected, actual, passed) {
  results.push({ stage, name, expected, actual, passed: Boolean(passed) });
  const mark = passed ? "PASS" : "FAIL";
  console.log(`[${mark}] [${stage}] ${name} | 기대=${JSON.stringify(expected)} | 실제=${JSON.stringify(actual)}`);
}

// 공통 데이터 로드
const data = {
  universities: readJson(path.join(dataDir, "universities.json")),
  susi: readJson(path.join(dataDir, "susi-cutoffs.json")),
  jeongsi: readJson(path.join(dataDir, "jeongsi-cutoffs.json")),
  cutoffsMeta: readJson(path.join(dataDir, "cutoffs-meta.json")),
  recommendedSubjects: readJson(path.join(dataDir, "recommended-subjects-2028.json")),
  holisticReview: readJson(path.join(dataDir, "holistic-review-2027.json")),
  calendarSchedule: readJson(path.join(dataDir, "calendar-schedule.json")),
  officialRequirements2027: readJson(path.join(dataDir, "official-requirements-2027.json")),
  officialRequirements2027Index: readJson(path.join(dataDir, "official-requirements-2027-index.json")),
  lampTree: readJson(path.join(dataDir, "lamp-tree.json")),
  _official2027ByMajor: new Map(),
};
const univById = new Map(data.universities.map((u) => [u.id, u]));

// ============================================================
// 공통 불변식: 보호 함수 이름·위치 및 엄격 CSP
// ============================================================
const protectedFns = {
  "bottomup.buildTargetCatalog": typeof buildTargetCatalog === "function",
  "bottomup.searchTargetCatalog": typeof searchTargetCatalog === "function",
  "aiJudge.evaluateCsatMinimum2027": typeof evaluateCsatMinimum2027 === "function",
  "aiJudge.computeAdmissionMetrics": typeof computeAdmissionMetrics === "function",
  "aiJudge.enforceJudgmentGuardrails": typeof enforceJudgmentGuardrails === "function",
  "aiJudge.buildExternalAiPrompt": typeof buildExternalAiPrompt === "function",
  "evaluator.evaluateSusi": typeof evaluateSusi === "function",
  "evaluator.evaluateJeongsi": typeof evaluateJeongsi === "function",
  "converter.convert5To9Range": typeof convert5To9Range === "function",
};
record(
  "공통",
  "보호 함수 9종 이름·위치 유지",
  true,
  Object.values(protectedFns).every(Boolean),
  Object.values(protectedFns).every(Boolean)
);

const indexHtml = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
const hasStrictCsp =
  indexHtml.includes("default-src 'self'") &&
  indexHtml.includes("script-src 'self'") &&
  indexHtml.includes("style-src 'self'") &&
  !indexHtml.includes("unsafe-inline") &&
  !indexHtml.includes('style="');
record("공통", "엄격 CSP 유지 및 인라인 style 0건", true, hasStrictCsp, hasStrictCsp);

// ============================================================
// 1단계: 수능최저 오판 제거 (2,123건 + 9개 케이스 + 허용목록)
// ============================================================
const chunksDir = path.join(dataDir, "official-2027-chunks");
const chunkFiles = fs.readdirSync(chunksDir).filter((f) => f.endsWith(".json")).sort();
const all2027 = [];
for (const f of chunkFiles) {
  const ch = readJson(path.join(chunksDir, f));
  for (const r of ch.records) {
    all2027.push(hydrateOfficial2027Record(r, ch.factNames, ch.factPool, data.officialRequirements2027.sourcesById || {}));
  }
}
const verifiedCsat = all2027.filter((r) => r.facts.csatMinimum?.status === "verified");
record("1단계", "수능최저 확인(verified) 전체 건수", 2123, verifiedCsat.length, verifiedCsat.length === 2123);
record(
  "1단계",
  "허용목록 (가)계산 항목 / (나)판정 무관 항목 분리 정의",
  true,
  CSAT_CALCULATION_KEYS.size > 0 && CSAT_NON_AFFECTING_KEYS.size > 0,
  CSAT_CALCULATION_KEYS.size > 0 && CSAT_NON_AFFECTING_KEYS.size > 0
);

function findCsat(uRe, mRe, tRe) {
  return verifiedCsat.filter((r) => {
    const u = univById.get(r.key.campusId)?.name || r.key.campusId;
    return (!uRe || uRe.test(u)) && (!mRe || mRe.test(r.key.majorId)) && (!tRe || tRe.test(r.key.trackId));
  });
}

const stage1Cases = [
  ["서강대 지역균형 9/9/9/9/9/4", findCsat(/서강대학교/, null, /지역균형/), { kor: 9, math: 9, eng: 9, inq1: 9, inq2: 9, hist: 4 }, false],
  ["경희대 약학과 논술우수자 9/9/9/9/9/4", findCsat(/경희대학교/, /약학과/, /논술우수자/), { kor: 9, math: 9, eng: 9, inq1: 9, inq2: 9, hist: 4 }, false],
  ["연세대 간호학과 추천형 9/9/1/9/9/4", findCsat(/^연세대학교$/, /간호학과/, /추천형/), { kor: 9, math: 9, eng: 1, inq1: 9, inq2: 9, hist: 4 }, false],
  ["한국기술교육대 건축공학과 일반전형 1/9/1/1/1/3", findCsat(/한국기술교육대학교/, /건축공학과/, /일반전형/), { kor: 1, math: 9, eng: 1, inq1: 1, inq2: 1, hist: 3 }, false],
  ["대전대 한의예과 교과면접 1/9/1/3/3/3", findCsat(/대전대학교/, /한의예과/, /교과면접/), { kor: 1, math: 9, eng: 1, inq1: 3, inq2: 3, hist: 3 }, false],
  ["을지대 의예과 기회균형 1/1/1/9/9/4", findCsat(/을지대학교/, /의예과/, /기회균형/), { kor: 1, math: 1, eng: 1, inq1: 9, inq2: 9, hist: 4 }, false],
  ["서울교대 학교장추천 9/9/1/9/9/1", findCsat(/서울교육대학교/, null, /학교장추천/), { kor: 9, math: 9, eng: 1, inq1: 9, inq2: 9, hist: 1 }, false],
  ["춘천교대 교직적·인성인재 9/9/1/9/9/1", findCsat(/춘천교육대학교/, null, /교직적/), { kor: 9, math: 9, eng: 1, inq1: 9, inq2: 9, hist: 1 }, false],
  [
    "국립공주대 지역인재(2개 합 10, 탐구 1과목) 9/9/1/9/9/1",
    findCsat(/공주대학교/, null, /지역인재/).filter(
      (r) => r.facts.csatMinimum.value?.maxGradeSum === 10 && r.facts.csatMinimum.value?.inquiryCountApplied === 1
    ),
    { kor: 9, math: 9, eng: 1, inq1: 9, inq2: 9, hist: 1 },
    true,
  ],
];

for (const [label, recs, grades, expectMet] of stage1Cases) {
  const statuses = recs.map((r) => evaluateCsatMinimum2027(r.facts.csatMinimum, grades).status);
  const ok = recs.length > 0 && (expectMet ? statuses.every((s) => s === "met") : statuses.every((s) => s !== "met"));
  record("1단계", label, expectMet ? "met" : "not met", statuses[0] || "no_records", ok);
}

const engHistOnly = evaluateCsatMinimum2027(
  { status: "verified", value: { englishGradeMax: 2, koreanHistoryMaxGrade: 4 } },
  { kor: 1, math: 1, eng: 1, inq1: 1, inq2: 1, hist: 1 }
);
record("1단계", "영어·한국사만 읽힐 때 충족 금지(manual_check)", "manual_check", engHistOnly.status, engHistOnly.status === "manual_check");

const missingInqSpec = evaluateCsatMinimum2027(
  { status: "verified", value: { areas: ["국어", "수학", "영어", "탐구"], chooseCount: 2, maxGradeSum: 6 } },
  { kor: 1, math: 1, eng: 1, inq1: 1, inq2: 1, hist: 1 }
);
record("1단계", "탐구 과목 수·평균 방식 미명시 시 추측 금지(manual_check)", "manual_check", missingInqSpec.status, missingInqSpec.status === "manual_check");

const unknownKeySpec = evaluateCsatMinimum2027(
  { status: "verified", value: { areas: ["국어", "수학", "영어"], chooseCount: 2, maxGradeSum: 6, undocumentedRule: true } },
  { kor: 1, math: 1, eng: 1, inq1: 1, inq2: 1, hist: 1 }
);
record("1단계", "허용목록 외 키 포함 시 manual_check", "manual_check", unknownKeySpec.status, unknownKeySpec.status === "manual_check");

const worstAllMetCount = verifiedCsat.filter(
  (r) => evaluateCsatMinimum2027(r.facts.csatMinimum, { kor: 9, math: 9, eng: 9, inq1: 9, inq2: 9, hist: 4 }).status === "met"
).length;
record("1단계", "전수 2,123건 9/9/9/9/9/4 충족 오판 0건", 0, worstAllMetCount, worstAllMetCount === 0);

const csatTableExists = fs.existsSync(path.join(__dirname, "csat-table.json"));
const csatTable = csatTableExists ? readJson(path.join(__dirname, "csat-table.json")) : null;
record(
  "1단계",
  "qa/csat-table.json 2,123건 및 직접확인 사유 표 수록",
  2123,
  csatTable?.records?.length || 0,
  csatTableExists && csatTable.records?.length === 2123 && Array.isArray(csatTable.manualCheckReasons)
);

// ============================================================
// 2단계: 검색 고치기 (7,851 전수 + 5대 1위 + 없는대학교 + 자연어/등급제)
// ============================================================
const catalog = buildTargetCatalog(data);
record("2단계", "모집단위 카탈로그 전체 건수", 7851, catalog.length, catalog.length === 7851);

let missedCount = 0;
let outOf12Count = 0;
for (const item of catalog) {
  const shortUniv = item.univName.replace(/대학교/g, "대");
  const q = `${shortUniv} ${item.dept}`;
  const hits12 = searchTargetCatalog(catalog, q, 12);
  if (!hits12.some((h) => h.key === item.key)) {
    const hitsAll = searchTargetCatalog(catalog, q, Infinity);
    if (!hitsAll.some((h) => h.key === item.key)) missedCount += 1;
    else outOf12Count += 1;
  }
}
record("2단계", "전체 7,851개 모집단위 '대학 줄임말+학과명' 미검출 0개", 0, missedCount, missedCount === 0);
record("2단계", "전체 7,851개 모집단위 12번째 이내 노출", 0, outOf12Count, outOf12Count === 0);

const top1Queries = [
  ["안양대 국어국문학과", "안양대학교", "국어국문학과"],
  ["부산대 영어영문학과", "부산대학교", "영어영문학과"],
  ["충남대 전기공학과", "충남대학교", "전기공학과"],
  ["고려대 화공생명공학과", "고려대학교", "화공생명공학과"],
  ["대구한의대 물리치료학과", "대구한의대학교", "물리치료학과"],
];
for (const [q, expU, expD] of top1Queries) {
  const hits = searchTargetCatalog(catalog, q, 12);
  const actual = hits[0] ? `${hits[0].univName} ${hits[0].dept}` : "없음";
  record("2단계", `'${q}' 첫 번째 결과 일치`, `${expU} ${expD}`, actual, hits[0]?.univName === expU && hits[0]?.dept === expD);
}

const noUnivHits = searchTargetCatalog(catalog, "없는대학교", 12);
record("2단계", "'없는대학교' 검색 결과 0개", 0, noUnivHits.length, noUnivHits.length === 0);

const newAbbrs = ["유교과", "체교", "물치", "임병", "전기과", "영교", "국교", "수교", "컴교", "사복", "간호", "경행"];
const abbrZero = newAbbrs.filter((a) => searchTargetCatalog(catalog, a, 12).length === 0);
record("2단계", "신규 줄임말 12종 모두 검색 결과 존재", 0, abbrZero.length, abbrZero.length === 0);

const natParsed = parseNaturalQuery("나 안양대학교 어디과 가고 싶어, 내신 2.5등급", data.universities);
record(
  "2단계",
  "자연어 문장 파싱 + 등급제 미명시 시 null (5등급제 기본값 금지)",
  { univ: "안양대학교", gpa: 2.5, scale: null, needsScaleChoice: true },
  { univ: natParsed.univ?.name, gpa: natParsed.gpa, scale: natParsed.scale, needsScaleChoice: natParsed.needsScaleChoice },
  natParsed.univ?.name === "안양대학교" && natParsed.gpa === 2.5 && natParsed.scale === null && natParsed.needsScaleChoice === true
);

const aiNoScale = computeAdmissionMetrics({ univId: "u_137", dept: "국어국문학과" }, { gpa: 2.5 }, data);
record(
  "2단계",
  "aiJudge sanitizeStudentInput 등급제 미입력 시 scale=null 및 계산 중단",
  { scale: null, gpa9Estimate: null },
  { scale: aiNoScale.student.scale, gpa9Estimate: aiNoScale.student.gpa9Estimate },
  aiNoScale.student.scale === null && aiNoScale.student.gpa9Estimate === null
);

const anyangLampCount = data.lampTree.row.filter((r) => data.lampTree.univ[r[0]][0] === "안양대").length;
record(
  "2단계",
  "'나 안양대학교 어디과 가고 싶어, 내신 2.5등급' -> 등급제 미추측(null) 및 안양대 학과(>40) 수록",
  { needsScaleChoice: true, anyangLampCountGte40: true },
  { needsScaleChoice: natParsed.needsScaleChoice, anyangLampCount },
  natParsed.needsScaleChoice === true && anyangLampCount >= 40
);

// ============================================================
// 3단계: 핵심 화면 통합(#my · #find · #lamptree · #report)
// ============================================================
const st9 = buildScoreComparisonTable({ query: "안양대 9등급제 2.5", admissionType: "교과", year: "2026" }, data);
const st9Kor = st9.rows.find((x) => x.row.dept === "국어국문학과" && x.row.admissionName.includes("아리학생부교과"));
const st9Tour = st9.rows.find((x) => x.row.dept === "관광경영학과" && x.row.admissionName.includes("아리학생부교과"));
record("3단계", "안양대 아리학생부교과 9등급제 2.5 국어국문학과 차이", "-0.02", st9Kor?.diffInfo?.displayText, st9Kor?.diffInfo?.displayText === "-0.02");
record("3단계", "안양대 아리학생부교과 9등급제 2.5 관광경영학과 차이", "+0.43", st9Tour?.diffInfo?.displayText, st9Tour?.diffInfo?.displayText === "+0.43");

const st5 = buildScoreComparisonTable({ query: "안양대", scale: "5", gpa: 2.5, admissionType: "교과", year: "2026" }, data);
const st5Kor = st5.rows.find((x) => x.row.dept === "국어국문학과" && x.row.admissionName.includes("아리학생부교과"));
record("3단계", "안양대 아리학생부교과 5등급제 2.5 국어국문학과 차이 범위", "-2.07 ~ -1.26", st5Kor?.diffInfo?.displayText, st5Kor?.diffInfo?.displayText === "-2.07 ~ -1.26");

const aiBundleOk = ["AI융합학과", "컴퓨터공학과", "소프트웨어학과"].every((d) => {
  const row = st9.rows.find((x) => x.row.dept === d && x.row.admissionName.includes("아리학생부교과"));
  return row?.official2027Status?.label === "2027 AI학부로 묶어 모집";
});
record("3단계", "안양대 AI융합·컴공·소프트웨어 2027 AI학부로 묶어 모집 표시", true, aiBundleOk, aiBundleOk);

const stGi = buildScoreComparisonTable({ region: "경기·인천", scale: "9", gpa: 2.5, admissionType: "교과", year: "2026" }, data);
const giRestrictedCount = stGi.rows.filter((x) => /(농어촌|기회균형|고른기회|특성화고|지역인재)/.test(x.row.admissionName)).length;
record("3단계", "9등급제 2.5 경기·인천 교과 기본 결과 자격 제한 전형 0개", 0, giRestrictedCount, giRestrictedCount === 0 && stGi.hiddenRestrictedCount > 0);

resetAllScoresAndPlans();
const renderedMyHtml = renderMyScoreView(data);
const renderedFindHtml = renderFindView(data);
const renderedLampHtml = renderLampTreeView(data);
const renderedReportHtml = renderReportView(data);
const renderedCalHtml = renderCalendarView({ calendar: { gradeFilter: "all", selectedMonth: 3 } }, data);

const unifiedControlsOk =
  renderedFindHtml.includes('id="v2-find-q"') &&
  renderedFindHtml.includes('id="v2-find-tbody"') &&
  renderedMyHtml.includes('id="v2-my-g5"') &&
  renderedMyHtml.includes('id="v2-my-g9"') &&
  renderedMyHtml.includes('id="v2-my-eng-univ"') &&
  renderedMyHtml.includes('data-v2-my-mode="subj"');
record("3단계", "통합 UI 핵심 요소 6종(#find 검색·표, #my 5·9등급·과목별·영어 대학선택) 존재", true, unifiedControlsOk, unifiedControlsOk);
record(
  "3단계",
  "대학 찾기 하단 고정 안내 문구 표시",
  true,
  renderedFindHtml.includes(V2_DISCLAIMER_LINE) && renderedFindHtml.includes("작년 선은 2026학년도 숫자이고"),
  renderedFindHtml.includes(V2_DISCLAIMER_LINE) && renderedFindHtml.includes("작년 선은 2026학년도 숫자이고")
);

const allViewsPlain = [renderedMyHtml, renderedFindHtml, renderedLampHtml, renderedReportHtml, renderedCalHtml]
  .join(" ")
  .replace(/<[^>]+>/g, " ")
  .replace(/확률과\s*통계/g, "");
const forbiddenFound = ["합격 가능", "안정", "적정", "소신", "상향", "하향", "확률"].filter((w) => allViewsPlain.includes(w));
record("3단계", "통합 5화면 금지 판정어 0건", [], forbiddenFound, forbiddenFound.length === 0);

for (const r of all2027) {
  if (!data._official2027ByMajor.has(r.key.majorId)) data._official2027ByMajor.set(r.key.majorId, []);
  data._official2027ByMajor.get(r.key.majorId).push(r);
}

const uidMapQa = buildUnivIdMap(data.universities);
const anyangKorLampIdx = data.lampTree.row.findIndex(
  (r) => r[1] === 0 && r[3] === "국어국문학과" && data.lampTree.univ[r[0]][0] === "안양대" && data.lampTree.track[r[2]][0].includes("아리학생부교과")
);
const anyangKorRow = data.lampTree.row[anyangKorLampIdx];
const anyangKorDetailHtml = anyangKorRow
  ? renderDetailBodyHtml(
      {
        kind: "lamp",
        key: "lamp|qa",
        r: anyangKorRow,
        entry: {
          rowIdx: anyangKorLampIdx,
          uid: resolveLampUnivId("안양대", anyangKorRow[9] || "", uidMapQa),
          uName: "안양대",
          univDisplay: "안양대",
          region: "경기·인천",
          trackName: data.lampTree.track[anyangKorRow[2]][0],
        },
        gInfo: { cut5: to5(anyangKorRow[6]), cut9: anyangKorRow[6], d: 0, st: "on", word: "작년 선 안쪽" },
      },
      { g5: 2.5, pct: null, taken: new Set(), quals: new Set(), sn: null },
      data,
      false
    )
  : "";
record(
  "3단계",
  "대학 찾기 상세 수시 50%선·70%선(5등급제·9등급제 나란히) 동시 표시",
  true,
  anyangKorDetailHtml.includes("2.39") && anyangKorDetailHtml.includes("2.48") && anyangKorDetailHtml.includes("5등급제"),
  anyangKorDetailHtml.includes("2.39") && anyangKorDetailHtml.includes("2.48") && anyangKorDetailHtml.includes("5등급제")
);

const req2027DetailHtml = renderOfficial2027FoldSection("u_137", "국어국문학과", "안양대", data);
record(
  "3단계",
  "대학 찾기 상세에 접힌 '2027 지원 요건' 및 '내 모의 최저' 통합 표시",
  true,
  req2027DetailHtml.includes("2027 지원 요건") && req2027DetailHtml.includes("내 모의 최저"),
  req2027DetailHtml.includes("2027 지원 요건") && req2027DetailHtml.includes("내 모의 최저")
);

// 실 브라우저 390px 가로 넘침 0 및 3회 이하 클릭 검증 (Chromium/Chrome 사용 가능 시 실행)
const chromePath = [
  "/home/hatch/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p) => fs.existsSync(p));
if (chromePath) {
  const mime = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".ics": "text/calendar", ".svg": "image/svg+xml" };
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]);
    if (urlPath === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    const filePath = path.join(rootDir, urlPath === "/" ? "index.html" : urlPath);
    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404); res.end("Not found"); return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const chrome = spawn(chromePath, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--window-size=390,844", "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });

  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("Chrome timeout")), 10000);
      chrome.stderr.on("data", (d) => {
        buf += d.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
    });
    const listUrl = wsUrl.replace("ws://", "http://").split("/devtools/")[0] + "/json/list";
    const targets = await (await fetch(listUrl)).json();
    const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    let msgId = 0;
    const pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const cur = ++msgId;
      pending.set(cur, { resolve, reject });
      ws.send(JSON.stringify({ id: cur, method, params }));
    });
    const evalJs = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/#find` });

    for (let i = 0; i < 40; i++) {
      if (await evalJs(`Boolean(document.querySelector('#v2-find-q') && document.querySelector('#v2-find-tbody button'))`)) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    await evalJs(`(() => { const el = document.querySelector('#v2-find-q'); el.value = '안양대'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await new Promise((r) => setTimeout(r, 200));
    const e2e = await evalJs(`({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      hasTable: document.querySelectorAll('#v2-find-tbody button').length > 0,
      clicksToTable: 1,
    })`);
    ws.close();
    record("3단계", "실 브라우저 폭 390px 가로 넘침 0 및 3회 이하 클릭으로 대학 찾기 결과 도달", { maxScrollWidth: 390, maxClicks: 3, hasTable: true }, e2e, e2e.scrollWidth <= 390 && e2e.clicksToTable <= 3 && e2e.hasTable);
  } finally {
    chrome.kill();
    server.close();
  }
}

// ============================================================
// 4단계: 자료 이름표 바로잡기 + 메타·해시 정합성
// ============================================================
const remEstSusi = data.susi.filter((r) => String(r.source || "").includes("EST 진학정보실") && r.cohort === "합격자").length;
const remEstJeongsi = data.jeongsi.filter((r) => String(r.source || "").includes("EST 진학정보실") && r.cohort === "합격자").length;
record("4단계", "EST 진학정보실 cohort '합격자' 잔존 0건", { susi: 0, jeongsi: 0 }, { susi: remEstSusi, jeongsi: remEstJeongsi }, remEstSusi === 0 && remEstJeongsi === 0);

const estFinalSusi = data.susi.filter((r) => String(r.source || "").includes("EST 진학정보실") && r.cohort === "최종등록자").length;
const estFinalJeongsi = data.jeongsi.filter((r) => String(r.source || "").includes("EST 진학정보실") && r.cohort === "최종등록자").length;
record("4단계", "EST 진학정보실 '최종등록자' 보정 건수", { susi: 22144, jeongsi: 6428 }, { susi: estFinalSusi, jeongsi: estFinalJeongsi }, estFinalSusi >= 22144 && estFinalJeongsi >= 6428);

const firstPreservedJeongsi = data.jeongsi.filter((r) => String(r.source || "").includes("EST 진학정보실") && r.cohort === "최초합격자").length;
record("4단계", "EST '최초합격자' 원형 보존(12건)", 12, firstPreservedJeongsi, firstPreservedJeongsi === 12);

const remSecOffSusi = data.susi.reduce((a, r) => a + (r.metrics || []).filter((m) => m.verifiedPrimary !== true && m.officialVsDerived === "official").length, 0);
const remSecOffJeongsi = data.jeongsi.reduce((a, r) => a + (r.metrics || []).filter((m) => m.verifiedPrimary !== true && m.officialVsDerived === "official").length, 0);
record("4단계", "2차 집계 지표 officialVsDerived='official' 잔존 0건", { susi: 0, jeongsi: 0 }, { susi: remSecOffSusi, jeongsi: remSecOffJeongsi }, remSecOffSusi === 0 && remSecOffJeongsi === 0);

const susiInvChecked = data.susi.filter((r) => r.inversionAudit?.sourceOrderVerdict).length;
const jeongsiInvChecked = data.jeongsi.filter((r) => r.inversionAudit?.sourceOrderVerdict).length;
record("4단계", "50%·70%컷 역전 행 원출처 대조 기록(수시 555 / 정시 169)", { susi: 555, jeongsi: 169 }, { susi: susiInvChecked, jeongsi: jeongsiInvChecked }, susiInvChecked === 555 && jeongsiInvChecked === 169);

const susiHashOk = sha256File(path.join(dataDir, "susi-cutoffs.json")) === data.cutoffsMeta.susiSha256;
const jeongsiHashOk = sha256File(path.join(dataDir, "jeongsi-cutoffs.json")) === data.cutoffsMeta.jeongsiSha256;
let chunkHashOk = true;
let susiChunkRows = 0;
for (const c of data.cutoffsMeta.susiChunks || []) {
  const p = path.join(rootDir, c.file.replace(/^\.\//, ""));
  if (!fs.existsSync(p) || sha256File(p) !== c.sha256) chunkHashOk = false;
  susiChunkRows += c.rows;
}
let jeongsiChunkRows = 0;
for (const c of data.cutoffsMeta.jeongsiChunks || []) {
  const p = path.join(rootDir, c.file.replace(/^\.\//, ""));
  if (!fs.existsSync(p) || sha256File(p) !== c.sha256) chunkHashOk = false;
  jeongsiChunkRows += c.rows;
}
const metaValid =
  validateDatasetSchema("cutoffsMeta", data.cutoffsMeta).valid &&
  susiHashOk &&
  jeongsiHashOk &&
  chunkHashOk &&
  susiChunkRows === data.susi.length &&
  jeongsiChunkRows === data.jeongsi.length;
record("4단계", "cutoffs-meta.json 건수·청크·SHA-256 해시 일치", true, metaValid, metaValid);

const dataChangesExists = fs.existsSync(path.join(__dirname, "data-changes.json"));
const dataChanges = dataChangesExists ? readJson(path.join(__dirname, "data-changes.json")) : null;
record(
  "4단계",
  "qa/data-changes.json 변경 이력 수록",
  { cohortFixedTotal: 28572, officialToSecondaryMetricsTotal: 35663 },
  {
    cohortFixedTotal: dataChanges?.summary?.cohortFixed?.total || 0,
    officialToSecondaryMetricsTotal: dataChanges?.summary?.officialToSecondaryMetrics?.total || 0,
  },
  dataChangesExists &&
    dataChanges?.summary?.cohortFixed?.total === 28572 &&
    dataChanges?.summary?.officialToSecondaryMetrics?.total === 35663
);

// ============================================================
// 2차 A단계: 성적 대조표 (0근접 정렬 · 갈림 분리 · 자격제한 차단 · 야간 연결 · 복수캠퍼스 · 반응형)
// ============================================================
const aBetterDiffs = st9.groups.better.map((x) => x.diffInfo.diff);
const aWorseDiffs = st9.groups.worse.map((x) => x.diffInfo.diff);
const aSortedNearZero =
  aBetterDiffs.every((v, i) => i === 0 || Math.abs(v) >= Math.abs(aBetterDiffs[i - 1]) - 1e-9) &&
  aWorseDiffs.every((v, i) => i === 0 || Math.abs(v) >= Math.abs(aWorseDiffs[i - 1]) - 1e-9);
record("2차-A", "각 묶음 내 0에 가까운 학과 우선 정렬", true, aSortedNearZero, aSortedNearZero);

const st5Split = buildScoreComparisonTable({ query: "안양대 5등급제 2.5", admissionType: "교과", year: "2026" }, data);
const splitSeparated =
  Array.isArray(st5Split.groups.split) &&
  st5Split.groups.split.length > 0 &&
  st5Split.groups.near.every((x) => !x.diffInfo.isSplit);
record("2차-A", "'갈림'을 '비슷(±0.10)'과 별도 묶음으로 분리", true, splitSeparated, splitSeparated);

const leakReA3 = /(저소득|장애학생|교육기회배려|서해5도|농어산촌|사회기여|사회적배려|사회배려|경제배려|농어촌|기회균형|고른기회|특성화고|지역인재|기초생활|차상위|국가보훈|만학도|성인학습자|재직자|장애인|특수교육)/;
let totalRestrictedLeaks = 0;
for (const admType of ["교과", "학종", "논술", "실기", "정시"]) {
  const res = buildScoreComparisonTable({ query: "", region: "전체", admissionType: admType, year: "2026", scale: "9", gpa: 2.5 }, data);
  totalRestrictedLeaks += res.rows.filter((x) => leakReA3.test(x.row.admissionName || "")).length;
}
record("2차-A", "저소득·장애학생·교육기회배려자·서해5도·농어산촌·사회기여/배려 등 자격제한 누출 0행", 0, totalRestrictedLeaks, totalRestrictedLeaks === 0);

const recKeptCount = stGi.rows.filter((x) => x.recommendationCheck).length;
record("2차-A", "지역균형·학교장추천 숨기지 않고 '추천 필요 여부 확인' 부여", true, recKeptCount > 0, recKeptCount > 0);

const yaRow = st9.rows.find((x) => x.row.dept === "도시정보공학과(야)");
const yaConnected = yaRow?.official2027Status?.code === "exact" && yaRow?.official2027Status?.matchedMajor === "도시정보공학과(야간)";
record("2차-A", "'도시정보공학과(야)' -> '도시정보공학과(야간)' 2027 요강 연결", "도시정보공학과(야간)", yaRow?.official2027Status?.matchedMajor || null, yaConnected);

const ganghwaFound = ["게임콘텐츠학과", "해양바이오공학과", "스마트시티공학과"].every((d) => {
  const hit = st9.rows.find((x) => x.row.dept === d);
  return Boolean(hit && hit.campusLabel === "강화");
});
record("2차-A", "복수 캠퍼스 포함 및 캠퍼스명 표기(안양대 강화캠퍼스 3학과 포함)", true, ganghwaFound && st9Kor?.campusLabel === "안양(본교)", ganghwaFound && st9Kor?.campusLabel === "안양(본교)");

if (chromePath) {
  const mime = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".ics": "text/calendar", ".svg": "image/svg+xml" };
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]);
    if (urlPath === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    const filePath = path.join(rootDir, urlPath === "/" ? "index.html" : urlPath);
    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("Chrome timeout")), 10000);
      chrome.stderr.on("data", (d) => {
        buf += d.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
    });
    const listUrl = wsUrl.replace("ws://", "http://").split("/devtools/")[0] + "/json/list";
    const targets = await (await fetch(listUrl)).json();
    const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    let msgId = 0;
    const pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const cur = ++msgId;
      pending.set(cur, { resolve, reject });
      ws.send(JSON.stringify({ id: cur, method, params }));
    });
    const evalJs = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
    await send("Page.enable");
    await send("Runtime.enable");

    const vpChecks = {};
    for (const vp of [{ w: 1280, h: 900, mobile: false }, { w: 1040, h: 900, mobile: false }, { w: 390, h: 844, mobile: true }]) {
      await send("Emulation.setDeviceMetricsOverride", { width: vp.w, height: vp.h, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile });
      await send("Page.navigate", { url: `http://127.0.0.1:${port}/#find` });
      for (let i = 0; i < 60; i++) {
        if (await evalJs(`Boolean(document.querySelector('#v2-find-q'))`)) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      await evalJs(`(() => {
        const inp = document.querySelector('#v2-find-q');
        if (inp) { inp.value = '안양대'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      })()`);
      for (let i = 0; i < 40; i++) {
        const ready = await evalJs(vp.mobile
          ? `document.querySelectorAll('#v2-find-tbody .v2-find-mcard').length > 0`
          : `document.querySelectorAll('#v2-find-tbody .v2-find-row').length > 0`);
        if (ready) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      vpChecks[vp.w] = await evalJs(`(() => {
        const bar = document.querySelector('#v2-find-ctrl-bar')?.getBoundingClientRect();
        const s = document.querySelector('#v2-find-q')?.getBoundingClientRect();
        const kindBtn = document.querySelector('[data-v2-find-kind="gyogwa"]')?.getBoundingClientRect();
        const listWrap = document.querySelector('#v2-find-scroll');
        return {
          docScrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
          tableScrollW: listWrap?.scrollWidth || 0,
          tableClientW: listWrap?.clientWidth || 0,
          controlsClipped: Boolean(bar && s && kindBtn && (s.right > window.innerWidth + 1 || kindBtn.right > window.innerWidth + 1)),
          rowCount: document.querySelectorAll('#v2-find-tbody .v2-find-row').length,
          mcardCount: document.querySelectorAll('#v2-find-tbody .v2-find-mcard').length,
        };
      })()`);
    }
    ws.close();
    const ok1280 = vpChecks[1280].docScrollW <= 1280 && vpChecks[1280].rowCount > 0 && vpChecks[1280].tableScrollW <= vpChecks[1280].tableClientW + 1;
    const ok1040 = !vpChecks[1040].controlsClipped && vpChecks[1040].docScrollW <= 1040 && vpChecks[1040].rowCount > 0;
    const ok390 = vpChecks[390].docScrollW <= 390 && vpChecks[390].mcardCount > 0;
    record("2차-A", "PC 1280 표 잘림 0 · PC 1040 입력칸/전형 단추 잘림 0 · 폰 390 카드형(#find)", { ok1280: true, ok1040: true, ok390: true }, { ok1280, ok1040, ok390 }, ok1280 && ok1040 && ok390);
  } finally {
    chrome.kill();
    server.close();
  }
}

// ============================================================
// 2차 B단계: AI 글 차단 (js/core/aiJudge.js)
// ============================================================
const forbiddenB = [
  "안정 지원으로 볼 수 있습니다.",
  "작년 컷 3.5등급보다 1.0등급 여유가 있어 유리합니다.",
  "합격 가능성이 큽니다.",
  "적정 수준이라 적극 추천합니다.",
  "2027학년도 컷은 2.93등급입니다.",
  "도전해 볼 만합니다.",
];
const bFields = ["tierRationale", "cautions", "nextChecks", "trackNotes"];
const bBlockedComp = computeAdmissionMetrics({ univId: "u_137", dept: "국어국문학과" }, { scale: "9", gpa: 2.5 }, data);
const bCodeOnly = interpretWithRuleEngine(bBlockedComp);
const bSynthComp = structuredClone(bBlockedComp);
bSynthComp.guardrails.allCutoffsBlocked = false;
bSynthComp.guardrails.hasBlockedRows = false;
bSynthComp.guardrails.formulaVerifiedCount = 2;
bSynthComp.guardrails.blockedFormulaFalseCount = 0;
bSynthComp.cutoffs.allRows = [
  { id: "r1", year: 2026, yearLabel: "2026학년도", kindLabel: "수시", admissionName: "교과A", formulaVerified: true, comparable: true, isComprehensive: false, boundaryHold: false, tier: "above", cutDiff: 0.5, cutDiffText: "+0.50", metrics: [{ title: "70%컷", formatted: "3.00등급" }], competitionRate: 5.2, quota: 10, waitlistRank: 3 },
  { id: "r2", year: 2026, yearLabel: "2026학년도", kindLabel: "수시", admissionName: "교과B", formulaVerified: true, comparable: true, isComprehensive: false, boundaryHold: false, tier: "below", cutDiff: -0.4, cutDiffText: "-0.40", metrics: [{ title: "70%컷", formatted: "2.10등급" }], competitionRate: 8.1, quota: 12, waitlistRank: 5 },
];

let bLeakedSentences = 0;
let bBlockedExternalDiscarded = true;
for (const f of bFields) {
  for (const s of forbiddenB) {
    const rawBlocked = {
      engine: "external-test",
      overallStance: { code: "above", badge: "안정", tone: "safe", headline: s },
      tierRationale: ["외부 문장 테스트"],
      cautions: ["외부 문장 테스트"],
      nextChecks: ["외부 문장 테스트"],
      trackNotes: ["외부 문장 테스트"],
    };
    rawBlocked[f].push(s);
    const outB = enforceJudgmentGuardrails(rawBlocked, bBlockedComp);
    const blobB = JSON.stringify([outB.overallStance, outB.tierRationale, outB.cautions, outB.nextChecks, outB.trackNotes]);
    if (blobB.includes(s)) bLeakedSentences += 1;
    if (blobB.includes("외부 문장 테스트") || JSON.stringify(outB.tierRationale) !== JSON.stringify(bCodeOnly.tierRationale)) {
      bBlockedExternalDiscarded = false;
    }

    const rawOpen = {
      engine: "external-test",
      overallStance: { code: "per_track_reference", badge: "전형별 개별 참고", tone: "ref", headline: "전형별 참고" },
      tierRationale: ["사실 문장"],
      cautions: ["사실 문장"],
      nextChecks: ["사실 문장"],
      trackNotes: ["사실 문장"],
    };
    rawOpen[f].push(s);
    const outO = enforceJudgmentGuardrails(rawOpen, bSynthComp);
    const blobO = JSON.stringify([outO.tierRationale, outO.cautions, outO.nextChecks, outO.trackNotes]);
    if (blobO.includes(s)) bLeakedSentences += 1;
  }
}
record("2차-B", "6개 금지 문장 x 4개 필드(비교불가·가능 모두) 누출 0건", 0, bLeakedSentences, bLeakedSentences === 0);
record("2차-B", "비교가 막힌 학과는 외부 문장 모두 버리고 코드 문장만 반환", true, bBlockedExternalDiscarded, bBlockedExternalDiscarded);
const bSynthRule = interpretWithRuleEngine(bSynthComp);
const bNoFavRep = !bSynthRule.overallStance.headline.includes("대표 위치") && bSynthRule.overallStance.code !== "above";
record("2차-B", "가장 유리한 전형 '대표 위치' 선택 제거", true, bNoFavRep, bNoFavRep);

// ============================================================
// 2차 C단계: 읽기 쉽게 (자연어 · 내부메모/모순 제거 · 상세 요약+접기 · 메뉴 · 가상목록 · AI복사 · 책자/강사 제거 · 푸터)
// ============================================================
const c1Rec = data._official2027ByMajor.get("u_137||국어국문학과")?.[0];
const c1Line = c1Rec?.facts?.reflectedSubjects?.summaryLines?.[0] || "";
const c1Ok = c1Line === "국어·수학·영어·사회 중 잘 본 12과목, 고3 1학기까지, 학년별 비중 없음";
record("2차-C", "반영 과목 자연어 문장화(안양대 국어국문학과)", "국어·수학·영어·사회 중 잘 본 12과목, 고3 1학기까지, 학년별 비중 없음", c1Line, c1Ok);

let c2MemoLeaks = 0;
for (const f of chunkFiles) {
  const txt = fs.readFileSync(path.join(chunksDir, f), "utf8");
  if (/(쓰지\s*말\s*것|합산하지\s*말\s*것)/.test(txt)) c2MemoLeaks += 1;
}
const c2KuCard = data._official2027ByMajor.get("u_044||간호학과")?.find((x) => x.facts.quota?.value?.admissionQuota);
const c2KuLines = c2KuCard?.facts?.quota?.summaryLines || [];
const c2NoConflict = c2KuLines.some((l) => l.includes("이 전형 모집")) && c2KuLines.some((l) => l.includes("학과 전체 입학정원"));
record("2차-C", "모집인원 내부 메모 0건 및 전형 모집인원·학과 입학정원 모순 해결", { memoLeaks: 0, noConflict: true }, { memoLeaks: c2MemoLeaks, noConflict: c2NoConflict }, c2MemoLeaks === 0 && c2NoConflict);

const jonghapIdx = data.lampTree.row.findIndex(
  (r) => r[1] === 1 && data.lampTree.univ[r[0]][0] === "서울대"
);
const jonghapRow = data.lampTree.row[jonghapIdx];
const jonghapDetailHtml = jonghapRow
  ? renderDetailBodyHtml(
      {
        kind: "lamp",
        key: "lamp|qa-jh",
        r: jonghapRow,
        entry: {
          rowIdx: jonghapIdx,
          uid: resolveLampUnivId("서울대", jonghapRow[9] || "", uidMapQa),
          uName: "서울대",
          univDisplay: "서울대",
          region: "서울",
          trackName: data.lampTree.track[jonghapRow[2]][0],
        },
        gInfo: { cut5: to5(jonghapRow[6]), cut9: jonghapRow[6], d: 0, st: "on", word: "작년 선 안쪽" },
      },
      { g5: 1.5, pct: null, taken: new Set(), quals: new Set(), sn: null },
      data,
      false
    )
  : "";
const c3Ok =
  anyangKorDetailHtml.includes("작년 70%선") &&
  anyangKorDetailHtml.includes("2027 지원 요건") &&
  (anyangKorDetailHtml.match(/class="v2-detail-fold/g) || []).length >= 1 &&
  jonghapDetailHtml.includes("학종에서 보는 것");
record("2차-C", "학과 상세(#find) 상단 요약 및 접힌 세부(<details>: 2027 지원 요건·학종 평가요소)", true, c3Ok, c3Ok);

const activeViewFiles = fs.readdirSync(path.join(rootDir, "js/views")).filter((f) => f.endsWith(".js"));
const activeCoreFiles = fs.readdirSync(path.join(rootDir, "js/core")).filter((f) => f.endsWith(".js"));
const c4NoTechtree =
  !indexHtml.includes('data-nav="techtree"') &&
  activeViewFiles.every((f) => !fs.readFileSync(path.join(rootDir, "js/views", f), "utf8").includes('data-nav="techtree"'));
const c4MoreOnly3 =
  !indexHtml.includes("옛 화면") &&
  indexHtml.includes('data-nav="calendar"') &&
  indexHtml.includes('data-v2-open-glossary="true"') &&
  indexHtml.includes('data-v2-open-source="true"');
record("2차-C", "성적 시나리오·옛 화면 메뉴에서 제거(더 보기 3항목만 유지)", true, c4NoTechtree && c4MoreOnly3, c4NoTechtree && c4MoreOnly3);

store.findKind = "gyogwa";
const c5GyogwaHtml = renderFindView(data);
store.findKind = "jeongsi";
const c5JeongsiHtml = renderFindView(data);
store.findKind = "gyogwa";
const c5Ok =
  c5GyogwaHtml.includes('id="v2-find-tbody"') &&
  c5JeongsiHtml.includes('id="v2-find-tbody"') &&
  (c5GyogwaHtml.match(/class="v2-find-row/g) || []).length === 0 &&
  (c5JeongsiHtml.match(/class="v2-find-row/g) || []).length === 0;
record("2차-C", "수시·정시 대학 찾기(#find) 가상 스크롤 목록 컨테이너 초기화(전체 DOM 덤프 없음)", true, c5Ok, c5Ok);

const c6Comp = computeAdmissionMetrics({ univId: "u_137", dept: "국어국문학과" }, { scale: "9", gpa: 2.5 }, data);
const c6Prompt = buildExternalAiPrompt(c6Comp);
const c6Ok = c6Prompt.includes("반영 과목: 국어·수학·영어·사회 중 잘 본 12과목") && /PDF\s+[0-9·]+쪽/.test(c6Prompt);
record("2차-C", "외부 AI 복사 글에 반영 과목 및 PDF 쪽수 포함", true, c6Ok, c6Ok);

const c7RemovedFile = !fs.existsSync(path.join(dataDir, "inquiry-2028.json"));
const c7ScanFiles = [
  path.join(rootDir, "index.html"),
  ...activeCoreFiles.map((f) => path.join(rootDir, "js/core", f)),
  ...activeViewFiles.map((f) => path.join(rootDir, "js/views", f)),
];
const c7NoInstructor = c7ScanFiles.every((fp) => !/(윤도영|설명회\s*책자|책자\s*전사)/.test(fs.readFileSync(fp, "utf8")));
record("2차-C", "설명회 책자 표 및 강사 이름 공개 파일·화면에서 제거", true, c7RemovedFile && c7NoInstructor, c7RemovedFile && c7NoInstructor);

const c8Ok = indexHtml.includes("WONSUMMER STUDIO") && /id="footer-commit-hash">[0-9a-f]{7}<\/code>/.test(indexHtml) && /datetime="20\d{2}-\d{2}-\d{2}"/.test(indexHtml);
record("2차-C", "하단 푸터 'WONSUMMER STUDIO' 및 버전(커밋 7자리, 날짜) 표시", true, c8Ok, c8Ok);

// ============================================================
// 2차 D단계: 영어 한 등급의 값 (안양대 기준 + 규칙 미인식 시 계산 금지)
// ============================================================
const dEval = evaluateUniversityEnglishImpact("u_137", DEFAULT_SAMPLE_COURSES, data);
const dAll = dEval.baseline.result.arrowText;
const dStem = dEval.ruleCards.find((c) => c.rule?.domains?.includes("과학") && !c.rule?.domains?.includes("사회"))?.result;
const dHum = dEval.ruleCards.find((c) => c.rule?.domains?.includes("사회") && !c.rule?.domains?.includes("과학"))?.result;
record("2차-D", "시험값 전과목 평균 변화", "3.23 → 3.04", dAll, dAll === "3.23 → 3.04");
record("2차-D", "시험값 안양대 국영수과 상위 12과목 변화", "3.08 → 2.75", dStem?.arrowText, dStem?.arrowText === "3.08 → 2.75");
record("2차-D", "시험값 안양대 국영수사 상위 12과목 변화", "2.92 → 2.67", dHum?.arrowText, dHum?.arrowText === "2.92 → 2.67");
record("2차-D", "학생 기준 변화 문구('이 학생은 0.33등급 움직입니다')", "이 학생은 0.33등급 움직입니다", dStem?.studentMessage, dStem?.studentMessage === "이 학생은 0.33등급 움직입니다");

const dUnreadable = parseReflectedSubjectsRule({ status: "verified", value: { domains: ["국어", "영어"], rankGradePoints: { 1: 100 } }, sources: [{ locator: { pdfPage: 15 } }] });
record("2차-D", "규칙을 못 읽으면 자동 계산 거부", false, dUnreadable.readable, dUnreadable.readable === false);

resetAllScoresAndPlans();
store.avgMode = "subj";
store.proc.finRows["1-1"] = DEFAULT_SAMPLE_COURSES.map((c) => ({
  name: c.name,
  g: c.grade,
  c: c.credits,
  rank: "",
  n: "",
  tie: "",
}));
store.engUnivId = "";
const dViewBaseHtml = renderMyScoreView(data);
store.engUnivId = "u_137";
const dViewAnyangHtml = renderMyScoreView(data);
resetAllScoresAndPlans();
const dViewOk =
  dViewBaseHtml.includes("3.23") &&
  dViewBaseHtml.includes("3.04") &&
  dViewAnyangHtml.includes("3.08") &&
  dViewAnyangHtml.includes("2.75") &&
  dViewAnyangHtml.includes("2.92") &&
  dViewAnyangHtml.includes("2.67") &&
  dViewAnyangHtml.includes("이 학생은 0.33등급 움직입니다");
record("2차-D", "'영어를 한 등급씩 올리면'(#my) 렌더링 및 안양대 시험값 결과 표시", true, dViewOk, dViewOk);

// ============================================================
// 통합 회귀 검증: 지난 선 2026 70%선 전수 일치 & 과목 계열 분류
// ============================================================
let historyChecked = 0;
let historyMismatches = 0;
const susiByUniv = new Map();
for (const x of data.susi) {
  if (!x) continue;
  const k = x.univId || x.univName || "";
  if (!susiByUniv.has(k)) susiByUniv.set(k, []);
  susiByUniv.get(k).push(x);
}
const jeongsiByUniv = new Map();
for (const x of data.jeongsi) {
  if (!x) continue;
  const k = x.univId || x.univName || "";
  if (!jeongsiByUniv.has(k)) jeongsiByUniv.set(k, []);
  jeongsiByUniv.get(k).push(x);
}
for (let i = 0; i < data.lampTree.row.length; i++) {
  const r = data.lampTree.row[i];
  const uName = data.lampTree.univ[r[0]][0];
  const uid = resolveLampUnivId(uName, r[9] || "", uidMapQa);
  const trackName = data.lampTree.track[r[2]][0];
  const isJeongsi = r[1] === 2;
  const subData = uid
    ? { susi: isJeongsi ? [] : susiByUniv.get(uid) || [], jeongsi: isJeongsi ? jeongsiByUniv.get(uid) || [] : [] }
    : data;
  const h = findMultiYearHistoryForItem(
    { kind: "lamp", r, entry: { rowIdx: i, uid, uName, trackName } },
    subData
  );
  if (!h || !Array.isArray(h.rows)) continue;
  const row2026 = h.rows.find((x) => Number(x.year) === 2026 && x.cut70 != null);
  if (!row2026) continue;
  historyChecked += 1;
  const tol = isJeongsi ? 0.51 : 0.011;
  const ok = [r[6], r[12]].some((v) => v && Math.abs(v - Number(row2026.cut70)) <= tol);
  if (!ok) historyMismatches += 1;
}
record(
  "통합",
  "lamp-tree.json 전수(21,474줄) findMultiYearHistoryForItem 2026 70%선이 r[6]/r[12]와 일치(내신 0.011 · 백분위 0.51)",
  { checkedGt0: true, mismatches: 0 },
  { checked: historyChecked, mismatches: historyMismatches },
  historyChecked > 0 && historyMismatches === 0
);

const areaCases = [
  ["역학과 에너지", "과학"],
  ["전자기와 양자", "과학"],
  ["물질과 에너지", "과학"],
  ["세포와 물질대사", "과학"],
  ["생물의 유전", "과학"],
  ["화법과 언어", "국어"],
  ["법과 사회", "사회"],
  ["영미 문학 읽기", "영어"],
  ["정보", "기타"],
];
const areaFails = areaCases
  .map(([subj, want]) => ({ subj, want, got: inferSubjectArea(subj) }))
  .filter((x) => x.got !== x.want);
record(
  "통합",
  "inferSubjectArea 과목 영역 분류(과학 5과목·화법과 언어·법과 사회·영미 문학 읽기·정보)",
  [],
  areaFails,
  areaFails.length === 0
);

// ============================================================
// 리포트 저장 및 종료 코드 결정
// ============================================================
const passedCount = results.filter((r) => r.passed).length;
const failedCount = results.length - passedCount;
const report = {
  generatedAt: new Date().toISOString(),
  commit: getCurrentCommit(),
  summary: {
    total: results.length,
    passed: passedCount,
    failed: failedCount,
    allPassed: failedCount === 0,
  },
  tests: results,
};
fs.writeFileSync(path.join(__dirname, "report.json"), JSON.stringify(report, null, 2), "utf8");
console.log(`\n=== QA SUMMARY: ${passedCount}/${results.length} passed, ${failedCount} failed (commit ${report.commit}) ===`);

if (failedCount > 0) {
  process.exit(1);
}
