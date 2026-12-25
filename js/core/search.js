/**
 * 통합 검색·별칭·정규화·AND 토큰·초성·캠퍼스 구분·고급 필터 순수 모듈 (P2-07)
 * - 자유 탐색(수시/정시), 입시 트리, 목표 역산, 용어사전 전체에서 동일 규칙 사용
 * - 복합 검색("광운대 전자공학", "평택대 글로벌자율전공", "상명대 천안 간호", "ㄱㅂㄷ 물리") 일관 지원
 * - 검색 인덱스 캐싱으로 32,812행 전수 검색을 고속 수행
 */

import { escapeHtml } from "../icons.js";

const CHOSUNG = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
  "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];

// 캠퍼스별 검색 별칭
export const CAMPUS_SEARCH_ALIASES = Object.freeze({
  u_123: "천안 천안캠 천안캠퍼스 상명대천안",
  u_124: "서울 서울캠 서울캠퍼스 상명대서울",
  u_058: "천안 천안캠 천안캠퍼스 단국대천안",
  u_059: "죽전 용인 죽전캠 단국대죽전",
  u_014: "삼척 도계 삼척캠 강원대삼척",
  u_015: "춘천 춘천캠 강원대춘천",
  u_155: "여수 여수캠 전남대여수",
  u_156: "광주 광주캠 전남대광주",
  u_204: "에리카 안산 한양대에리카 erica",
  u_205: "서울 서울캠 한양대서울",
  u_043: "세종 세종캠 고려대세종",
  u_012: "글로컬 충주 건국대글로컬",
  u_095: "와이즈 경주 동국대경주 wise",
  u_233: "글로벌 용인 글로벌캠 한국외대글로벌",
  u_234: "상주 상주캠 경북대상주",
});

// 대학·학과 일상 약칭 보정
const QUERY_SYNONYMS = [
  [/의대/g, "의예"],
  [/치대/g, "치의예"],
  [/약대/g, "약학"],
  [/수의대/g, "수의예"],
  [/한의대/g, "한의예"],
  [/컴공/g, "컴퓨터"],
  [/전전/g, "전기전자"],
  [/기공/g, "기계공"],
  [/산공/g, "산업공"],
  [/화공/g, "화학공"],
  [/생공/g, "생명공"],
  [/국문/g, "국어국문"],
  [/영문/g, "영어영문"],
  [/간호대/g, "간호"],
  [/교대/g, "교육대"],
  [/외대/g, "외국어대"],
  [/과기대/g, "과학기술대"],
];

export function extractChosung(str) {
  let out = "";
  const norm = String(str || "").normalize("NFC");
  for (const ch of norm) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSUNG[Math.floor((code - 0xac00) / 588)];
    } else {
      out += ch.toLowerCase();
    }
  }
  return out;
}

export function normalizeTextForSearch(str) {
  return String(str || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[·ㆍ.,\-_/()[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function compactForSearch(str) {
  return normalizeTextForSearch(str).replace(/\s+/g, "");
}

/**
 * 대상 문자열에 대학 약칭('대학교' -> '대', '국립XX대' -> 'XX대') 별칭을 확장해 검색용 텍스트 생성
 */
export function expandTargetSearchBlob(rawText, univId = "") {
  const base = normalizeTextForSearch(rawText);
  const shortUniv = base.replace(/대학교/g, "대");
  const noNational = shortUniv.replace(/국립/g, "");
  const campusAlias = univId && CAMPUS_SEARCH_ALIASES[univId] ? CAMPUS_SEARCH_ALIASES[univId] : "";
  const full = `${base} ${shortUniv} ${noNational} ${campusAlias}`.trim();
  const compact = full.replace(/\s+/g, "");
  const choCompact = extractChosung(compact);
  return { full, compact, choCompact };
}

export function tokenizeQuery(query) {
  const raw = normalizeTextForSearch(query);
  if (!raw) return [];
  return raw
    .split(/\s+/)
    .map((tok) => {
      let expanded = tok.replace(/대학교/g, "대");
      for (const [re, rep] of QUERY_SYNONYMS) {
        expanded = expanded.replace(re, rep);
      }
      const compact = expanded.replace(/\s+/g, "");
      const isChosung = /^[ㄱ-ㅎ]+$/.test(compact);
      return { raw: tok, compact, isChosung };
    })
    .filter((t) => t.compact.length > 0);
}

/**
 * 통합 단일 문자열 매칭 (AND 토큰 + 별칭 + 초성 지원)
 */
export function matchUnifiedSearch(targetText, query, univId = "") {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return true;
  const blob = expandTargetSearchBlob(targetText, univId);
  return matchIndexedBlob(blob, tokens);
}

export function matchIndexedBlob(blob, tokens) {
  if (!tokens || tokens.length === 0) return true;
  for (const tok of tokens) {
    if (tok.isChosung) {
      if (!blob.choCompact.includes(tok.compact)) return false;
    } else if (!blob.compact.includes(tok.compact)) {
      return false;
    }
  }
  return true;
}

const INDEX_CACHE = new WeakMap();

/**
 * 행 배열에 대한 사전 정규화 검색 인덱스 생성·캐싱 (32,812행 고속 검색용)
 */
export function getOrBuildRowSearchIndex(rows) {
  if (!Array.isArray(rows)) return [];
  const cached = INDEX_CACHE.get(rows);
  if (cached && cached.length === rows.length) {
    return cached.entries;
  }
  const entries = rows.map((row) => {
    const raw = `${row.univName || ""} ${row.campus || ""} ${row.dept || ""} ${row.college || ""} ${row.region || ""} ${row.admissionName || ""} ${row.group || ""}`;
    return expandTargetSearchBlob(raw, row.univId);
  });
  INDEX_CACHE.set(rows, { length: rows.length, entries });
  return entries;
}

/**
 * 검색어 일치 단락 강조 (안전 HTML 이스케이프 후 <mark class="search-hit"> 적용)
 */
export function highlightSearchMatches(text, query) {
  const src = String(text ?? "");
  const rawTokens = normalizeTextForSearch(query)
    .split(/\s+/)
    .map((t) => t.replace(/대학교/g, "대"))
    .filter((t) => t.length > 0 && !/^[ㄱ-ㅎ]+$/.test(t));

  if (rawTokens.length === 0 || !src) return escapeHtml(src);

  // 긴 토큰 우선 매칭, 정규식 특수문자 이스케이프
  const uniqueTokens = Array.from(new Set(rawTokens)).sort((a, b) => b.length - a.length);
  const escapedParts = uniqueTokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escapedParts.join("|")})`, "gi");

  let result = "";
  let lastIndex = 0;
  let match;
  while ((match = re.exec(src)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(src.slice(lastIndex, match.index));
    }
    result += `<mark class="search-hit">${escapeHtml(match[0])}</mark>`;
    lastIndex = re.lastIndex;
    if (match[0].length === 0) break;
  }
  if (lastIndex < src.length) {
    result += escapeHtml(src.slice(lastIndex));
  }
  return result;
}

/**
 * 전형명 기반 지원자격 분류 (P1-04 / P2-07)
 */
export function inferEligibilityType(admissionName = "") {
  const s = String(admissionName || "");
  if (/(지역인재|지역균형인재|지역기회)/.test(s)) return "지역인재";
  if (/(농어촌|기초생활|기회균형|차상위|사회배려|고른기회|특성화|만학도|성인학습자|재직자|장애인|특수교육|보훈|국가유공|서해5도|출가자)/.test(s)) {
    return "특별·기회균형";
  }
  return "일반";
}

/**
 * 고급 필터 조건 검사 (학년도, 캠퍼스, 지원자격, 지표유형, 단위, 모집인원/표본 상태 — P2-07)
 */
export function matchesAdvancedFilters(row, filters = {}, univMap = null) {
  if (!filters || typeof filters !== "object") return true;

  if (filters.campus && filters.campus !== "전체") {
    const u = univMap?.get?.(row.univId);
    const campusStr = row.campus || u?.campus || "본교";
    if (filters.campus === "본교" && campusStr !== "본교") return false;
    if (filters.campus === "분교·제2캠퍼스" && campusStr === "본교") return false;
  }

  if (filters.eligibility && filters.eligibility !== "전체") {
    if (inferEligibilityType(row.admissionName) !== filters.eligibility) return false;
  }

  if (filters.statKind && filters.statKind !== "전체") {
    const metrics = Array.isArray(row.metrics) ? row.metrics : [];
    if (filters.statKind === "empty") {
      if (metrics.length > 0) return false;
    } else if (filters.statKind === "p75_p80") {
      if (!metrics.some((m) => m.statKind === "p75" || m.statKind === "p80")) return false;
    } else {
      if (!metrics.some((m) => m.statKind === filters.statKind)) return false;
    }
  }

  if (filters.unit && filters.unit !== "전체") {
    const metrics = Array.isArray(row.metrics) ? row.metrics : [];
    if (!metrics.some((m) => m.unit === filters.unit)) return false;
  }

  if (filters.sampleStatus && filters.sampleStatus !== "전체") {
    const q = row.quota;
    if (filters.sampleStatus === "small") {
      if (!(typeof q === "number" && q >= 1 && q <= 3)) return false;
    } else if (filters.sampleStatus === "medium_plus") {
      if (!(typeof q === "number" && q >= 10)) return false;
    } else if (filters.sampleStatus === "unknown") {
      if (typeof q === "number") return false;
    }
  }

  return true;
}
