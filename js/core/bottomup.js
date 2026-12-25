/**
 * 목표 역산 (바텀업, Bottom-Up) 순수 로직 모듈 (P0-01 / P1-04 / P2-07 / P2-08)
 * - 캠퍼스 → 모집단위 → 학년도 → 전형·모집군·지원자격 계층 선택 지원 (일반/지역인재/복수 군/복수 학년도 누락 금지)
 * - 대학별 환산기준 미확인 행은 직접 비교 불가(단순 참고)로 처리해 수치 격차·안정/상향 판정 미생성
 * - 대교협 2028 권장과목은 5단계 매칭 분류(정확/유사/계열/학교 공통/미확인)를 고정 노출하며 권장·반영·필수를 구분
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";
import {
  evaluateSusi,
  evaluateJeongsi,
  getRowMetrics,
  getCutMetricLabels,
  formatMetricValue,
} from "./evaluator.js";
import {
  CAMPUS_SEARCH_ALIASES,
  matchUnifiedSearch,
  tokenizeQuery,
  expandTargetSearchBlob,
  matchIndexedBlob,
  inferEligibilityType,
} from "./search.js";
import { estimateQuestionsNeededForPctGap, SAENGGIBU_GUIDES } from "./techtree.js";
import { findHolisticReviewByUnivId } from "./holisticReview.js";

export const POPULAR_TARGETS = [
  {
    univId: "u_116",
    dept: "의예과",
    label: "서울대 의예과",
    tag: "최상위 의학 · 2028 권장과목",
    sub: "2028 대교협 핵심·권장과목 수록 · 공식 입학처 연결",
  },
  {
    univId: "u_078",
    dept: "의예과",
    label: "부산대 의예과",
    tag: "교과·정시 공식 입결",
    sub: "거점국립 의예 · 교과·정시 원문 지표 + 2028 권장과목",
  },
  {
    univId: "u_002",
    dept: "컴퓨터학부(심화컴퓨팅전공)",
    label: "경북대 컴퓨터학부",
    tag: "교과·학종·정시 3전형",
    sub: "거점국립 IT · 3전형 공식 입결 + 2028 권장과목",
  },
  {
    univId: "u_013",
    dept: "컴퓨터공학부",
    label: "건국대 컴퓨터공학부",
    tag: "수도권 공학 · 3전형",
    sub: "교과·학종·정시 공식 입결 + 2028 권장과목",
  },
  {
    univId: "u_013",
    dept: "경영학과",
    label: "건국대 경영학과",
    tag: "인문 인기 · 3전형",
    sub: "교과·학종·정시 공식 입결 + 2028 권장과목",
  },
  {
    univId: "u_123",
    dept: "간호학과 (천안)",
    label: "상명대(천안) 간호학과",
    tag: "충청·천안캠 예시",
    sub: "상명대 천안캠 공식 정시 입결 · 전형별 원문 지표 열람",
  },
];

// 2028 권장과목 매칭 5단계 고정 라벨 (P2-08)
export const SUBJECT_MATCH_TAXONOMY = Object.freeze({
  exact: { code: "exact", badge: "정확", desc: "모집단위(학과) 정확 일치" },
  dept_similar: { code: "dept_similar", badge: "유사", desc: "유사 모집단위 기준 (정확 일치 아님)" },
  college: { code: "college", badge: "계열", desc: "단과대학·계열 기준 참고" },
  univ_general: { code: "univ_general", badge: "학교 공통", desc: "대학 전체(전 모집단위) 공통 기준" },
  unverified: { code: "unverified", badge: "미확인", desc: "수록 자료 내 미확인 또는 별도 미지정" },
});

function normalizeKey(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[()·.,\-_/]/g, "");
}

function normalizeUnivShort(name) {
  return String(name || "")
    .replace(/대학교/g, "대")
    .replace(/\s+/g, "");
}

export function formatUnivCampusLabel(univ) {
  if (!univ) return "";
  if (univ.id === "u_123") return "상명대학교 (천안)";
  if (univ.id === "u_058") return "단국대학교 (천안)";
  if (univ.id === "u_014") return "강원대학교 (삼척·도계)";
  if (univ.id === "u_155") return "전남대학교 (여수)";
  if (univ.campus && univ.campus !== "본교") {
    return `${univ.name} (${univ.campus})`;
  }
  return univ.name;
}

function inferTrackFromDept(dept, college = "") {
  const txt = `${college} ${dept}`;
  if (
    /(의예|의학|치의|수의|약학|간호|공학|컴퓨터|소프트웨어|인공지능|데이터|수학|통계|물리|화학|생명|생물|지구|천문|건축|전자|전기|기계|신소재|에너지|바이오|반도체|자연|이과|과학|농업|산림|식품|환경|IT|AI)/i.test(
      txt
    )
  ) {
    return "이과";
  }
  if (
    /(국어|영어|중어|일어|불어|독어|사학|철학|인문|사회|경영|경제|회계|행정|정치|외교|법학|심리|언론|미디어|무역|국제|관광|복지|문헌|교육|아동|어문|문학|문화)/i.test(
      txt
    )
  ) {
    return "문과";
  }
  return "공통";
}

/**
 * 수시·정시 입결 + 2028 대교협 권장과목 데이터를 하나의 대학·학과 카탈로그로 통합한다.
 */
export function buildTargetCatalog(data) {
  const univMap = new Map((data.universities || []).map((u) => [u.id, u]));
  const map = new Map();

  function upsert(univId, univName, dept, patch = {}) {
    if (!univId || !dept) return;
    const key = `${univId}||${dept}`;
    const univ = univMap.get(univId);
    const displayUniv = univ ? formatUnivCampusLabel(univ) : univName;
    if (!map.has(key)) {
      const alias = CAMPUS_SEARCH_ALIASES[univId] || "";
      const shortUniv = normalizeUnivShort(univ ? univ.name : univName);
      const rawText = `${univ ? univ.name : univName} ${shortUniv} ${displayUniv} ${alias} ${univ ? univ.region : ""} ${univ ? univ.sido : ""} ${patch.college || ""} ${dept}`;
      map.set(key, {
        key,
        univId,
        univName: univ ? univ.name : univName,
        displayUniv,
        campus: univ ? univ.campus : "본교",
        region: univ ? univ.region : patch.region || "",
        sido: univ ? univ.sido : "",
        college: patch.college || "",
        dept,
        track: patch.track || inferTrackFromDept(dept, patch.college),
        hasGyogwa: false,
        hasHakjong: false,
        hasNonsul: false,
        hasSilgi: false,
        hasJeongsi: false,
        hasSubjects2028: false,
        searchBlob: rawText,
        _indexed: expandTargetSearchBlob(rawText, univId),
      });
    }
    const item = map.get(key);
    if (!item.college && patch.college) {
      item.college = patch.college;
      item.searchBlob += ` ${patch.college}`;
      item._indexed = expandTargetSearchBlob(item.searchBlob, univId);
    }
    if (patch.hasGyogwa) item.hasGyogwa = true;
    if (patch.hasHakjong) item.hasHakjong = true;
    if (patch.hasNonsul) item.hasNonsul = true;
    if (patch.hasSilgi) item.hasSilgi = true;
    if (patch.hasJeongsi) item.hasJeongsi = true;
    if (patch.hasSubjects2028) item.hasSubjects2028 = true;
    if (patch.track && item.track === "공통") item.track = patch.track;
  }

  for (const row of data.susi || []) {
    upsert(row.univId, row.univName, row.dept, {
      region: row.region,
      college: row.college,
      track: row.track,
      hasGyogwa: row.admissionType === "교과",
      hasHakjong: row.admissionType === "학종",
      hasNonsul: row.admissionType === "논술",
      hasSilgi: row.admissionType === "실기",
    });
  }

  for (const row of data.jeongsi || []) {
    upsert(row.univId, row.univName, row.dept, {
      region: row.region,
      college: row.college,
      track: row.track,
      hasJeongsi: true,
    });
  }

  const recEntries = data.recommendedSubjects?.entries || [];
  for (const entry of recEntries) {
    if (!entry.univId) continue;
    if (entry.dept.includes("전 모집단위")) continue;
    upsert(entry.univId, entry.univName, entry.dept, {
      region: entry.region,
      college: entry.college,
      hasSubjects2028: true,
    });
  }

  return Array.from(map.values());
}

/**
 * 대학·학과 다중 토큰 통합 검색 (예: "상명대 천안 간호", "서울대 의대", "광운대 전자공학", "평택대 글로벌자율전공", "ㅂㅅㄷ 의예")
 */
export function searchTargetCatalog(catalog, query, limit = 24) {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const matched = [];
  for (const item of catalog) {
    const ok = item._indexed
      ? matchIndexedBlob(item._indexed, tokens)
      : matchUnifiedSearch(item.searchBlob, query, item.univId);
    if (!ok) continue;

    let score = 0;
    if (item.hasGyogwa) score += 3;
    if (item.hasHakjong) score += 3;
    if (item.hasJeongsi) score += 3;
    if (item.hasSubjects2028) score += 1;

    const normDept = normalizeKey(item.dept);
    const normUniv = normalizeKey(item.displayUniv);
    for (const tok of tokens) {
      const nt = tok.compact;
      if (normDept === nt) score += 12;
      else if (normDept.startsWith(nt)) score += 6;
      else if (normDept.includes(nt)) score += 4;
      if (normUniv.includes(nt)) score += 3;
    }

    matched.push({ item, score });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return `${a.item.displayUniv} ${a.item.dept}`.localeCompare(`${b.item.displayUniv} ${b.item.dept}`, "ko");
  });

  return matched.slice(0, limit).map((m) => m.item);
}

/**
 * 대학·학과에 해당하는 대교협 2028 핵심·권장과목 찾기 (P2-08: 정확/유사/계열/학교 공통/미확인 고정 노출)
 */
export function findRecommendedSubjectsForTarget(target, recData) {
  const meta = recData?.meta || {};
  const source = meta.source || "한국대학교육협의회(대교협) 2028 모집단위별 반영과목 및 대학별 권장과목 자료집";
  const sourceUrl = meta.sourceUrl || "";
  const notice =
    meta.notice ||
    "본 권장과목은 '필수 이수 기준'(지원 자격)이 아닌 진로·전공 탐색을 돕기 위한 권장 참고 자료예요. 반드시 목표 대학의 최종 모집요강을 확인하세요.";

  if (!recData || !Array.isArray(recData.entries)) {
    return {
      status: "unavailable",
      matchLevel: "unverified",
      matchBadge: SUBJECT_MATCH_TAXONOMY.unverified.badge,
      matchLabel: SUBJECT_MATCH_TAXONOMY.unverified.desc,
      requirementKind: "미확인 (대학 입학처 최종 요강 확인 필요)",
      entry: null,
      source,
      sourceUrl,
      notice,
      message: "2028 대교협 권장과목 데이터를 아직 불러오지 못했어요.",
    };
  }

  const unspecified = (recData.unspecifiedUnivs || []).find(
    (u) => (target.univId && u.univId === target.univId) || u.univName === target.univName
  );
  if (unspecified) {
    return {
      status: "unspecified",
      matchLevel: "unverified",
      matchBadge: SUBJECT_MATCH_TAXONOMY.unverified.badge,
      matchLabel: "미지정 대학 (2028 대교협 자료집 기준)",
      requirementKind: "별도 권장·필수 지정 없음 (최종 요강 확인 필요)",
      entry: null,
      source,
      sourceUrl,
      notice,
      message: `${target.univName}는 대교협 2028 자료집 기준 '권장 이수과목 미지정 대학'이에요. 진로·적성에 맞게 선택 이수하며 최종 모집요강을 확인해 주세요.`,
    };
  }

  const univEntries = recData.entries.filter((e) => {
    if (target.univId && e.univId) return e.univId === target.univId;
    return e.univName === target.univName;
  });

  if (univEntries.length === 0) {
    return {
      status: "not_listed",
      matchLevel: "unverified",
      matchBadge: SUBJECT_MATCH_TAXONOMY.unverified.badge,
      matchLabel: "수록 자료 미확인 (영구 미지정 아님)",
      requirementKind: "미확인 (대학 입학처 최신 모집요강 확인 필요)",
      entry: null,
      source,
      sourceUrl,
      notice,
      message: `${target.displayUniv || target.univName}는 현재 수록된 2028 권장과목 자료(대교협 47교 + 입학처 3교)에 수록되지 않아 미확인 상태예요. 최신 기준은 대학 입학처 모집요강을 확인해 주세요.`,
    };
  }

  const targetDeptNorm = normalizeKey(target.dept).replace(/(전공|학과|학부|계열)$/g, "");
  const targetDeptFull = normalizeKey(target.dept);
  const targetCollegeNorm = normalizeKey(target.college);

  function resolveEntryResult(entry, matchLevel, matchLabel) {
    const tax = SUBJECT_MATCH_TAXONOMY[matchLevel] || SUBJECT_MATCH_TAXONOMY.unverified;
    const requirementKind = entry.isUnified
      ? "반영·권장 참고 (지원 필수 자격 여부는 대학 최종 요강 확인)"
      : "권장 (지원 필수 자격 아님 · 전공 연계 참고)";
    return {
      status: "found",
      matchLevel: tax.code,
      matchBadge: tax.badge,
      matchLabel,
      requirementKind,
      entry,
      source: entry.source || source,
      sourceUrl: entry.sourceUrl || sourceUrl,
      notice,
    };
  }

  // 2-a) 학과 정확 일치
  const exact = univEntries.find((e) => normalizeKey(e.dept) === targetDeptFull);
  if (exact) {
    return resolveEntryResult(exact, "exact", "정확 일치 (모집단위명 동일)");
  }

  // 2-b) 유사 학과명 일치 (정확 일치와 구분)
  const fixTypo = (s) => normalizeKey(s).replace(/검퓨터/g, "컴퓨터");
  const similar = univEntries.find((e) => {
    const ed = fixTypo(e.dept);
    const td = fixTypo(target.dept);
    if (!ed || ed.includes("전모집단위")) return false;
    if (ed === td) return true;
    const edStem = ed.replace(/(전공|학과|학부)$/g, "");
    return (
      (targetDeptNorm.length >= 2 && ed.includes(targetDeptNorm)) ||
      (edStem.length >= 2 && td.includes(edStem))
    );
  });
  if (similar) {
    return resolveEntryResult(similar, "dept_similar", `유사 모집단위 참고 (${similar.dept} · 정확 일치 아님)`);
  }

  // 2-c) 단과대학·계열 기준
  if (targetCollegeNorm) {
    const collegeMatch = univEntries.find((e) => {
      const ec = normalizeKey(e.college);
      const ed = normalizeKey(e.dept);
      return (
        (ec && (ec === targetCollegeNorm || ec.includes(targetCollegeNorm) || targetCollegeNorm.includes(ec))) ||
        (ed && (ed === targetCollegeNorm || ed.includes(targetCollegeNorm)))
      );
    });
    if (collegeMatch) {
      return resolveEntryResult(
        collegeMatch,
        "college",
        `단과대·계열 기준 (${collegeMatch.college || collegeMatch.dept})`
      );
    }
  }

  // 2-d) 학과 키워드 계열 추정 일치
  const deptTxt = `${target.college || ""} ${target.dept || ""}`;
  const collegeHints = [
    { re: /(의예|의학)/, keys: ["의과대학", "의약학", "의학"] },
    { re: /(치의예|치의학)/, keys: ["치과대학", "치의"] },
    { re: /(수의예|수의학)/, keys: ["수의과대학", "수의"] },
    { re: /(약학)/, keys: ["약학대학", "약학"] },
    { re: /(간호)/, keys: ["간호대학", "간호"] },
    { re: /(컴퓨터|소프트웨어|인공지능|정보|데이터|전자|전기|기계|건축|화학공|신소재|산업공|공학)/, keys: ["공과대학", "공학", "IT대학", "자연"] },
    { re: /(경영|회계|경제|무역|금융)/, keys: ["경영대학", "상경", "사회과학", "인문사회"] },
    { re: /(행정|정치|사회|심리|미디어|언론|법학)/, keys: ["사회과학대학", "사회과학", "인문사회"] },
    { re: /(국어|영어|역사|사학|철학|문학|어문)/, keys: ["문과대학", "인문대학", "인문사회", "인문"] },
    { re: /(교육)/, keys: ["사범대학", "교육"] },
    { re: /(수학|통계|물리|화학|생명|생물|지구)/, keys: ["이과대학", "자연과학대학", "자연"] },
  ];

  for (const hint of collegeHints) {
    if (!hint.re.test(deptTxt)) continue;
    for (const k of hint.keys) {
      const nk = normalizeKey(k);
      const found = univEntries.find(
        (e) =>
          (normalizeKey(e.college).includes(nk) || normalizeKey(e.dept).includes(nk)) &&
          (e.dept.includes("전 모집단위") || e.dept.includes("대학") || e.dept.includes("계열") || e.college.includes(k))
      );
      if (found) {
        return resolveEntryResult(
          found,
          "college",
          `단과대·계열 기준 (${found.college ? `${found.college} · ` : ""}${found.dept})`
        );
      }
    }
  }

  // 2-e) 대학 전체 공통 기준
  const univWide = univEntries.find((e) => e.dept.includes("전 모집단위"));
  if (univWide) {
    return resolveEntryResult(univWide, "univ_general", `학교 공통 기준 (${univWide.college || univWide.dept})`);
  }

  const univEntrySource = univEntries[0]?.source || source;
  const univEntryUrl = univEntries[0]?.sourceUrl || sourceUrl;
  return {
    status: "dept_not_specified",
    matchLevel: "unverified",
    matchBadge: SUBJECT_MATCH_TAXONOMY.unverified.badge,
    matchLabel: "해당 모집단위 별도 지정 미확인",
    requirementKind: "별도 지정 없음 (최종 모집요강 확인 필요)",
    entry: null,
    univEntriesCount: univEntries.length,
    source: univEntrySource,
    sourceUrl: univEntryUrl,
    notice,
    message: `${target.displayUniv || target.univName}는 2028 권장과목 자료에 수록되어 있지만 '${target.dept}'에 대한 별도 지정 과목은 확인되지 않았어요.`,
  };
}

function eligibilityOrder(row) {
  const el = inferEligibilityType(row.admissionName);
  if (el === "일반") return 0;
  if (el === "지역인재") return 1;
  return 2;
}

/**
 * 복수 전형·군·지원자격·학년도 중 정렬 및 대표 행 선정 (P1-04)
 * - 모든 선택 가능 행을 누락 없이 정렬해 options로 반환
 * - 자동 대표 선정 시 공식 분류 근거(최신 학년도 → 일반 지원자격 우선 → 신뢰등급 A → 지표 보유)를 명시
 */
export function sortAndSelectTrackRow(rows, selectedRowId = null, kind = "susi") {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { selectedRow: null, options: [], representativeReason: "" };
  }

  const sorted = rows.slice().sort((a, b) => {
    // 1. 최신 학년도 우선
    if ((b.year || 0) !== (a.year || 0)) return (b.year || 0) - (a.year || 0);
    // 2. 일반 지원자격 우선 (지역인재·기회균형·농어촌은 별도 선택 가능하게 유지)
    const eDiff = eligibilityOrder(a) - eligibilityOrder(b);
    if (eDiff !== 0) return eDiff;
    // 3. 신뢰등급 A 우선
    const gA = a.confidenceGrade === "A" ? 0 : 1;
    const gB = b.confidenceGrade === "A" ? 0 : 1;
    if (gA !== gB) return gA - gB;
    // 4. 지표가 공개된 행 우선
    const mA = getRowMetrics(a, kind).length > 0 ? 1 : 0;
    const mB = getRowMetrics(b, kind).length > 0 ? 1 : 0;
    if (mB !== mA) return mB - mA;
    // 5. 정시 모집군 순서(가 -> 나 -> 다 -> 군외 -> 미표기)
    if (kind === "jeongsi") {
      const grpOrd = { 가: 1, 나: 2, 다: 3, 군외: 4, 미표기: 5 };
      const gd = (grpOrd[a.group] || 9) - (grpOrd[b.group] || 9);
      if (gd !== 0) return gd;
    }
    return String(a.admissionName || "").localeCompare(String(b.admissionName || ""), "ko");
  });

  const options = sorted.map((r) => {
    const eligibility = inferEligibilityType(r.admissionName);
    const metrics = getRowMetrics(r, kind);
    const metricBrief =
      metrics.length > 0
        ? metrics.map((m) => `${m.label} ${formatMetricValue(m)}`).join(" / ")
        : "컷 미공개";
    const groupPart = kind === "jeongsi" && r.group ? ` · ${r.group === "미표기" ? "군 요강확인" : r.group === "군외" ? "군외" : `${r.group}군`}` : "";
    return {
      id: r.id,
      year: r.year,
      admissionName: r.admissionName,
      group: r.group || null,
      eligibility,
      scoreScale: r.scoreScale || "",
      confidenceGrade: r.confidenceGrade || "B",
      hasMetrics: metrics.length > 0,
      label: `${r.year}학년도${groupPart} · ${r.admissionName} [${eligibility}]`,
      metricBrief,
      row: r,
    };
  });

  const manual = selectedRowId ? sorted.find((r) => r.id === selectedRowId) : null;
  const selectedRow = manual || sorted[0];
  const selEl = inferEligibilityType(selectedRow.admissionName);

  const representativeReason = manual
    ? `사용자 선택 행 (${selectedRow.year}학년도 · ${selectedRow.admissionName} · 지원자격: ${selEl})`
    : sorted.length === 1
      ? `단일 수록 전형 (${selectedRow.year}학년도 · ${selectedRow.admissionName} · 지원자격: ${selEl})`
      : `총 ${sorted.length}개 전형·학년도·군 중 최신 학년도(${selectedRow.year}학년도)·${selEl} 지원자격·신뢰등급 ${selectedRow.confidenceGrade} 기준으로 우선 표시했어요. 아래 선택기에서 다른 전형·군·학년도를 모두 확인할 수 있어요.`;

  return { selectedRow, options, representativeReason };
}

/**
 * 선택된 목표 대학·학과의 전형별 원문 입결·비교 가능성 카드 + 2028 권장과목 프로필 생성
 */
export function buildTargetReverseProfile(targetInput, state, data) {
  if (!targetInput || !targetInput.univId || !targetInput.dept) return null;

  const univ = (data.universities || []).find((u) => u.id === targetInput.univId) || {
    id: targetInput.univId,
    name: targetInput.univName || "",
    campus: "본교",
    region: targetInput.region || "",
    sido: "",
    admissionUrl: "",
  };

  const displayUniv = formatUnivCampusLabel(univ);
  const targetDept = targetInput.dept;
  const selectedRowIds = state?.bottomup?.selectedRowIds || {};

  const susiMatches = (data.susi || []).filter((r) => r.univId === univ.id && r.dept === targetDept);
  const gyogwaRows = susiMatches.filter((r) => r.admissionType === "교과");
  const hakjongRows = susiMatches.filter((r) => r.admissionType === "학종");
  const jeongsiRows = (data.jeongsi || []).filter((r) => r.univId === univ.id && r.dept === targetDept);

  const gyogwaSel = sortAndSelectTrackRow(gyogwaRows, selectedRowIds.gyogwa, "susi");
  const hakjongSel = sortAndSelectTrackRow(hakjongRows, selectedRowIds.hakjong, "susi");
  const jeongsiSel = sortAndSelectTrackRow(jeongsiRows, selectedRowIds.jeongsi, "jeongsi");

  const gyogwaRow = gyogwaSel.selectedRow;
  const hakjongRow = hakjongSel.selectedRow;
  const jeongsiRow = jeongsiSel.selectedRow;

  const college =
    targetInput.college ||
    gyogwaRow?.college ||
    hakjongRow?.college ||
    jeongsiRow?.college ||
    "";
  const track =
    targetInput.track ||
    gyogwaRow?.track ||
    hakjongRow?.track ||
    jeongsiRow?.track ||
    inferTrackFromDept(targetDept, college);

  // 1) 수시 교과 카드
  let gyogwaCard;
  if (gyogwaRow) {
    const ev = evaluateSusi(state.gpa, state.scale, gyogwaRow);
    const metrics = getRowMetrics(gyogwaRow, "susi");
    const hasMetrics = metrics.length > 0;
    const labels = getCutMetricLabels(gyogwaRow, "susi");
    const cut70In5 =
      ev.comparable && typeof gyogwaRow.cut70 === "number" ? convert9To5Range(gyogwaRow.cut70) : null;

    let gapSentence = ev.diffText;
    if (ev.comparable && !ev.boundaryHold && typeof ev.diffFromCut70 === "number") {
      gapSentence =
        ev.diffFromCut70 >= -0.01
          ? `동일 척도·환산공식 확인 기준 ${gyogwaRow.year}학년도 공개 기준(${gyogwaRow.cut70.toFixed(2)}등급) 이상 구간이에요(합격 확률 아님).`
          : `동일 척도·환산공식 확인 기준 ${gyogwaRow.year}학년도 공개 기준(${gyogwaRow.cut70.toFixed(2)}등급)까지 약 ${Math.abs(ev.diffFromCut70).toFixed(2)}등급 차이가 있어요.`;
    }

    gyogwaCard = {
      available: true,
      hasMetrics,
      hasCut70: typeof gyogwaRow.cut70 === "number",
      row: gyogwaRow,
      metrics,
      allRowsCount: gyogwaRows.length,
      options: gyogwaSel.options,
      representativeReason: gyogwaSel.representativeReason,
      eval: ev,
      cut70In5,
      labels,
      gapSentence,
    };
  } else {
    gyogwaCard = {
      available: false,
      allRowsCount: 0,
      options: [],
      reason: "이 학과의 학생부교과 입결은 현재 데이터에 수록되지 않았어요. 대학 입학처 원문을 직접 확인해 주세요.",
      admissionUrl: univ.admissionUrl,
    };
  }

  // 2) 수시 학종 카드 (교과 성적 참고 전용)
  const holisticReviewUniv = findHolisticReviewByUnivId(data.holisticReview, univ.id);
  let hakjongCard;
  if (hakjongRow) {
    const ev = evaluateSusi(state.gpa, state.scale, hakjongRow);
    const metrics = getRowMetrics(hakjongRow, "susi");
    const hasMetrics = metrics.length > 0;
    const labels = getCutMetricLabels(hakjongRow, "susi");
    const cut70In5 =
      ev.comparable && typeof hakjongRow.cut70 === "number" ? convert9To5Range(hakjongRow.cut70) : null;

    hakjongCard = {
      available: true,
      hasMetrics,
      hasCut70: typeof hakjongRow.cut70 === "number",
      row: hakjongRow,
      metrics,
      allRowsCount: hakjongRows.length,
      options: hakjongSel.options,
      representativeReason: hakjongSel.representativeReason,
      eval: ev,
      cut70In5,
      labels,
      gapSentence: ev.diffText,
      saenggibuChecklist: SAENGGIBU_GUIDES.학종.mustDo,
      holisticReviewUniv,
    };
  } else {
    hakjongCard = {
      available: false,
      allRowsCount: 0,
      options: [],
      reason: "이 학과의 학생부종합(학종) 입결은 현재 데이터에 수록되지 않았어요. 아래 권장과목과 서류평가 안내를 참고해 주세요.",
      admissionUrl: univ.admissionUrl,
      saenggibuChecklist: SAENGGIBU_GUIDES.학종.mustDo,
      holisticReviewUniv,
    };
  }

  // 3) 정시 수능 카드
  let jeongsiCard;
  if (jeongsiRow) {
    const ev = evaluateJeongsi(state.pct, state.engGrade, jeongsiRow);
    const metrics = getRowMetrics(jeongsiRow, "jeongsi");
    const hasMetrics = metrics.length > 0;
    const labels = getCutMetricLabels(jeongsiRow, "jeongsi");

    let needPctGap = null;
    let qEst = null;
    let gapSentence = ev.diffText;
    if (ev.comparable && typeof ev.diffFromCut70 === "number") {
      needPctGap = Math.round((jeongsiRow.cut70 - state.pct) * 10) / 10;
      if (needPctGap > 0.05) {
        qEst = estimateQuestionsNeededForPctGap(state.pct, jeongsiRow.cut70);
        gapSentence = qEst.reachableInModel
          ? `${jeongsiRow.year}학년도 기준(${jeongsiRow.cut70.toFixed(1)}%)까지 차이 +${needPctGap.toFixed(1)}%p (미검증 시나리오 참고: 국·수 합산 약 ${qEst.totalQuestions}문항 수준, 합격 예측 아님)`
          : `${jeongsiRow.year}학년도 기준(${jeongsiRow.cut70.toFixed(1)}%)까지 차이 +${needPctGap.toFixed(1)}%p (${qEst.message})`;
      } else {
        gapSentence = `동일 척도·환산공식 확인 기준 ${jeongsiRow.year}학년도 공개 지표(${jeongsiRow.cut70.toFixed(1)}%) 이상 구간이에요(합격 확률 아님).`;
      }
    }

    jeongsiCard = {
      available: true,
      hasMetrics,
      hasCut70: typeof jeongsiRow.cut70 === "number",
      row: jeongsiRow,
      metrics,
      allRowsCount: jeongsiRows.length,
      options: jeongsiSel.options,
      representativeReason: jeongsiSel.representativeReason,
      eval: ev,
      labels,
      needPctGap,
      questionEstimate: qEst,
      gapSentence,
    };
  } else {
    jeongsiCard = {
      available: false,
      allRowsCount: 0,
      options: [],
      reason: "이 학과의 정시(수능) 입결은 현재 데이터에 수록되지 않았어요. 대학 입학처 원문을 직접 확인해 주세요.",
      admissionUrl: univ.admissionUrl,
    };
  }

  // 4) 대교협 2028 권장과목 매칭 (5단계 고정 분류)
  const subjects2028 = findRecommendedSubjectsForTarget(
    {
      univId: univ.id,
      univName: univ.name,
      displayUniv,
      dept: targetDept,
      college,
      track,
    },
    data.recommendedSubjects
  );

  const studentCompare9 =
    typeof state.gpa === "number" && Number.isFinite(state.gpa)
      ? state.scale === "5"
        ? convert5To9Range(state.gpa).mid
        : state.gpa
      : null;

  return {
    key: `${univ.id}||${targetDept}`,
    univ,
    displayUniv,
    dept: targetDept,
    college,
    track,
    studentCompare9,
    availableYears: Array.from(
      new Set([...gyogwaRows, ...hakjongRows, ...jeongsiRows].map((r) => r.year).filter(Boolean))
    ).sort((a, b) => b - a),
    availableJeongsiGroups: Array.from(new Set(jeongsiRows.map((r) => r.group).filter(Boolean))),
    cards: {
      gyogwa: gyogwaCard,
      hakjong: hakjongCard,
      jeongsi: jeongsiCard,
    },
    subjects2028,
  };
}
