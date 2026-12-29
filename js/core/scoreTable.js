/**
 * 성적 대조표 순수 계산 모듈 (3단계 핵심 코어)
 * - 전과목 평균으로 본 가계산 (판정 아님)
 * - 9등급제: 가계산 차이 = 70%컷 - 학생 등급 (+면 컷보다 좋은 쪽)
 * - 5등급제: convert5To9Range(gpa)의 low~high로 범위 계산 (cut70 - high ~ cut70 - low), 0을 사이에 두면 '갈림'
 * - 정시: 가계산 차이 = 학생 백분위 - 70%컷 (+면 컷보다 좋은 쪽)
 * - 자격 제한 전형(농어촌·기회균형·고른기회·특성화고·지역인재 등)은 기본 제외, 스위치로만 표시
 * - 학종·논술·실기는 차이로 줄 세우지 않고 숫자만 표시
 * - 모집 3명 이하는 '소수' 표기
 * - 올해(2027) 요강 상태 5분류: 같은 이름 있음 / OO학부로 묶어 모집 / 비슷한 이름 / 못 찾음 / 요강 자료 없음
 */

import { convert5To9Range } from "./converter.js";
import {
  canonicalizeDeptName,
  tokenizeQuery,
  matchIndexedBlob,
  getOrBuildRowSearchIndex,
  parseNaturalQuery,
} from "./search.js";

export const SCORE_TABLE_DISCLAIMER = "전과목 평균으로 본 가계산입니다. 판정이 아닙니다.";

export const RESTRICTED_ELIGIBILITY_RE =
  /(농어촌|농·어촌|농어산촌|기회균형|기회균등|고른기회|특성화고|특성화|지역인재|지역균형인재|지역기회|기초생활|차상위|저소득|사회배려|사회적배려|사회기여|사회공헌|사회다양성|사회통합|교육기회배려|경제배려|배려대상자|배려자|국가보훈|보훈|만학도|성인학습자|평생학습|재직자|장애인|장애학생|특수교육|서해5도|출가자|정원외|다문화|도서벽지|자립지원|자립준비|한부모|다자녀|군인자녀|북한이탈|탈북|의사상자|국가유공|유공자|선취업)/;

export const RECOMMENDATION_CHECK_RE =
  /(지역균형(?!인재)|학교장추천|고교장추천|고교추천|학교추천)/;

export const MULTI_CAMPUS_DISPLAY_LABELS = Object.freeze({
  u_137: "안양(본교)",
  u_136: "강화",
  u_135: "서울",
  u_134: "미래",
  u_044: "서울",
  u_043: "세종",
  u_205: "서울",
  u_204: "ERICA",
  u_013: "서울",
  u_012: "글로컬",
  u_096: "서울",
  u_095: "WISE",
  u_198: "서울",
  u_197: "다빈치",
  u_219: "서울",
  u_233: "글로벌",
  u_227: "서울",
  u_226: "세종",
  u_124: "서울",
  u_123: "천안",
  u_059: "죽전",
  u_058: "천안",
  u_015: "춘천",
  u_014: "삼척",
  u_156: "광주",
  u_155: "여수",
  u_002: "대구",
  u_234: "상주",
  u_009: "수원",
  u_008: "서울",
  u_086: "용인",
  u_085: "서울(인문)",
  u_033: "강릉",
  u_032: "원주",
  u_167: "대전",
  u_166: "성남",
  u_165: "의정부",
  u_021: "성심",
  u_020: "성의",
  u_019: "성신",
  u_011: "글로컬(논산)",
  u_010: "메디컬(대전)",
  u_131: "양산",
  u_130: "해운대",
  u_161: "강화",
  u_160: "송도국제",
  u_049: "인천",
  u_048: "경기",
  u_073: "창원(본교)",
  u_072: "거창",
  u_071: "남해",
  u_006: "고성(본교)",
  u_005: "메디컬",
  u_004: "설악",
  u_003: "메트로폴",
});

// 2027 공식 요강 청크(sharedAcrossListedMajors)에서 추출한 통합·묶음 모집단위 사전
// (청크가 아직 지연 로딩되기 전에도 첫 화면에서 즉시 'OO학부로 묶어 모집'을 표시하기 위해 사용)
export const OFFICIAL_2027_BUNDLED_MAJORS = Object.freeze({
  u_123: Object.freeze([
    {
      parent: "글로벌지역학부",
      members: [
        "일본어권지역학전공",
        "중국어권지역학전공",
        "영어권지역학전공",
        "프랑스어권지역학전공",
        "독일어권지역학전공",
        "러시아·중앙아시아지역학전공",
      ],
    },
  ]),
  u_137: Object.freeze([
    {
      parent: "AI학부",
      members: ["AI융합전공", "컴퓨터공학전공", "소프트웨어전공", "AI융합학과", "컴퓨터공학과", "소프트웨어학과"],
    },
  ]),
  u_181: Object.freeze([
    {
      parent: "국제지역및신학자율전공학부",
      members: ["미국학과", "일본학과", "신학과"],
    },
  ]),
  u_206: Object.freeze([
    { parent: "AI·SW계열", members: ["AI·SW학", "소프트웨어", "인공지능", "데이터사이언스", "XR콘텐츠", "지능형IoT"] },
    { parent: "경영계열", members: ["경영학"] },
    { parent: "글로벌융합계열", members: ["동아시아통상학", "경제금융학", "국제관계학", "공공인재빅데이터융합학"] },
    { parent: "문화콘텐츠계열", members: ["독일어문화학", "영미문화학", "중국어문화콘텐츠학", "디지털영상문화콘텐츠학", "일본학"] },
    { parent: "미디어계열", members: ["미디어영상광고홍보학"] },
    { parent: "신학·인문융합계열", members: ["신학", "미디어융합기독교교육", "한국어문학", "철학", "한국사학", "문예창작학"] },
    { parent: "첨단융합계열", members: ["금융공학", "빅데이터융합학"] },
    { parent: "휴먼서비스계열", members: ["사회학", "사회복지학", "재활상담학", "심리·아동학"] },
  ]),
});

const SIMILAR_NEAR_THRESHOLD = 0.1;

function round2(v) {
  return Math.round(v * 100) / 100;
}

function normalizeDeptStem(name) {
  return canonicalizeDeptName(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[·.,\-_/\s]+/g, "")
    .replace(/(학과|학부|전공|계열|과)$/, "");
}

function normalizeDeptExact(name) {
  return canonicalizeDeptName(name)
    .toLowerCase()
    .replace(/\(야\)/g, "(야간)")
    .replace(/\(주\)/g, "(주간)")
    .replace(/[·.,\-_/\s]+/g, "");
}

export function isRestrictedEligibilityTrack(row) {
  if (!row) return false;
  const adm = String(row.admissionName || "");
  if (RESTRICTED_ELIGIBILITY_RE.test(adm)) return true;
  const note = String(row.note || "");
  if (/(정원외|농어촌|농어산촌|기회균형|특성화고|저소득|장애학생|서해5도)/.test(note)) return true;
  return false;
}

export function needsRecommendationCheck(row) {
  if (!row) return false;
  if (isRestrictedEligibilityTrack(row)) return false;
  const adm = String(row.admissionName || "");
  return RECOMMENDATION_CHECK_RE.test(adm);
}

const MULTI_CAMPUS_SET_CACHE = new WeakMap();

function getMultiCampusUnivIds(universities) {
  if (!Array.isArray(universities)) return new Set();
  const cached = MULTI_CAMPUS_SET_CACHE.get(universities);
  if (cached && cached.length === universities.length) return cached.ids;
  const byBase = new Map();
  for (const u of universities) {
    if (!u || !u.name) continue;
    const base = String(u.name).replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(u.id);
  }
  const ids = new Set();
  for (const arr of byBase.values()) {
    if (arr.length > 1) {
      for (const id of arr) ids.add(id);
    }
  }
  MULTI_CAMPUS_SET_CACHE.set(universities, { length: universities.length, ids });
  return ids;
}

export function getCampusDisplayLabel(row, univMap = null, multiCampusIds = null) {
  if (!row) return "";
  const isMulti = multiCampusIds ? multiCampusIds.has(row.univId) : Boolean(MULTI_CAMPUS_DISPLAY_LABELS[row.univId]);
  if (!isMulti) return "";
  if (MULTI_CAMPUS_DISPLAY_LABELS[row.univId]) {
    return MULTI_CAMPUS_DISPLAY_LABELS[row.univId];
  }
  const rawRowCampus = String(row.campus || "").trim();
  if (rawRowCampus && !/^(본교|분교|제\d캠퍼스|미표기)$/.test(rawRowCampus)) {
    return rawRowCampus;
  }
  const u = univMap?.get?.(row.univId);
  const parenMatch = String(u?.name || row.univName || "").match(/\(([^)]+)\)/);
  if (parenMatch) return parenMatch[1];
  return rawRowCampus || String(u?.campus || "");
}

export function isSmallQuotaRow(row) {
  const q = row?.quota;
  return typeof q === "number" && Number.isFinite(q) && q >= 1 && q <= 3;
}

export function formatSignedDiff(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return "미확인";
  const rounded = round2(val);
  if (Object.is(rounded, -0) || rounded === 0) return "0.00";
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(2)}`;
}

/**
 * 행에서 50%컷과 70%컷 수치를 함께 추출한다. (지어내지 않음, 없으면 null)
 */
export function extractRowCut50And70(row, kind = "susi") {
  const metrics = Array.isArray(row?.metrics) ? row.metrics : [];
  let cut50 = null;
  let cut50Unit = kind === "jeongsi" ? "%" : "등급";
  let cut70 = null;
  let cut70Unit = kind === "jeongsi" ? "%" : "등급";

  for (const m of metrics) {
    if (!m || typeof m.value !== "number" || !Number.isFinite(m.value)) continue;
    if (m.statKind === "p50" && cut50 === null) {
      cut50 = m.value;
      cut50Unit = m.unit || cut50Unit;
    } else if (m.statKind === "p70" && cut70 === null) {
      cut70 = m.value;
      cut70Unit = m.unit || cut70Unit;
    }
  }
  if (cut50 === null && typeof row?.cut50 === "number" && Number.isFinite(row.cut50)) {
    cut50 = row.cut50;
  }
  if (cut70 === null && typeof row?.cut70 === "number" && Number.isFinite(row.cut70)) {
    cut70 = row.cut70;
  }
  return { cut50, cut50Unit, cut70, cut70Unit };
}

const OFF27_INDEX_CACHE = new WeakMap();

function getCampus2027MajorsMap(data) {
  const idx = data?.officialRequirements2027Index;
  if (!idx || !Array.isArray(idx.majors)) return new Map();
  const cached = OFF27_INDEX_CACHE.get(idx);
  if (cached) return cached;
  const map = new Map();
  for (const entry of idx.majors) {
    const cid = entry[0];
    const dept = entry[1];
    if (!cid || !dept) continue;
    if (!map.has(cid)) map.set(cid, []);
    map.get(cid).push(dept);
  }
  OFF27_INDEX_CACHE.set(idx, map);
  return map;
}

/**
 * 2027학년도 올해 요강 상태 5분류 판별:
 * - 같은 이름 있음
 * - OO학부로 묶어 모집
 * - 비슷한 이름
 * - 못 찾음
 * - 요강 자료 없음
 */
export function getOfficial2027DeptStatus(univId, dept, data) {
  const campusMap = getCampus2027MajorsMap(data);
  const majors2027 = campusMap.get(univId);
  if (!majors2027 || majors2027.length === 0) {
    return {
      code: "no_data",
      label: "요강 자료 없음",
      matchedMajor: null,
      tone: "muted",
    };
  }

  const targetExact = normalizeDeptExact(dept);
  const targetStem = normalizeDeptStem(dept);

  // 1) 같은 이름 있음 ((야) ↔ (야간), (주) ↔ (주간) 정규화 연결 포함)
  const exactMatch = majors2027.find((m) => normalizeDeptExact(m) === targetExact);
  if (exactMatch) {
    const isNightExpanded = /\(야\)/.test(String(dept || "")) && /\(야간\)/.test(String(exactMatch));
    return {
      code: "exact",
      label: isNightExpanded ? `같은 이름 있음 (${exactMatch})` : "같은 이름 있음",
      matchedMajor: exactMatch,
      tone: "ok",
    };
  }

  // 2) OO학부로 묶어 모집 (로드된 2027 청크의 sharedAcrossListedMajors + 정적 사전 모두 확인)
  const dynamicBundles = [];
  if (data?._official2027ByMajor instanceof Map) {
    for (const [k, items] of data._official2027ByMajor.entries()) {
      if (!k.startsWith(`${univId}||`)) continue;
      const parentName = k.slice(`${univId}||`.length);
      for (const it of items) {
        const shared = it?.facts?.quota?.value?.sharedAcrossListedMajors;
        if (Array.isArray(shared) && shared.length > 0) {
          dynamicBundles.push({ parent: parentName, members: shared });
        }
      }
    }
  }
  const staticBundles = OFFICIAL_2027_BUNDLED_MAJORS[univId] || [];
  const allBundles = [...dynamicBundles, ...staticBundles];

  for (const b of allBundles) {
    const hit = b.members.some((mem) => {
      const mExact = normalizeDeptExact(mem);
      const mStem = normalizeDeptStem(mem);
      return mExact === targetExact || (targetStem.length >= 2 && mStem === targetStem);
    });
    if (hit) {
      return {
        code: "bundled",
        label: `2027 ${b.parent}로 묶어 모집`,
        matchedMajor: b.parent,
        tone: "info",
      };
    }
  }

  // 3) 비슷한 이름
  if (targetStem.length >= 2) {
    const similarMatch = majors2027.find((m) => {
      const mStem = normalizeDeptStem(m);
      if (mStem.length < 2) return false;
      return mStem === targetStem || mStem.includes(targetStem) || targetStem.includes(mStem);
    });
    if (similarMatch) {
      return {
        code: "similar",
        label: `비슷한 이름 (${similarMatch})`,
        matchedMajor: similarMatch,
        tone: "warn",
      };
    }
  }

  // 4) 못 찾음 (해당 대학 2027 요강은 있으나 이 학과명 매칭 안 됨)
  return {
    code: "not_found",
    label: "못 찾음",
    matchedMajor: null,
    tone: "muted",
  };
}

/**
 * 단일 입결 행에 대한 가계산 차이 및 묶음 분류
 * - 수시 교과: 9등급제는 70%컷 - 학생등급, 5등급제는 convert5To9Range(gpa) low~high 범위
 * - 수시 학종·논술·실기: 차이 계산·줄세우기 금지 (숫자만 표시)
 * - 정시: 학생 백분위 - 70%컷 (백분위 단위일 때만)
 */
export function computeProvisionalDiff(row, kind, student = {}) {
  const { cut50, cut50Unit, cut70, cut70Unit } = extractRowCut50And70(row, kind);
  const isNonRankTrack =
    kind === "susi" && (row.admissionType === "학종" || row.admissionType === "논술" || row.admissionType === "실기");

  if (isNonRankTrack) {
    return {
      cut50,
      cut50Unit,
      cut70,
      cut70Unit,
      rankable: false,
      group: "reference_only",
      diff: null,
      diffLow: null,
      diffHigh: null,
      isSplit: false,
      sortKey: null,
      displayText: "숫자 참고 (줄 세우기 안 함)",
    };
  }

  if (cut70 === null) {
    return {
      cut50,
      cut50Unit,
      cut70,
      cut70Unit,
      rankable: false,
      group: "no_cut",
      diff: null,
      diffLow: null,
      diffHigh: null,
      isSplit: false,
      sortKey: null,
      displayText: "70%컷 미확인",
    };
  }

  if (kind === "jeongsi") {
    const pct = student.pct === null || student.pct === undefined || student.pct === "" ? null : Number(student.pct);
    if (cut70Unit !== "%" && cut70Unit !== "백분위") {
      return {
        cut50,
        cut50Unit,
        cut70,
        cut70Unit,
        rankable: false,
        group: "reference_only",
        diff: null,
        diffLow: null,
        diffHigh: null,
        isSplit: false,
        sortKey: null,
        displayText: `단위 다름 (${cut70Unit})`,
      };
    }
    if (pct === null || !Number.isFinite(pct)) {
      return {
        cut50,
        cut50Unit,
        cut70,
        cut70Unit,
        rankable: false,
        group: "need_score",
        diff: null,
        diffLow: null,
        diffHigh: null,
        isSplit: false,
        sortKey: null,
        displayText: "백분위 입력 필요",
      };
    }
    const diff = round2(pct - cut70);
    const group =
      Math.abs(diff) <= SIMILAR_NEAR_THRESHOLD + 1e-9
        ? "near"
        : diff > SIMILAR_NEAR_THRESHOLD
          ? "better"
          : "worse";
    return {
      cut50,
      cut50Unit,
      cut70,
      cut70Unit,
      rankable: true,
      group,
      diff,
      diffLow: diff,
      diffHigh: diff,
      isSplit: false,
      sortKey: diff,
      displayText: formatSignedDiff(diff),
    };
  }

  // 수시 교과
  if (cut70Unit !== "등급") {
    return {
      cut50,
      cut50Unit,
      cut70,
      cut70Unit,
      rankable: false,
      group: "reference_only",
      diff: null,
      diffLow: null,
      diffHigh: null,
      isSplit: false,
      sortKey: null,
      displayText: `단위 다름 (${cut70Unit})`,
    };
  }

  const scale = student.scale === "5" || student.scale === "9" ? student.scale : null;
  const gpa = student.gpa === null || student.gpa === undefined || student.gpa === "" ? null : Number(student.gpa);
  if (!scale || gpa === null || !Number.isFinite(gpa)) {
    return {
      cut50,
      cut50Unit,
      cut70,
      cut70Unit,
      rankable: false,
      group: "need_score",
      diff: null,
      diffLow: null,
      diffHigh: null,
      isSplit: false,
      sortKey: null,
      displayText: !scale ? "등급제 선택 필요" : "등급 입력 필요",
    };
  }

  if (scale === "9") {
    const diff = round2(cut70 - gpa);
    const group =
      Math.abs(diff) <= SIMILAR_NEAR_THRESHOLD + 1e-9
        ? "near"
        : diff > SIMILAR_NEAR_THRESHOLD
          ? "better"
          : "worse";
    return {
      cut50,
      cut50Unit,
      cut70,
      cut70Unit,
      rankable: true,
      group,
      diff,
      diffLow: diff,
      diffHigh: diff,
      isSplit: false,
      sortKey: diff,
      displayText: formatSignedDiff(diff),
    };
  }

  // 5등급제: convert5To9Range(gpa)의 low~high로 범위 계산
  const conv = convert5To9Range(gpa);
  const diffLow = round2(cut70 - conv.high);
  const diffHigh = round2(cut70 - conv.low);
  const diffMid = round2((diffLow + diffHigh) / 2);
  const isSplit = diffLow < 0 && diffHigh > 0;

  let group = "near";
  if (isSplit) {
    group = "split";
  } else if (diffLow > SIMILAR_NEAR_THRESHOLD + 1e-9) {
    group = "better";
  } else if (diffHigh < -SIMILAR_NEAR_THRESHOLD - 1e-9) {
    group = "worse";
  } else {
    group = "near";
  }

  const rangeText = `${formatSignedDiff(diffLow)} ~ ${formatSignedDiff(diffHigh)}`;
  return {
    cut50,
    cut50Unit,
    cut70,
    cut70Unit,
    rankable: true,
    group,
    diff: diffMid,
    diffLow,
    diffHigh,
    isSplit,
    sortKey: diffMid,
    displayText: isSplit ? `${rangeText} (갈림)` : rangeText,
    convRange: conv,
  };
}

/**
 * 성적 대조표 전체 결과 빌드 (한 줄 입력 -> 필터 -> 가계산 -> 3묶음 분류)
 * @param {object} params
 *   query: 검색어(대학명, 지역명, 학과명, 또는 "안양대 9등급제 2.5" 같은 자연어)
 *   region: 명시적 지역 필터 ("전체" 또는 권역명)
 *   scale: "5" | "9" | null
 *   gpa: number | null
 *   pct: number | null
 *   admissionType: "교과" | "학종" | "논술" | "실기" | "정시" (기본 "교과")
 *   year: "2026" | "2025" | "2024" | "전체" (기본 "2026")
 *   includeRestricted: boolean (기본 false — 농어촌·기회균형·고른기회·특성화고·지역인재 제외)
 */
export function buildScoreComparisonTable(params = {}, data = {}) {
  const rawQuery = String(params.query || "").trim();
  const parsed = parseNaturalQuery(rawQuery, data?.universities || []);

  const scale =
    params.scale === "5" || params.scale === "9"
      ? params.scale
      : parsed.scale === "5" || parsed.scale === "9"
        ? parsed.scale
        : null;

  const gpa =
    params.gpa !== undefined && params.gpa !== null && params.gpa !== ""
      ? Number(params.gpa)
      : parsed.gpa;

  const pct =
    params.pct !== undefined && params.pct !== null && params.pct !== ""
      ? Number(params.pct)
      : parsed.pct;

  const admissionType =
    params.admissionType || parsed.admissionType || "교과";

  const kind = admissionType === "정시" ? "jeongsi" : "susi";
  const effectiveRegion =
    params.region && params.region !== "전체"
      ? params.region
      : parsed.region || "전체";

  const yearFilter = params.year ? String(params.year) : "2026";
  const includeRestricted = Boolean(params.includeRestricted);

  // 문장에 등급은 있는데 등급제가 없고 선택도 안 됐으면 계산 중단하고 등급제 질문 반환
  const needsScaleChoice = kind === "susi" && gpa !== null && Number.isFinite(gpa) && !scale;

  const sourceRows = kind === "jeongsi" ? data?.jeongsi || [] : data?.susi || [];
  const searchQuery = parsed.univ
    ? [parsed.univQuery, parsed.dept].filter(Boolean).join(" ")
    : parsed.region && !parsed.dept
      ? ""
      : parsed.searchQuery || rawQuery;

  const tokens = tokenizeQuery(searchQuery);
  const searchIndex = tokens.length > 0 ? getOrBuildRowSearchIndex(sourceRows) : null;

  const univList = data?.universities || [];
  const univMap = new Map(univList.map((u) => [u.id, u]));
  const multiCampusIds = getMultiCampusUnivIds(univList);
  const parsedUnivIds =
    Array.isArray(parsed.univIds) && parsed.univIds.length > 0
      ? new Set(parsed.univIds)
      : parsed.univ
        ? new Set([parsed.univ.id])
        : null;

  const matchedRows = [];
  let hiddenRestrictedCount = 0;

  for (let i = 0; i < sourceRows.length; i++) {
    const row = sourceRows[i];
    if (kind === "susi" && admissionType !== "전체" && row.admissionType !== admissionType) continue;
    if (effectiveRegion !== "전체" && row.region !== effectiveRegion) continue;
    if (yearFilter !== "전체" && String(row.year) !== yearFilter) continue;

    if (parsedUnivIds && !parsedUnivIds.has(row.univId)) {
      // 정확히 대학이 추출된 경우 그 대학(모든 캠퍼스 포함, 캠퍼스 지정 시 해당 캠퍼스)으로 일치 필터
      continue;
    } else if (!parsedUnivIds && searchIndex && !matchIndexedBlob(searchIndex[i], tokens)) {
      continue;
    }

    if (parsedUnivIds && parsed.dept && searchIndex && !matchIndexedBlob(searchIndex[i], tokenizeQuery(parsed.dept))) {
      continue;
    }

    const restricted = isRestrictedEligibilityTrack(row);
    if (restricted && !includeRestricted) {
      hiddenRestrictedCount += 1;
      continue;
    }

    const diffInfo = computeProvisionalDiff(row, kind, { scale, gpa, pct });
    const official2027Status = getOfficial2027DeptStatus(row.univId, row.dept, data);
    const smallQuota = isSmallQuotaRow(row);
    const recommendationCheck = needsRecommendationCheck(row);
    const campusLabel = getCampusDisplayLabel(row, univMap, multiCampusIds);

    matchedRows.push({
      row,
      kind,
      restricted,
      recommendationCheck,
      campusLabel,
      smallQuota,
      diffInfo,
      official2027Status,
    });
  }

  const isNonRankTrack =
    kind === "susi" && (admissionType === "학종" || admissionType === "논술" || admissionType === "실기");

  const groups = {
    better: [],
    near: [],
    split: [],
    worse: [],
    reference_only: [],
    need_score: [],
    no_cut: [],
  };

  for (const item of matchedRows) {
    const g = item.diffInfo.group;
    if (groups[g]) groups[g].push(item);
    else groups.reference_only.push(item);
  }

  // 각 묶음 안에서 차이가 0에 가까운 학과부터 표시
  const byClosestToZero = (a, b) => {
    const sa = a.diffInfo.sortKey ?? 9999;
    const sb = b.diffInfo.sortKey ?? 9999;
    const absA = Math.abs(sa);
    const absB = Math.abs(sb);
    if (Math.abs(absA - absB) > 1e-9) return absA - absB;
    if (Math.abs(sb - sa) > 1e-9) return sb - sa;
    if (a.row.univName !== b.row.univName) return a.row.univName.localeCompare(b.row.univName, "ko");
    if (a.row.dept !== b.row.dept) return a.row.dept.localeCompare(b.row.dept, "ko");
    return (a.row.admissionName || "").localeCompare(b.row.admissionName || "", "ko");
  };

  const byAlpha = (a, b) => {
    if (a.row.univName !== b.row.univName) return a.row.univName.localeCompare(b.row.univName, "ko");
    if (a.row.dept !== b.row.dept) return a.row.dept.localeCompare(b.row.dept, "ko");
    return (a.row.admissionName || "").localeCompare(b.row.admissionName || "", "ko");
  };

  if (!isNonRankTrack) {
    groups.better.sort(byClosestToZero);
    groups.near.sort(byClosestToZero);
    groups.split.sort(byClosestToZero);
    groups.worse.sort(byClosestToZero);
  }
  groups.reference_only.sort(byAlpha);
  groups.need_score.sort(byAlpha);
  groups.no_cut.sort(byAlpha);

  const orderedRows = [
    ...groups.better,
    ...groups.near,
    ...groups.split,
    ...groups.worse,
    ...groups.reference_only,
    ...groups.need_score,
    ...groups.no_cut,
  ];

  return {
    disclaimer: SCORE_TABLE_DISCLAIMER,
    parsed,
    effective: {
      query: rawQuery,
      univ: parsed.univ,
      region: effectiveRegion,
      scale,
      gpa: Number.isFinite(gpa) ? gpa : null,
      pct: Number.isFinite(pct) ? pct : null,
      admissionType,
      kind,
      year: yearFilter,
      includeRestricted,
      isNonRankTrack,
    },
    needsScaleChoice,
    totalCount: orderedRows.length,
    hiddenRestrictedCount,
    groups,
    rows: orderedRows,
  };
}
