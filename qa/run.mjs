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
import { renderTreeView, renderRootQuickSearchResults } from "../js/views/treeView.js";
import { renderAiView } from "../js/views/aiView.js";
import { renderBottomupView } from "../js/views/bottomupView.js";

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
  officialRequirements2027: readJson(path.join(dataDir, "official-requirements-2027.json")),
  officialRequirements2027Index: readJson(path.join(dataDir, "official-requirements-2027-index.json")),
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

const rootNatNoScaleHtml = renderRootQuickSearchResults(
  { scale: null, tree: { quickQuery: "나 안양대학교 어디과 가고 싶어, 내신 2.5등급" } },
  data
);
const rootNatScale9Html = renderRootQuickSearchResults(
  { scale: "9", gpa: 2.5, tree: { quickQuery: "나 안양대학교 어디과 가고 싶어, 내신 2.5등급" } },
  data
);
const anyangRenderedCount = (rootNatScale9Html.match(/class="bu-search-item"/g) || []).length;
record(
  "2단계",
  "'나 안양대학교 어디과 가고 싶어, 내신 2.5등급' -> 등급제 질문 후 안양대 전체 학과(>12) 열림",
  { asksScale: true, anyangAllDeptsGt12: true },
  { asksScale: rootNatNoScaleHtml.includes("5등급제인가요, 9등급제인가요?"), anyangRenderedCount },
  rootNatNoScaleHtml.includes("5등급제인가요, 9등급제인가요?") && anyangRenderedCount >= 40
);

// ============================================================
// 3단계: 핵심 화면 '성적 대조표'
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

const testState = {
  view: "tree",
  scale: "9",
  gpa: 2.5,
  gpaByScale: { "5": null, "9": 2.5 },
  pct: null,
  engGrade: null,
  track: "",
  savedIds: [],
  compareIds: [],
  tree: { step: "root", quickQuery: "", gradeStep: 3, gradeRoute: "susi_gyogwa", gradeRegion: "경기·인천" },
  ai: { query: "", selectedTarget: null, csatGrades: { kor: null, math: null, eng: null, inq1: null, inq2: null, hist: null } },
  scoreTable: { query: "안양대 9등급제 2.5", region: "전체", admissionType: "교과", year: "2026", includeRestricted: false, limit: 60 },
  bottomup: { query: "", selectedTarget: { univId: "u_137", dept: "국어국문학과" }, selectedRowIds: {} },
};
const renderedRoot = renderTreeView(testState, data);
const requiredQaAttrs = ["search", "scale-5", "scale-9", "grade", "result-table", "english-value"];
const missingQa = requiredQaAttrs.filter((q) => !renderedRoot.includes(`data-qa="${q}"`));
record("3단계", "주요 UI 요소 data-qa 6종 존재", [], missingQa, missingQa.length === 0);
record("3단계", "성적 대조표 상단 가계산 고정 문구 표시", true, renderedRoot.includes(SCORE_TABLE_DISCLAIMER), renderedRoot.includes(SCORE_TABLE_DISCLAIMER));

const tableMatch = renderedRoot.match(/<table[^>]*data-qa="result-table"[\s\S]*?<\/table>/);
const tablePlain = tableMatch ? tableMatch[0].replace(/<[^>]+>/g, " ") : "";
const forbiddenFound = ["안정", "적정", "상향", "합격 가능성", "확률", "추천"].filter((w) => tablePlain.includes(w));
record("3단계", "성적 대조표 금지 판정어 0건", [], forbiddenFound, Boolean(tableMatch) && forbiddenFound.length === 0);

const buProfile = buildTargetReverseProfile({ univId: "u_137", dept: "국어국문학과" }, testState, data);
const buHtml = renderBottomupView(testState, data, buProfile);
const susiTbl = buHtml.match(/data-cutoff-table="grade"[\s\S]*?<\/table>/)?.[0] || "";
record("3단계", "학과 상세 수시 표 50%컷·70%컷 동시 표시", true, susiTbl.includes("2.39") && susiTbl.includes("2.48"), susiTbl.includes("2.39") && susiTbl.includes("2.48"));

const aiViewHtml = renderAiView(testState, data);
record("3단계", "'AI 판단' 화면 '성적 대조표'로 개편", true, aiViewHtml.includes("성적 대조표") && aiViewHtml.includes('data-qa="result-table"'), aiViewHtml.includes("성적 대조표") && aiViewHtml.includes('data-qa="result-table"'));

// 실 브라우저 390px 가로 넘침 0 및 3회 이하 클릭 검증 (Chromium 사용 가능 시 실행)
const chromePath = "/home/hatch/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";
if (fs.existsSync(chromePath)) {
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
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });

    for (let i = 0; i < 40; i++) {
      if (await evalJs(`Boolean(document.querySelector('[data-qa="search"]'))`)) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    await evalJs(`document.querySelector('[data-action="st-preset"][data-query="안양대 9등급제 2.5"]').click()`);
    for (let i = 0; i < 40; i++) {
      if (await evalJs(`Boolean(document.querySelector('[data-qa="result-table"] tbody tr'))`)) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const e2e = await evalJs(`({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      hasTable: Boolean(document.querySelector('[data-qa="result-table"] tbody tr')),
      clicksToTable: 1,
    })`);
    ws.close();
    record("3단계", "실 브라우저 폭 390px 가로 넘침 0 및 3회 이하 클릭으로 결과 표 도달", { maxScrollWidth: 390, maxClicks: 3, hasTable: true }, e2e, e2e.scrollWidth <= 390 && e2e.clicksToTable <= 3 && e2e.hasTable);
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
