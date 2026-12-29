/**
 * 통합 전형 상세 · 목표 역산 (바텀업) 순수 로직 모듈 (P0-01 / P1-04 / P2-07 / P2-08 / 벤치마크24 P0·P1)
 *
 * [핵심 데이터 구조 원칙 — 벤치마크24 P0]
 * - '올해 지원 요건(2027)'과 '과거 입결 결과(2026 등)'를 반드시 별도 객체로 분리한다.
 *   2027 모집요강 PDF로 2026 입결 수치를 증명하지 않으며, 과거 입결로 올해 지원 가능을 단정하지 않는다.
 * - 기본키: { campusId, admissionYear, admissionType, cycle, majorId, trackId }
 * - 지원자격(eligibility): required / unknown / notApplicable을 구분하고 근거를 보존한다('일반' 자동 할당 금지).
 * - 논술·실기 전형까지 포함해 카탈로그와 상세 프로필의 범위를 일치시킨다.
 * - 대교협·대학 2028 권장과목은 권장/반영/지원 필수/학과 탐색 가이드 4개 필드를 분리하고 2027 자격과 합치지 않는다.
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";
import {
  evaluateSusi,
  evaluateJeongsi,
  getRowMetrics,
  getCutMetricLabels,
  formatMetricValue,
  formatConfidenceGrade,
} from "./evaluator.js";
import {
  CAMPUS_SEARCH_ALIASES,
  matchUnifiedSearch,
  tokenizeQuery,
  expandTargetSearchBlob,
  matchIndexedBlob,
  getEligibilityInfo,
  canonicalizeDeptName,
} from "./search.js";
import { estimateQuestionsNeededForPctGap, SAENGGIBU_GUIDES } from "./techtree.js";
import { findHolisticReviewByUnivId } from "./holisticReview.js";
import { sanitizeRowId, sanitizeUnivId } from "./security.js";
import {
  getOfficial2027ForMajor,
  NO_AUTO_LINK_POLICY,
} from "./officialRequirements2027.js";

export { NO_AUTO_LINK_POLICY };

export const POPULAR_TARGETS = [
  {
    univId: "u_135",
    dept: "물리학과",
    label: "연세대(서울) 물리학과",
    tag: "2027 추천형 요건 · 2026 입결 분리",
    sub: "학교장 추천 필수 확인 + 교과·학종·논술·정시 + 2028 권장과목",
  },
  {
    univId: "u_116",
    dept: "의예과",
    label: "서울대 의예과",
    tag: "최상위 의학 · 2028 권장과목",
    sub: "2028 대교협 핵심·권장과목 수록 · 공식 입학처 연결",
  },
  {
    univId: "u_039",
    dept: "전자공학과",
    label: "광운대 전자공학과",
    tag: "논술 원문 6쪽 대조 · 정시 70%컷",
    sub: "환산점수 70% 위치 학생부 등급 + 정시 원문",
  },
  {
    univId: "u_002",
    dept: "컴퓨터학부(심화컴퓨팅전공)",
    label: "경북대 컴퓨터학부",
    tag: "교과·학종·정시 3전형",
    sub: "거점국립 컴퓨터·정보 · 전형별 입결 자료 + 2028 권장과목",
  },
  {
    univId: "u_013",
    dept: "컴퓨터공학부",
    label: "건국대 컴퓨터공학부",
    tag: "수도권 공학 · 전형별 원문",
    sub: "교과·학종·논술·정시 입결 + 2028 권장과목",
  },
  {
    univId: "u_123",
    dept: "간호학과 (천안)",
    label: "상명대(천안) 간호학과",
    tag: "캠퍼스 구분 · 충청 예시",
    sub: "상명대 천안캠 정시 입결 · 캠퍼스 분리 확인",
  },
];

/**
 * 개별 전형 상세 주소(딥링크) 직렬화/파싱 순수 함수
 * - 형식: #bottomup?u=<univId>&d=<dept>[&row=<rowId>][&origin=beginner]
 * - 하위 호환: #bottomup/<univId>/<dept> 및 #bottomup?row=<rowId> 단독 링크도 파싱 지원
 * - 개인 성적은 절대 포함하지 않는다.
 */
export function buildDetailHash({ univId, dept, rowId = null, origin = "direct" } = {}) {
  const cleanUid = sanitizeUnivId(univId);
  const cleanDept = typeof dept === "string" ? dept.trim().slice(0, 100) : "";
  const cleanRow = rowId ? sanitizeRowId(rowId) : null;
  if (!cleanUid || !cleanDept) {
    return cleanRow ? `#bottomup?row=${encodeURIComponent(cleanRow)}` : "#bottomup";
  }
  const params = new URLSearchParams();
  params.set("u", cleanUid);
  params.set("d", cleanDept);
  if (cleanRow) params.set("row", cleanRow);
  if (origin === "beginner") params.set("origin", "beginner");
  return `#bottomup?${params.toString()}`;
}

export function parseDetailHash(rawHash) {
  const s = String(rawHash || "").trim();
  if (!s.startsWith("#bottomup")) return null;
  const rest = s.slice("#bottomup".length);
  if (!rest) {
    return { view: "bottomup", target: null, rowId: null, origin: "direct" };
  }
  if (rest.startsWith("?")) {
    const params = new URLSearchParams(rest.slice(1));
    const uid = sanitizeUnivId(params.get("u"));
    const rawDept = (params.get("d") || "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 100);
    const rowId = sanitizeRowId(params.get("row"));
    const origin = params.get("origin") === "beginner" ? "beginner" : "direct";
    const target = uid && rawDept ? { univId: uid, dept: rawDept } : null;
    return { view: "bottomup", target, rowId, origin };
  }
  if (rest.startsWith("/")) {
    const parts = rest.slice(1).split("/");
    const uid = sanitizeUnivId(parts[0]);
    let rawDept = "";
    try {
      rawDept = decodeURIComponent(parts.slice(1).join("/")).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 100);
    } catch {
      rawDept = "";
    }
    const target = uid && rawDept ? { univId: uid, dept: rawDept } : null;
    return { view: "bottomup", target, rowId: null, origin: "direct" };
  }
  return null;
}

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
  if (univ.displayLabel) return univ.displayLabel;
  if (univ.id === "u_135") return "연세대학교 (서울)";
  if (univ.id === "u_134") return "연세대학교 (미래)";
  if (univ.id === "u_044") return "고려대학교 (서울)";
  if (univ.id === "u_043") return "고려대학교 (세종)";
  if (univ.id === "u_205") return "한양대학교 (서울)";
  if (univ.id === "u_204") return "한양대학교 (ERICA)";
  if (univ.id === "u_123") return "상명대학교 (천안)";
  if (univ.id === "u_124") return "상명대학교 (서울)";
  if (univ.id === "u_058") return "단국대학교 (천안)";
  if (univ.id === "u_059") return "단국대학교 (죽전)";
  if (univ.id === "u_014") return "강원대학교 (삼척·도계)";
  if (univ.id === "u_015") return "강원대학교 (춘천)";
  if (univ.id === "u_155") return "전남대학교 (여수)";
  if (univ.id === "u_156") return "전남대학교 (광주)";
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
 * 추천형 조항 단독 체크 (벤치마크24 P0)
 * - 추천을 예/아니오/모름으로 받는 경우만 '학교장 추천 조항'의 충족 여부를 답하며,
 *   전체 지원 적격이나 합격을 절대 단정하지 않는다.
 */
export function evaluateRecommendationClause(choice, req = null) {
  const univLabel = req?.univName || "해당 대학";
  const trackLabel = req?.trackName || "추천형";
  const limitHint = req?.recommendationLimit ? `(${req.recommendationLimit})` : "";
  if (choice === "yes") {
    return {
      choice: "yes",
      clauseStatus: "clause_met",
      badge: "추천 조항: 충족 예정 (전체 적격 아님)",
      message:
        `소속 고교장 추천 조항${limitHint}은 충족 방향이에요. 다만 졸업예정 연도·고교 유형·수능최저·학폭 조치사항 등 나머지 요강 조건은 별도 확인해야 하며, 전체 지원 적격이나 합격을 의미하지 않습니다.`,
    };
  }
  if (choice === "no") {
    return {
      choice: "no",
      clauseStatus: "clause_not_met",
      badge: "추천 조항: 미충족 (요강상 지원 불가)",
      message:
        `${univLabel} 수시 ${trackLabel}은 소속 고교장 추천이 필수이며 미충족 시 불합격 처리됩니다. 추천을 받을 수 없다면 학생부종합(추천 불필요 전형)·논술·정시 등 다른 전형 요강을 확인해 보세요.`,
    };
  }
  if (choice === "unknown") {
    return {
      choice: "unknown",
      clauseStatus: "clause_unknown",
      badge: "추천 조항: 확인 필요",
      message:
        `학교 진학부 또는 담임 선생님께 '${univLabel} ${trackLabel} 교내 추천 선발 시기·기준·인원${limitHint}'을 먼저 문의해 보세요. 추천 여부를 확인하기 전에는 지원 가능 여부를 판단할 수 없어요.`,
    };
  }
  return {
    choice: null,
    clauseStatus: "unanswered",
    badge: "추천 여부 미선택",
    message: "소속 고교장 추천을 받을 수 있는지 아래에서 선택하면 해당 조항의 안내만 따로 확인할 수 있어요(전체 적격·합격 판정 아님).",
  };
}

/**
 * 수시·정시 입결 + 2027 공식 전형 요건(F01 7,165키·136캠퍼스·신규 모집단위 포함) + 2028 권장과목 카탈로그 통합
 * - 2026 전형명과 2027 공식 trackId를 모두 검색 색인에 포함해
 *   '연세대 물리학과 추천형' 복합 검색과 2027 신규 모집단위·별도 서브캠퍼스 검색을 모두 지원한다.
 * - 단, 카탈로그 검색 편의와 별개로 2026 입결 행(row.id)과 2027 전형 ID(trackId)는 절대 자동 연결하지 않는다.
 */
export function buildTargetCatalog(data) {
  const univMap = new Map((data.universities || []).map((u) => [u.id, u]));
  const subCampuses = data.officialRequirements2027?.subCampuses || {};
  const map = new Map();

  function resolveCampusInfo(univId, fallbackName, fallbackRegion) {
    if (univMap.has(univId)) return univMap.get(univId);
    if (subCampuses[univId]) return subCampuses[univId];
    return {
      id: univId,
      name: fallbackName || "",
      campus: "미표기",
      region: fallbackRegion || "",
      sido: "",
      aliases: "",
    };
  }

  function upsert(univId, univName, dept, patch = {}) {
    if (!univId || !dept) return;
    const canonDept = canonicalizeDeptName(dept);
    if (!canonDept) return;
    const key = `${univId}||${canonDept}`;
    const univ = resolveCampusInfo(univId, univName, patch.region);
    const displayUniv = formatUnivCampusLabel(univ) || univName;
    if (!map.has(key)) {
      const alias = CAMPUS_SEARCH_ALIASES[univId] || univ.aliases || "";
      const shortUniv = normalizeUnivShort(univ.name || univName);
      const baseText = `${univ.name || univName} ${shortUniv} ${displayUniv} ${alias} ${univ.region || ""} ${univ.sido || ""} ${patch.college || ""} ${canonDept}`;
      map.set(key, {
        key,
        univId,
        univName: univ.name || univName,
        displayUniv,
        campus: univ.campus || "미표기",
        region: univ.region || patch.region || "",
        sido: univ.sido || "",
        college: patch.college || "",
        dept: canonDept,
        track: patch.track || inferTrackFromDept(canonDept, patch.college),
        hasGyogwa: false,
        hasHakjong: false,
        hasNonsul: false,
        hasSilgi: false,
        hasJeongsi: false,
        hasSubjects2028: false,
        official2027Total: 0,
        official2027Complete: 0,
        official2027Partial: 0,
        official2027TrackNames: [],
        admissionNames: [],
        trackRows: [],
        _admSet: new Set(),
        _extraTokens: new Set(),
        searchBlob: baseText,
        _indexed: null,
      });
    }
    const item = map.get(key);
    if (!item.college && patch.college) {
      item.college = patch.college;
      item._extraTokens.add(patch.college);
    }
    if (patch.hasGyogwa) {
      item.hasGyogwa = true;
      item._extraTokens.add("수시 교과 학생부교과");
    }
    if (patch.hasHakjong) {
      item.hasHakjong = true;
      item._extraTokens.add("수시 학종 학생부종합");
    }
    if (patch.hasNonsul) {
      item.hasNonsul = true;
      item._extraTokens.add("수시 논술");
    }
    if (patch.hasSilgi) {
      item.hasSilgi = true;
      item._extraTokens.add("수시 실기 특기자");
    }
    if (patch.hasJeongsi) {
      item.hasJeongsi = true;
      item._extraTokens.add("정시 수능");
    }
    if (patch.hasSubjects2028) item.hasSubjects2028 = true;
    if (patch.admissionName) {
      const aname = String(patch.admissionName).trim();
      if (aname && !item._admSet.has(aname)) {
        item._admSet.add(aname);
        item.admissionNames.push(aname);
        item._extraTokens.add(aname);
      }
    }
    if (patch.group && patch.group !== "미표기" && patch.group !== "susi") {
      item._extraTokens.add(patch.group === "군외" || patch.group === "정시" ? patch.group : `${patch.group}군`);
    }
    if (patch.rowSummary) {
      item.trackRows.push(patch.rowSummary);
    }
    if (patch.official2027) {
      item.official2027Complete = patch.official2027.complete || 0;
      item.official2027Partial = patch.official2027.partial || 0;
      item.official2027Total = item.official2027Complete + item.official2027Partial;
      for (const tr of patch.official2027.tracks || []) {
        const tName = String(tr[0] || "").trim();
        const season = tr[1];
        const grp = tr[2];
        if (tName && !item.official2027TrackNames.includes(tName)) {
          item.official2027TrackNames.push(tName);
          item._extraTokens.add(tName);
        }
        if (season === "susi") item._extraTokens.add("2027 수시");
        if (season === "jeongsi") item._extraTokens.add("2027 정시 수능");
        if (grp && grp !== "susi" && grp !== "정시") item._extraTokens.add(`${grp}군`);
      }
    }
    if (patch.track && item.track === "공통") item.track = patch.track;
  }

  for (const row of data.susi || []) {
    const trackKind =
      row.admissionType === "교과"
        ? "gyogwa"
        : row.admissionType === "학종"
          ? "hakjong"
          : row.admissionType === "논술"
            ? "nonsul"
            : "silgi";
    upsert(row.univId, row.univName, row.dept, {
      region: row.region,
      college: row.college,
      track: row.track,
      hasGyogwa: row.admissionType === "교과",
      hasHakjong: row.admissionType === "학종",
      hasNonsul: row.admissionType === "논술",
      hasSilgi: row.admissionType === "실기",
      admissionName: row.admissionName,
      rowSummary: {
        id: row.id,
        kind: "susi",
        trackKind,
        admissionType: row.admissionType,
        admissionName: row.admissionName || "",
        year: row.year || 0,
        confidenceGrade: row.confidenceGrade || "B",
      },
    });
  }

  for (const row of data.jeongsi || []) {
    upsert(row.univId, row.univName, row.dept, {
      region: row.region,
      college: row.college,
      track: row.track,
      hasJeongsi: true,
      admissionName: row.admissionName,
      group: row.group,
      rowSummary: {
        id: row.id,
        kind: "jeongsi",
        trackKind: "jeongsi",
        admissionType: "정시",
        admissionName: row.admissionName || "",
        group: row.group || "",
        year: row.year || 0,
        confidenceGrade: row.confidenceGrade || "B",
      },
    });
  }

  // F01 2027 공식 전형 요건 인덱스 반영 (신규 701개 모집단위 및 10개 별도 서브캠퍼스 포함)
  const off27Majors = data.officialRequirements2027Index?.majors || [];
  for (let i = 0; i < off27Majors.length; i++) {
    const [cid, dept, completeCnt, partialCnt, tracks] = off27Majors[i];
    const cInfo = resolveCampusInfo(cid, "", "");
    upsert(cid, cInfo.name || cid, dept, {
      region: cInfo.region || "",
      official2027: {
        complete: completeCnt,
        partial: partialCnt,
        tracks,
      },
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

  const list = Array.from(map.values());
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item._extraTokens.size > 0) {
      item.searchBlob = `${item.searchBlob} ${Array.from(item._extraTokens).join(" ")}`;
    }
    item._indexed = expandTargetSearchBlob(item.searchBlob, item.univId);
    item._normDept = normalizeKey(item.dept);
    item._normUniv = normalizeKey(item.displayUniv);
    item._normUnivShort = normalizeKey(normalizeUnivShort(item.univName));
    item._normUnivNoNat = item._normUnivShort.replace(/^국립/, "").replace(/국립대$/, "대");
    item._aliasWords = (CAMPUS_SEARCH_ALIASES[item.univId] || "").toLowerCase().split(/\s+/).filter(Boolean);
    item._normAdm = normalizeKey([...(item.admissionNames || []), ...(item.official2027TrackNames || [])].join(" "));
    delete item._admSet;
    delete item._extraTokens;
  }
  return list;
}

function findMatchedTrackRowForTokens(item, tokens) {
  if (!Array.isArray(item.trackRows) || item.trackRows.length === 0 || !tokens || tokens.length === 0) {
    return null;
  }
  const alias = CAMPUS_SEARCH_ALIASES[item.univId] || "";
  const baseNorm = normalizeKey(`${item.displayUniv} ${item.univName} ${alias} ${item.region} ${item.sido} ${item.college} ${item.dept}`);
  const trackTokens = tokens.filter((t) => !t.isChosung && !baseNorm.includes(t.compact));
  if (trackTokens.length === 0) return null;

  let best = null;
  let bestScore = 0;
  for (let i = 0; i < item.trackRows.length; i++) {
    const tr = item.trackRows[i];
    const groupText = tr.group && tr.group !== "미표기" ? (tr.group === "군외" ? "군외" : `${tr.group}군`) : "";
    const rowNorm = normalizeKey(`${tr.admissionType} ${tr.admissionName} ${groupText} ${tr.kind === "jeongsi" ? "정시수능" : "수시"}`);
    let hits = 0;
    for (let j = 0; j < trackTokens.length; j++) {
      if (rowNorm.includes(trackTokens[j].compact)) hits += 1;
    }
    if (hits === 0) continue;
    const sc = hits * 100 + (tr.year || 0) * 0.01 + (tr.confidenceGrade === "A" ? 0.5 : 0);
    if (sc > bestScore) {
      bestScore = sc;
      best = tr;
    }
  }
  return best;
}

/**
 * 대학·학과·전형명 다중 토큰 통합 검색
 * (예: "연세대 물리학과 추천형", "상명대 천안 간호", "서울대 의대", "광운대 전자공학 논술", "ㅂㅅㄷ 의예")
 */
export function searchTargetCatalog(catalog, query, limit = 24) {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const fullQueryCompact = tokens.map((t) => t.compact).join("");
  const nonUnivTokens = tokens.filter(
    (t) =>
      !(
        t.compact.length >= 2 &&
        /(?:대학교|여대|교대|과기대|과기원|외대|공대|대)$/.test(t.compact) &&
        !["의대", "치대", "약대", "수의대", "한의대", "간호대", "경영대", "사범대", "공대"].includes(t.compact)
      )
  );
  const nonUnivJoined = nonUnivTokens.map((t) => t.compact).join("");

  const matched = [];
  for (const item of catalog) {
    const ok = item._indexed
      ? matchIndexedBlob(item._indexed, tokens)
      : matchUnifiedSearch(item.searchBlob, query, item.univId);
    if (!ok) continue;

    let score = 0;
    if (item.official2027Total > 0) score += 2;
    if (item.hasGyogwa) score += 3;
    if (item.hasHakjong) score += 3;
    if (item.hasJeongsi) score += 3;
    if (item.hasNonsul) score += 1;
    if (item.hasSubjects2028) score += 1;

    const normDept = item._normDept ?? normalizeKey(item.dept);
    const normUniv = item._normUniv ?? normalizeKey(item.displayUniv);
    const normUnivShort = item._normUnivShort ?? normalizeKey(normalizeUnivShort(item.univName));
    const normUnivNoNat = item._normUnivNoNat ?? normUnivShort.replace(/^국립/, "").replace(/국립대$/, "대");
    const aliasWords = item._aliasWords ?? (CAMPUS_SEARCH_ALIASES[item.univId] || "").toLowerCase().split(/\s+/).filter(Boolean);
    const normAdm = item._normAdm ?? normalizeKey([...(item.admissionNames || []), ...(item.official2027TrackNames || [])].join(" "));
    if (item.campus === "본교") score += 4;

    if (nonUnivJoined && normDept === nonUnivJoined) {
      score += 120;
    } else if (nonUnivJoined && normDept.startsWith(nonUnivJoined)) {
      score += 40;
    }
    if (fullQueryCompact && `${normUnivShort}${normDept}` === fullQueryCompact) {
      score += 150;
    }

    for (const tok of tokens) {
      const nt = tok.compact;
      const rawNt = normalizeKey(tok.raw || "");
      const alts = Array.isArray(tok.alts) && tok.alts.length > 0 ? tok.alts : [nt];
      if (normDept === nt) score += 45;
      else if (normDept.startsWith(nt)) score += 18;
      else if (normDept.includes(nt)) score += 10;
      else if (alts.some((a) => normDept === a)) score += 30;
      else if (alts.some((a) => normDept.startsWith(a))) score += 12;
      else if (alts.some((a) => normDept.includes(a))) score += 5;

      if (
        normUnivShort === nt ||
        normUnivNoNat === nt ||
        aliasWords.includes(nt) ||
        (rawNt && aliasWords.includes(rawNt))
      ) {
        score += 36;
      } else if (normUniv.startsWith(nt)) score += 16;
      else if (normUniv.includes(nt)) score += 4;
      else if (alts.some((a) => normUnivShort === a || normUnivNoNat === a || normUniv.startsWith(a) || aliasWords.includes(a))) score += 14;

      if (normAdm && alts.some((a) => normAdm.includes(a))) score += 5;
    }

    const matchedRow = findMatchedTrackRowForTokens(item, tokens);
    if (matchedRow) score += 6;

    matched.push({ item: matchedRow ? { ...item, matchedRow } : item, score });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return `${a.item.displayUniv} ${a.item.dept}`.localeCompare(`${b.item.displayUniv} ${b.item.dept}`, "ko");
  });

  if (limit === null || limit === Infinity || limit <= 0) {
    return matched.map((m) => m.item);
  }
  return matched.slice(0, limit).map((m) => m.item);
}

/**
 * 대학·학과에 해당하는 대교협·대학 2028 권장과목 찾기
 * (P2-08: 정확/유사/계열/학교 공통/미확인 + 권장·반영·지원 필수·학과 탐색 가이드 4개 필드 분리)
 */
export function findRecommendedSubjectsForTarget(target, recData) {
  const meta = recData?.meta || {};
  const source = meta.source || "한국대학교육협의회(대교협) 2028 모집단위별 반영과목 및 대학별 권장과목 자료집";
  const sourceUrl = meta.sourceUrl || "";
  const notice =
    meta.notice ||
    "본 자료는 2028학년도 진로·전공 탐색을 돕기 위한 참고 자료이며, 2027 지원자격과 별개이고 학교 개설 여부에 따라 선택 가능 과목이 다를 수 있어요. 반드시 목표 대학의 최종 모집요강을 확인하세요.";

  if (!recData || !Array.isArray(recData.entries)) {
    return {
      status: "unavailable",
      matchLevel: "unverified",
      matchBadge: SUBJECT_MATCH_TAXONOMY.unverified.badge,
      matchLabel: SUBJECT_MATCH_TAXONOMY.unverified.desc,
      guidanceType: "unverified",
      requirementKind: "미확인 (대학 입학처 최종 요강 확인 필요)",
      fields: { recommended: "", reflected: "", requiredEligibility: "", explorationGuide: "" },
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
      guidanceType: "unspecified",
      requirementKind: "별도 권장·필수 지정 없음 (최종 요강 확인 필요)",
      fields: { recommended: "", reflected: "", requiredEligibility: "", explorationGuide: "" },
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
      guidanceType: "unverified",
      requirementKind: "미확인 (대학 입학처 최신 모집요강 확인 필요)",
      fields: { recommended: "", reflected: "", requiredEligibility: "", explorationGuide: "" },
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
    const guidanceType =
      entry.guidanceType ||
      (entry.univName === "숙명여자대학교"
        ? "department_exploration_guide"
        : entry.isUnified
          ? "reflected_and_recommended"
          : "recommended");
    const requirementKind =
      entry.guidanceTypeLabel ||
      (guidanceType === "department_exploration_guide"
        ? "학과 탐색 가이드 (미이수 불이익 없음 · 전형 가산점 아님)"
        : guidanceType === "reflected_and_recommended"
          ? "반영·권장 통합 안내 (지원 필수 여부는 최종 모집요강 확인)"
          : "전공 연계 권장과목 (지원 필수 자격 아님 · 전공 연계 참고)");

    const fields = {
      recommended: entry.recommendedField || (!entry.isUnified && guidanceType === "recommended" ? [entry.core ? `[핵심 권장] ${entry.core}` : "", entry.recommended ? `[일반 권장] ${entry.recommended}` : ""].filter(Boolean).join(" / ") : ""),
      reflected: entry.reflectedField || (guidanceType === "reflected_and_recommended" ? entry.recommended || "" : ""),
      requiredEligibility: entry.requiredEligibilityField || "",
      explorationGuide: entry.explorationGuideField || (guidanceType === "department_exploration_guide" ? entry.recommended || "" : ""),
    };

    return {
      status: "found",
      matchLevel: tax.code,
      matchBadge: tax.badge,
      matchLabel,
      guidanceType,
      requirementKind,
      fields,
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
    guidanceType: "unverified",
    requirementKind: "별도 지정 없음 (최종 모집요강 확인 필요)",
    fields: { recommended: "", reflected: "", requiredEligibility: "", explorationGuide: "" },
    entry: null,
    univEntriesCount: univEntries.length,
    source: univEntrySource,
    sourceUrl: univEntryUrl,
    notice,
    message: `${target.displayUniv || target.univName}는 2028 권장과목 자료에 수록되어 있지만 '${target.dept}'에 대한 별도 지정 과목은 확인되지 않았어요.`,
  };
}

function eligibilitySortOrder(row) {
  const el = getEligibilityInfo(row);
  if (el.filterKey === "unverified" || el.filterKey === "recommended_required" || el.filterKey === "recommendation_unverified") {
    return 0;
  }
  if (el.filterKey === "regional") return 1;
  return 2;
}

/**
 * 복수 전형·군·지원자격·학년도 중 정렬 및 대표 행 선정 (P1-04)
 * - 모든 선택 가능 행을 누락 없이 정렬해 options로 반환
 * - 공식 지원자격 필드가 없는 행에 '일반'을 자동 부여하지 않음!
 */
export function sortAndSelectTrackRow(rows, selectedRowId = null, kind = "susi") {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { selectedRow: null, options: [], representativeReason: "" };
  }

  const sorted = rows.slice().sort((a, b) => {
    if ((b.year || 0) !== (a.year || 0)) return (b.year || 0) - (a.year || 0);
    const eDiff = eligibilitySortOrder(a) - eligibilitySortOrder(b);
    if (eDiff !== 0) return eDiff;
    const gA = a.confidenceGrade === "A" ? 0 : 1;
    const gB = b.confidenceGrade === "A" ? 0 : 1;
    if (gA !== gB) return gA - gB;
    const mA = getRowMetrics(a, kind).length > 0 ? 1 : 0;
    const mB = getRowMetrics(b, kind).length > 0 ? 1 : 0;
    if (mB !== mA) return mB - mA;
    if (kind === "jeongsi") {
      const grpOrd = { 가: 1, 나: 2, 다: 3, 군외: 4, 미표기: 5 };
      const gd = (grpOrd[a.group] || 9) - (grpOrd[b.group] || 9);
      if (gd !== 0) return gd;
    }
    return String(a.admissionName || "").localeCompare(String(b.admissionName || ""), "ko");
  });

  const options = sorted.map((r) => {
    const elInfo = getEligibilityInfo(r);
    const metrics = getRowMetrics(r, kind);
    const metricBrief =
      metrics.length > 0
        ? metrics.map((m) => `${m.label} ${formatMetricValue(m)}`).join(" / ")
        : "컷 미공개";
    const groupPart =
      kind === "jeongsi" && r.group
        ? ` · ${r.group === "미표기" ? "군 요강확인" : r.group === "군외" ? "군외" : `${r.group}군`}`
        : "";
    return {
      id: r.id,
      year: r.year,
      admissionName: r.admissionName,
      group: r.group || null,
      eligibility: elInfo.shortBadge,
      eligibilityInfo: elInfo,
      scoreScale: r.scoreScale || "",
      confidenceGrade: r.confidenceGrade || "B",
      hasMetrics: metrics.length > 0,
      label: `${r.year}학년도${groupPart} · ${r.admissionName} [${elInfo.shortBadge}]`,
      metricBrief,
      row: r,
    };
  });

  const manual = selectedRowId ? sorted.find((r) => r.id === selectedRowId) : null;
  const selectedRow = manual || sorted[0];
  const selEl = getEligibilityInfo(selectedRow);

  const representativeReason = manual
    ? `사용자 선택 행 (${selectedRow.year}학년도 · ${selectedRow.admissionName} · 지원자격: ${selEl.label})`
    : sorted.length === 1
      ? `단일 수록 전형 (${selectedRow.year}학년도 · ${selectedRow.admissionName} · 지원자격: ${selEl.label})`
      : `총 ${sorted.length}개 전형·학년도·군 중 최신 학년도(${selectedRow.year}학년도)·${formatConfidenceGrade(selectedRow.confidenceGrade || "B")} 기준으로 우선 표시했어요(지원자격: ${selEl.label}). 아래 선택기에서 다른 전형·군·학년도를 확인할 수 있어요.`;

  return { selectedRow, options, representativeReason };
}

function buildPrimaryKey(row, kind) {
  if (!row) return null;
  return {
    campusId: row.univId,
    admissionYear: row.year,
    admissionType: kind === "jeongsi" ? "정시" : row.admissionType,
    cycle: kind === "jeongsi" ? row.group || "미표기" : "수시",
    majorId: `${row.univId}||${row.dept}`,
    trackId: row.id,
  };
}

function buildBeginnerNextActions(univ, displayUniv, dept, official2027, subjects2028) {
  const thisSemester = [];
  const schoolQuestions = [];
  const beforeApply = [];

  const recItem = (official2027?.items || []).find((it) => it.requiresRecommendation);
  if (recItem) {
    const lim = recItem.recommendationLimit ? `(${recItem.recommendationLimit})` : "";
    schoolQuestions.push(
      `[2027 추천 요건 확인] ${displayUniv} ${dept} '${recItem.key.trackId}'은 학교장 추천이 필요합니다${lim}. 우리 학교의 추천 대상자 선발 시기·기준·인원 제한을 진학부/담임 선생님께 문의하세요.`
    );
  } else {
    schoolQuestions.push(
      `[지원자격 확인] ${displayUniv} ${dept} 희망 전형(2027 공식 요건 기준)에 내 졸업연도·고교유형·이수과목이 해당하는지 진학 상담에서 확인하세요.`
    );
  }

  if (subjects2028?.status === "found" && subjects2028.entry) {
    thisSemester.push(
      `2028 참고 과목(${subjects2028.requirementKind})이 우리 학교에 개설되어 있는지 교육과정 편제표에서 먼저 확인하세요(학교 미개설 시 공동교육과정·온라인학교 여부 문의).`
    );
    schoolQuestions.push(
      `[선택과목 개설] 2028 참고 자료에 나온 과목들이 다음 학기 우리 학교에 개설되는지 교무실/진학부에 확인해 보세요.`
    );
  } else {
    thisSemester.push(
      `${displayUniv} 입학처에서 ${dept}의 최신 교육과정·선택과목 권장 안내가 있는지 확인하고, 현재 학기 내신과 수업 탐구(세특) 기록을 정리하세요.`
    );
  }

  thisSemester.push("2027학년도 공식 전형 요건과 작년 입결 자료는 자동 연결되지 않으므로, 전형명·모집군·기준 집단을 각각 원문에서 직접 대조하세요.");

  beforeApply.push(`${displayUniv} 입학처 2027학년도 최종 모집요강 및 최신 정정 공지에서 지원자격·수능최저·반영교과·영어 감점 변경 사항을 직접 확인하세요.`);
  beforeApply.push("비교함에 관심 전형 2~4개를 담아 출처·전형 조건을 나란히 정리하고, 실제 원서접수는 공식 원서접수 사이트(진학어플라이·유웨이어플라이)에서 진행하세요.");

  return {
    thisSemester,
    schoolQuestions,
    beforeApply,
    admissionUrl: univ?.admissionUrl || "",
  };
}

/**
 * 선택된 목표 대학·학과의 통합 전형 상세 프로필 생성
 * - 바로 검색(아는 학생)과 처음이라면(처음인 학생) 두 입구가 동일한 이 함수로 수렴한다!
 * - 2027 공식 전형 요건(F01 7,165키·136캠퍼스)은 profile.official2027에 독립 수록하고,
 *   2026 등 과거 입결 카드(cards.gyogwa/hakjong/nonsul/silgi/jeongsi)와 절대 자동 연결하지 않는다.
 */
export function buildTargetReverseProfile(targetInput, state, data) {
  if (!targetInput || !targetInput.univId || !targetInput.dept) return null;

  const subCampus = data.officialRequirements2027?.subCampuses?.[targetInput.univId] || null;
  const univ =
    (data.universities || []).find((u) => u.id === targetInput.univId) ||
    (subCampus ? { ...subCampus } : null) || {
      id: targetInput.univId,
      name: targetInput.univName || "",
      campus: "미표기",
      region: targetInput.region || "",
      sido: "",
      admissionUrl: "",
    };

  const displayUniv = formatUnivCampusLabel(univ);
  const targetDept = canonicalizeDeptName(targetInput.dept);
  const majorId = `${univ.id}||${targetDept}`;
  const selectedRowIds = state?.bottomup?.selectedRowIds || {};

  // 2027 공식 전형 요건 독립 조회 (정확 majorId 일치만 사용, 2026 행 ID와 자동 연결 금지)
  const official2027 = getOfficial2027ForMajor(majorId, data);

  // 과거 입결 행 독립 조회 (별도 서브캠퍼스 키 u_030~cheonan 등은 본교 u_030 2026 입결을 자동 상속하지 않음)
  const susiMatches = (data.susi || []).filter(
    (r) => r.univId === univ.id && canonicalizeDeptName(r.dept) === targetDept
  );
  const gyogwaRows = susiMatches.filter((r) => r.admissionType === "교과");
  const hakjongRows = susiMatches.filter((r) => r.admissionType === "학종");
  const nonsulRows = susiMatches.filter((r) => r.admissionType === "논술");
  const silgiRows = susiMatches.filter((r) => r.admissionType === "실기" || r.admissionType === "실기·특기자");
  const jeongsiRows = (data.jeongsi || []).filter(
    (r) => r.univId === univ.id && canonicalizeDeptName(r.dept) === targetDept
  );

  const gyogwaSel = sortAndSelectTrackRow(gyogwaRows, selectedRowIds.gyogwa, "susi");
  const hakjongSel = sortAndSelectTrackRow(hakjongRows, selectedRowIds.hakjong, "susi");
  const nonsulSel = sortAndSelectTrackRow(nonsulRows, selectedRowIds.nonsul, "susi");
  const silgiSel = sortAndSelectTrackRow(silgiRows, selectedRowIds.silgi, "susi");
  const jeongsiSel = sortAndSelectTrackRow(jeongsiRows, selectedRowIds.jeongsi, "jeongsi");

  const gyogwaRow = gyogwaSel.selectedRow;
  const hakjongRow = hakjongSel.selectedRow;
  const nonsulRow = nonsulSel.selectedRow;
  const silgiRow = silgiSel.selectedRow;
  const jeongsiRow = jeongsiSel.selectedRow;

  const college =
    targetInput.college ||
    gyogwaRow?.college ||
    hakjongRow?.college ||
    nonsulRow?.college ||
    silgiRow?.college ||
    jeongsiRow?.college ||
    "";
  const track =
    targetInput.track ||
    gyogwaRow?.track ||
    hakjongRow?.track ||
    nonsulRow?.track ||
    silgiRow?.track ||
    jeongsiRow?.track ||
    inferTrackFromDept(targetDept, college);

  function buildSusiCard(row, sel, trackKind, emptyReason, extras = {}) {
    if (!row) {
      return {
        available: false,
        trackKind,
        allRowsCount: 0,
        options: [],
        reason: emptyReason,
        admissionUrl: univ.admissionUrl,
        autoLinked2027: false,
        linked2027TrackId: null,
        ...extras,
      };
    }
    const ev = evaluateSusi(state.gpa, state.scale, row);
    const metrics = getRowMetrics(row, "susi");
    const labels = getCutMetricLabels(row, "susi");
    const cut70In5 =
      ev.comparable && typeof row.cut70 === "number" ? convert9To5Range(row.cut70) : null;
    const pastResult = {
      admissionYear: row.year,
      rowId: row.id,
      admissionName: row.admissionName,
      metrics,
      cohort: row.cohort,
      scoreScale: row.scoreScale,
      rankingBasis: row.rankingBasis,
      subjectRule: row.subjectRule,
      source: row.source,
      sourceUrl: row.sourceUrl,
      sourceLocator: row.sourceLocator,
      confidenceGrade: row.confidenceGrade,
      eligibility: getEligibilityInfo(row),
    };

    let gapSentence = ev.diffText;
    if (trackKind === "gyogwa" && ev.comparable && !ev.boundaryHold && typeof ev.diffFromCut70 === "number") {
      gapSentence =
        ev.diffFromCut70 >= -0.01
          ? `동일 척도·환산공식 확인 기준 ${row.year}학년도 공개 기준(${row.cut70.toFixed(2)}등급) 이상 구간이에요(합격 확률 아님).`
          : `동일 척도·환산공식 확인 기준 ${row.year}학년도 공개 기준(${row.cut70.toFixed(2)}등급)까지 약 ${Math.abs(ev.diffFromCut70).toFixed(2)}등급 차이가 있어요.`;
    }

    return {
      available: true,
      trackKind,
      primaryKey: buildPrimaryKey(row, "susi"),
      hasMetrics: metrics.length > 0,
      hasCut70: typeof row.cut70 === "number",
      row,
      metrics,
      allRowsCount: sel.options.length,
      options: sel.options,
      representativeReason: sel.representativeReason,
      // 명시적 자동 연결 금지: 2026 입결 카드에 2027 전형 ID를 자동 결합하지 않음
      autoLinked2027: false,
      linked2027TrackId: null,
      pastResult,
      eval: ev,
      cut70In5,
      labels,
      gapSentence,
      ...extras,
    };
  }

  const holisticReviewUniv = findHolisticReviewByUnivId(data.holisticReview, univ.id);

  const gyogwaCard = buildSusiCard(
    gyogwaRow,
    gyogwaSel,
    "gyogwa",
    "이 학과의 학생부교과 과거 입결은 현재 데이터에 수록되지 않았어요. 대학 입학처 원문을 직접 확인해 주세요."
  );

  const hakjongCard = buildSusiCard(
    hakjongRow,
    hakjongSel,
    "hakjong",
    "이 학과의 학생부종합(학종) 과거 입결은 현재 데이터에 수록되지 않았어요. 아래 권장과목과 서류평가 안내를 참고해 주세요.",
    { saenggibuChecklist: SAENGGIBU_GUIDES.학종.mustDo, holisticReviewUniv }
  );

  const nonsulCard = buildSusiCard(
    nonsulRow,
    nonsulSel,
    "nonsul",
    "이 학과의 수시 논술 과거 입결은 현재 데이터에 수록되지 않았어요."
  );

  const silgiCard = buildSusiCard(
    silgiRow,
    silgiSel,
    "silgi",
    "이 학과의 수시 실기·특기자 과거 입결은 현재 데이터에 수록되지 않았어요."
  );

  // 정시 수능 과거 입결 카드 (2027 전형 ID와 자동 연결 안 함)
  let jeongsiCard;
  if (jeongsiRow) {
    const ev = evaluateJeongsi(state.pct, state.engGrade, jeongsiRow);
    const metrics = getRowMetrics(jeongsiRow, "jeongsi");
    const labels = getCutMetricLabels(jeongsiRow, "jeongsi");
    const pastResult = {
      admissionYear: jeongsiRow.year,
      rowId: jeongsiRow.id,
      admissionName: jeongsiRow.admissionName,
      group: jeongsiRow.group,
      metrics,
      cohort: jeongsiRow.cohort,
      scoreScale: jeongsiRow.scoreScale,
      rankingBasis: jeongsiRow.rankingBasis,
      subjectRule: jeongsiRow.subjectRule,
      source: jeongsiRow.source,
      sourceUrl: jeongsiRow.sourceUrl,
      sourceLocator: jeongsiRow.sourceLocator,
      confidenceGrade: jeongsiRow.confidenceGrade,
      eligibility: getEligibilityInfo(jeongsiRow),
    };

    let needPctGap = null;
    let qEst = null;
    let gapSentence = ev.diffText;
    if (ev.comparable && typeof ev.diffFromCut70 === "number" && typeof state.pct === "number") {
      needPctGap = Math.round((jeongsiRow.cut70 - state.pct) * 10) / 10;
      if (needPctGap > 0.05) {
        qEst = estimateQuestionsNeededForPctGap(state.pct, jeongsiRow.cut70);
        gapSentence = qEst.reachableInModel
          ? `${jeongsiRow.year}학년도 기준(${jeongsiRow.cut70.toFixed(1)}%)까지 차이 +${needPctGap.toFixed(1)}%p (가상 시나리오 참고: 국·수 합산 약 ${qEst.totalQuestions}문항 수준, 합격 판단 아님)`
          : `${jeongsiRow.year}학년도 기준(${jeongsiRow.cut70.toFixed(1)}%)까지 차이 +${needPctGap.toFixed(1)}%p (${qEst.message})`;
      } else {
        gapSentence = `동일 척도·환산공식 확인 기준 ${jeongsiRow.year}학년도 공개 지표(${jeongsiRow.cut70.toFixed(1)}%) 이상 구간이에요(합격 확률 아님).`;
      }
    }

    jeongsiCard = {
      available: true,
      trackKind: "jeongsi",
      primaryKey: buildPrimaryKey(jeongsiRow, "jeongsi"),
      hasMetrics: metrics.length > 0,
      hasCut70: typeof jeongsiRow.cut70 === "number",
      row: jeongsiRow,
      metrics,
      allRowsCount: jeongsiRows.length,
      options: jeongsiSel.options,
      representativeReason: jeongsiSel.representativeReason,
      autoLinked2027: false,
      linked2027TrackId: null,
      pastResult,
      eval: ev,
      labels,
      needPctGap,
      questionEstimate: qEst,
      gapSentence,
    };
  } else {
    jeongsiCard = {
      available: false,
      trackKind: "jeongsi",
      allRowsCount: 0,
      options: [],
      reason: "이 학과의 정시(수능) 과거 입결은 현재 데이터에 수록되지 않았어요. 대학 입학처 원문을 직접 확인해 주세요.",
      admissionUrl: univ.admissionUrl,
      autoLinked2027: false,
      linked2027TrackId: null,
    };
  }

  // 2028 권장과목 매칭 (2027 지원 요건과 분리 유지)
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

  const cards = {
    gyogwa: gyogwaCard,
    hakjong: hakjongCard,
    nonsul: nonsulCard,
    silgi: silgiCard,
    jeongsi: jeongsiCard,
  };

  const beginnerActions = buildBeginnerNextActions(univ, displayUniv, targetDept, official2027, subjects2028);

  // 대표 우선 표시 과거 입결 카드
  const explicitRowIds = state.bottomup?.selectedRowIds || {};
  const explicitHighlighted =
    (explicitRowIds.gyogwa && gyogwaCard.available ? gyogwaCard : null) ||
    (explicitRowIds.hakjong && hakjongCard.available ? hakjongCard : null) ||
    (explicitRowIds.nonsul && nonsulCard.available ? nonsulCard : null) ||
    (explicitRowIds.silgi && silgiCard.available ? silgiCard : null) ||
    (explicitRowIds.jeongsi && jeongsiCard.available ? jeongsiCard : null);

  const highlightedTrack =
    explicitHighlighted ||
    (gyogwaCard.available
      ? gyogwaCard
      : hakjongCard.available
        ? hakjongCard
        : jeongsiCard.available
          ? jeongsiCard
          : nonsulCard.available
            ? nonsulCard
            : silgiCard.available
              ? silgiCard
              : null);

  const coveredTrackLabels = [];
  if (official2027.totalCount > 0) {
    coveredTrackLabels.push(
      `2027 공식 요건 ${official2027.totalCount}건(전체 확인 ${official2027.completeCount} · 일부 확인 ${official2027.partialCount})`
    );
  }
  if (gyogwaCard.available) coveredTrackLabels.push(`과거 교과(${gyogwaRows.length})`);
  if (hakjongCard.available) coveredTrackLabels.push(`과거 학종(${hakjongRows.length})`);
  if (nonsulCard.available) coveredTrackLabels.push(`과거 논술(${nonsulRows.length})`);
  if (silgiCard.available) coveredTrackLabels.push(`과거 실기(${silgiRows.length})`);
  if (jeongsiCard.available) coveredTrackLabels.push(`과거 정시(${jeongsiRows.length})`);

  const hasAnyPastResult =
    gyogwaCard.available || hakjongCard.available || nonsulCard.available || silgiCard.available || jeongsiCard.available;

  return {
    key: majorId,
    primaryKey: highlightedTrack?.primaryKey || {
      campusId: univ.id,
      admissionYear: official2027.totalCount > 0 ? 2027 : null,
      admissionType: null,
      cycle: null,
      majorId,
      trackId: null,
    },
    univ,
    displayUniv,
    dept: targetDept,
    college,
    track,
    studentCompare9,
    official2027,
    hasAnyPastResult,
    availableYears: Array.from(
      new Set([...susiMatches, ...jeongsiRows].map((r) => r.year).filter(Boolean))
    ).sort((a, b) => b - a),
    availableJeongsiGroups: Array.from(new Set(jeongsiRows.map((r) => r.group).filter(Boolean))),
    coveredTrackLabels,
    highlightedTrack,
    cards,
    subjects2028,
    beginnerActions,
  };
}
